const { ok, error, options, corsHeaders } = require("../_shared/http");
const { requireAuth } = require("../_shared/auth");
const { resolveIdentity } = require("../_shared/identity");
const { rateLimit } = require("../_shared/rateLimit");
const {
  UPLOAD_RETENTION_MS,
  createPendingUpload,
  getOwnedUpload,
  markUploadReady,
} = require("../_shared/uploads");
const {
  downloadUploadBuffer,
  issueUploadGrant,
  maxBytesForPurpose,
  promoteUpload,
  readStagedBlobHead,
} = require("../_shared/uploadStorage");
const {
  SUPPORTED_MIME_TYPES,
  inferMimeType,
} = require("../_shared/documentParser");

const MAX_FILE_NAME_LENGTH = 255;
const ALLOWED_FIELDS = new Set([
  "fileName",
  "contentType",
  "sizeBytes",
  "purpose",
]);
const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MP3_MIME_TYPES = new Set(["audio/mpeg", "audio/mp3"]);
const WAV_MIME_TYPES = new Set(["audio/wav", "audio/x-wav", "audio/wave"]);
const AUDIO_MIME_BY_EXTENSION = Object.freeze({ mp3: "audio/mpeg", wav: "audio/wav" });
const AUDIO_HEADER_BYTES = 12;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const hasControlCharacters = (value) =>
  Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0);
    return codePoint <= 31 || (codePoint >= 127 && codePoint <= 159);
  });

const normalizeContentType = (value) =>
  String(value ?? "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();

const isAudioContentType = (contentType) =>
  MP3_MIME_TYPES.has(contentType) || WAV_MIME_TYPES.has(contentType);

const isAllowedContentType = (purpose, contentType) => {
  if (purpose === "document") return SUPPORTED_MIME_TYPES.has(contentType);
  if (purpose === "image") return IMAGE_MIME_TYPES.has(contentType);
  return purpose === "audio" && isAudioContentType(contentType);
};

const inferAudioMimeType = (fileName) => {
  const extension = fileName.toLowerCase().split(".").pop();
  return AUDIO_MIME_BY_EXTENSION[extension] || "";
};

const isMp3Header = (head) =>
  head.length >= 3 &&
  ((head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) ||
    (head[0] === 0xff && (head[1] & 0xe0) === 0xe0));

const isWavHeader = (head) =>
  head.length >= AUDIO_HEADER_BYTES &&
  head.toString("ascii", 0, 4) === "RIFF" &&
  head.toString("ascii", 8, 12) === "WAVE";

const audioHeaderMatches = (contentType, head) =>
  MP3_MIME_TYPES.has(contentType) ? isMp3Header(head) : isWavHeader(head);

const normalizeStoredSizeBytes = (value) => {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === "bigint") {
    return value > 0n && value <= BigInt(Number.MAX_SAFE_INTEGER)
      ? Number(value)
      : null;
  }
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
};

const parseCreateInput = (body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.keys(body).some((key) => !ALLOWED_FIELDS.has(key))) return null;
  if (!Object.hasOwn(body, "contentType") || typeof body.contentType !== "string") {
    return null;
  }

  const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
  if (
    !fileName ||
    fileName.length > MAX_FILE_NAME_LENGTH ||
    hasControlCharacters(fileName)
  ) {
    return null;
  }

  const purpose = body.purpose;
  const maxBytes = maxBytesForPurpose(purpose);
  if (maxBytes === null) return null;

  const sizeBytes = body.sizeBytes;
  if (
    !Number.isSafeInteger(sizeBytes) ||
    sizeBytes <= 0 ||
    sizeBytes > maxBytes
  ) {
    return null;
  }

  let contentType = normalizeContentType(body.contentType);
  const needsInference = !contentType || contentType === "application/octet-stream";
  if (purpose === "document" && needsInference) {
    contentType = normalizeContentType(inferMimeType(fileName));
  }
  if (purpose === "audio" && needsInference) {
    contentType = inferAudioMimeType(fileName);
  }
  if (!isAllowedContentType(purpose, contentType)) return null;

  return { fileName, contentType, sizeBytes, purpose };
};

const normalizePendingUpload = (upload) => {
  const maxBytes = maxBytesForPurpose(upload.purpose);
  const sizeBytes = normalizeStoredSizeBytes(upload.size_bytes);
  const contentType = normalizeContentType(upload.content_type);
  if (
    maxBytes === null ||
    sizeBytes === null ||
    sizeBytes > maxBytes ||
    !isAllowedContentType(upload.purpose, contentType)
  ) {
    return null;
  }
  return { sizeBytes, contentType };
};

const uploadNotFound = (req) =>
  error("找不到上傳資料", "upload_not_found", 404, req);

const readyResponse = (uploadId, req) =>
  ok({ uploadId, status: "ready" }, 200, req);

const handleCreate = async (context, req, identity) => {
  const input = parseCreateInput(req.body);
  if (!input) {
    context.res = error("上傳資料格式無效", "invalid_upload", 400, req);
    return;
  }

  try {
    const upload = await createPendingUpload({
      tenantId: identity.tenantId,
      userId: identity.userId,
      purpose: input.purpose,
      originalFileName: input.fileName,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      expiresAt: new Date(Date.now() + UPLOAD_RETENTION_MS),
    });
    const grant = await issueUploadGrant({
      uploadId: upload.id,
      contentType: input.contentType,
    });

    context.res = ok(
      {
        uploadId: upload.id,
        status: "pending",
        blobUrl: grant.blobUrl,
        sasToken: grant.sasToken,
        expiresAt: grant.expiresAt,
      },
      201,
      req
    );
  } catch {
    context.res = error(
      "無法建立上傳資料",
      "upload_create_failed",
      500,
      req
    );
  }
};

const loadOwnedUpload = (uploadId, identity) =>
  getOwnedUpload({
    uploadId,
    tenantId: identity.tenantId,
    userId: identity.userId,
  });

const handleComplete = async (context, req, identity, uploadId) => {
  let upload;
  try {
    upload = await loadOwnedUpload(uploadId, identity);
  } catch {
    context.res = error(
      "無法完成上傳",
      "upload_completion_failed",
      500,
      req
    );
    return;
  }

  if (!upload || !["pending", "ready"].includes(upload.status)) {
    context.res = uploadNotFound(req);
    return;
  }
  if (upload.status === "ready") {
    context.res = readyResponse(uploadId, req);
    return;
  }

  const expiresAt = new Date(upload.expires_at).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    context.res = uploadNotFound(req);
    return;
  }
  const normalizedUpload = normalizePendingUpload(upload);
  if (!normalizedUpload) {
    context.res = error("上傳資料無效", "upload_invalid", 422, req);
    return;
  }

  if (upload.purpose === "audio") {
    let head;
    try {
      head = await readStagedBlobHead({ uploadId, bytes: AUDIO_HEADER_BYTES });
    } catch {
      context.res = error(
        "無法驗證或搬移上傳檔案",
        "upload_promotion_failed",
        502,
        req
      );
      return;
    }
    if (!audioHeaderMatches(normalizedUpload.contentType, head)) {
      context.res = error("音訊檔案格式無效，僅支援 MP3 或 WAV", "upload_invalid", 422, req);
      return;
    }
  }

  try {
    await promoteUpload({
      uploadId,
      expectedSizeBytes: normalizedUpload.sizeBytes,
      expectedContentType: normalizedUpload.contentType,
    });
  } catch {
    context.res = error(
      "無法驗證或搬移上傳檔案",
      "upload_promotion_failed",
      502,
      req
    );
    return;
  }

  try {
    const ready = await markUploadReady({
      uploadId,
      tenantId: identity.tenantId,
      userId: identity.userId,
    });
    if (ready?.status === "ready") {
      context.res = readyResponse(uploadId, req);
      return;
    }

    const reconciled = await loadOwnedUpload(uploadId, identity);
    if (reconciled?.status === "ready") {
      context.res = readyResponse(uploadId, req);
      return;
    }

    context.res = error(
      "上傳狀態已變更",
      "upload_state_conflict",
      409,
      req
    );
  } catch {
    context.res = error(
      "無法完成上傳",
      "upload_completion_failed",
      500,
      req
    );
  }
};

const READ_KINDS = Object.freeze({
  image: { isAllowed: (type) => IMAGE_MIME_TYPES.has(type), failure: "無法讀取上傳圖片" },
  audio: { isAllowed: isAudioContentType, failure: "無法讀取上傳音訊" },
});

const handleRead = async (context, req, identity, uploadId, purpose) => {
  const kind = READ_KINDS[purpose];
  try {
    const upload = await getOwnedUpload({
      uploadId,
      tenantId: identity.tenantId,
      userId: identity.userId,
      purpose,
      status: "ready",
    });
    const contentType = normalizeContentType(upload?.content_type);
    if (!upload || !kind.isAllowed(contentType)) {
      context.res = uploadNotFound(req);
      return;
    }
    // A ready upload's bytes never change, so the browser may keep them.
    context.res = {
      status: 200,
      headers: {
        ...corsHeaders(req),
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
      body: await downloadUploadBuffer(upload),
    };
  } catch {
    context.res = error(kind.failure, "upload_read_failed", 502, req);
  }
};

module.exports = async function (context, req) {
  const method = String(req.method || "").toUpperCase();
  if (method === "OPTIONS") {
    context.res = options(req);
    return;
  }

  const auth = await requireAuth(context, req);
  if (!auth) return;

  const limited = rateLimit(req, auth.user);
  if (limited.limited) {
    context.res = error(
      "請求過於頻繁，請稍後再試",
      "rate_limited",
      429,
      req
    );
    return;
  }

  let owner;
  try {
    owner = await resolveIdentity(auth.user);
  } catch {
    context.res = error(
      "無法載入使用者身分",
      "upload_identity_failed",
      500,
      req
    );
    return;
  }
  if (!owner.tenantId || !owner.userId) {
    context.res = error("無法辨識使用者", "unauthorized", 401, req);
    return;
  }

  const params = req.params || context.bindingData || {};
  const rawUploadId = params.id;
  const action = params.action;

  if (method === "GET") {
    if (
      typeof rawUploadId !== "string" ||
      !UUID_PATTERN.test(rawUploadId) ||
      !Object.hasOwn(READ_KINDS, action)
    ) {
      context.res = uploadNotFound(req);
      return;
    }
    await handleRead(context, req, owner, rawUploadId.toLowerCase(), action);
    return;
  }

  if (method !== "POST") {
    context.res = uploadNotFound(req);
    return;
  }

  if (rawUploadId == null && action == null) {
    await handleCreate(context, req, owner);
    return;
  }

  if (
    typeof rawUploadId !== "string" ||
    !UUID_PATTERN.test(rawUploadId) ||
    action !== "complete"
  ) {
    context.res = uploadNotFound(req);
    return;
  }

  await handleComplete(context, req, owner, rawUploadId.toLowerCase());
};
