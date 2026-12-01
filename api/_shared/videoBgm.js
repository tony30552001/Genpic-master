const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { generatedBlobExists, uploadGeneratedBlob } = require("./blobStorage");
const { getOwnedUpload } = require("./uploads");
const { buildReadyBlobName } = require("./uploadStorage");
const { VideoModelError } = require("./videoModelFamilies");

const BGM_ASSET_DIR = path.join(__dirname, "..", "assets", "bgm");
const BGM_CONTENT_TYPE = "audio/mpeg";

const trackPath = (trackId) => path.join(BGM_ASSET_DIR, `${trackId}.mp3`);

// Content hash, so previews and preset blobs never serve a replaced asset from cache.
const trackVersion = (trackId) =>
  crypto.createHash("sha256").update(fs.readFileSync(trackPath(trackId))).digest("hex").slice(0, 12);

// Curated CC0 1.0 instrumentals; provenance lives in api/assets/bgm/LICENSES.md.
const BGM_TRACKS = Object.freeze([
  { id: "corporate-bright", label: "明亮企業", mood: "輕快正向", scenes: "產品發表、公司簡介、成果展示" },
  { id: "corporate-clean", label: "清爽簡約", mood: "乾淨俐落", scenes: "操作教學、SOP 流程導覽" },
  { id: "upbeat-energy", label: "活力動感", mood: "節奏明快", scenes: "活動宣傳、快節奏介紹" },
  { id: "upbeat-playful", label: "輕鬆活潑", mood: "親切有趣", scenes: "日常分享、生活化短片" },
  { id: "warm-chill", label: "溫暖舒緩", mood: "柔和感性", scenes: "品牌故事、溫馨回顧" },
  { id: "calm-ambient", label: "平靜專注", mood: "低調陪襯", scenes: "長篇解說、知識型簡報" },
  { id: "lofi-focus", label: "質感 Lofi", mood: "現代沉穩", scenes: "深度講解、設計與科技展示" },
].map((track) => Object.freeze({ ...track, version: trackVersion(track.id) })));

const BGM_TRACK_VERSIONS = new Map(BGM_TRACKS.map((track) => [track.id, track.version]));
const BGM_VOLUMES = Object.freeze(["low", "medium", "high"]);
const DEFAULT_BGM_VOLUME = "medium";

const isValidBgmTrack = (value) => typeof value === "string" && BGM_TRACK_VERSIONS.has(value);

const bgmTrackVersion = (trackId) => BGM_TRACK_VERSIONS.get(trackId);

const readBgmTrack = (trackId) => {
  if (!isValidBgmTrack(trackId)) throw new Error("Unknown BGM track");
  return fs.promises.readFile(trackPath(trackId));
};

const presetBlobNames = new Map();

/**
 * Copies a bundled track into the generated container once, so the render
 * service reads preset and uploaded music through the same SAS interface. The
 * blob name carries the track version, so a replaced asset never reuses a stale blob.
 */
const ensurePresetBgmBlob = async (trackId) => {
  if (presetBlobNames.has(trackId)) return presetBlobNames.get(trackId);
  const blobName = `videos/bgm-presets/${trackId}-${bgmTrackVersion(trackId)}.mp3`;
  if (!(await generatedBlobExists({ blobName }))) {
    await uploadGeneratedBlob({ blobName, buffer: await readBgmTrack(trackId), contentType: BGM_CONTENT_TYPE });
  }
  presetBlobNames.set(trackId, blobName);
  return blobName;
};

const resolveOwnedAudioUpload = async ({ uploadId, tenantId, userId }) => {
  const upload = await getOwnedUpload({ uploadId, tenantId, userId, purpose: "audio", status: "ready" });
  const expiresAt = new Date(upload?.expires_at).getTime();
  if (
    !upload ||
    upload.blob_name !== buildReadyBlobName(uploadId) ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now()
  ) {
    return null;
  }
  return upload;
};

const missingUploadError = () =>
  new VideoModelError("自訂配樂已過期或無法使用，請重新上傳", "upload_not_found", 404);

/** Fails unless a custom track is a live audio upload owned by the user. */
const assertOwnedBgm = async ({ bgm, tenantId, userId }) => {
  if (bgm?.source !== "upload") return;
  if (!(await resolveOwnedAudioUpload({ uploadId: bgm.uploadId, tenantId, userId }))) {
    throw missingUploadError();
  }
};

/**
 * Where the render service reads a storyboard's music: `{ upload }` for a
 * custom track, `{ blobName }` for a preset, or null without music.
 */
const resolveBgmSource = async ({ bgm, tenantId, userId }) => {
  if (!bgm) return null;
  if (bgm.source === "preset") {
    return { blobName: await ensurePresetBgmBlob(bgm.trackId), volume: bgm.volume };
  }
  const upload = await resolveOwnedAudioUpload({ uploadId: bgm.uploadId, tenantId, userId });
  if (!upload) throw missingUploadError();
  return { upload, volume: bgm.volume };
};

module.exports = {
  BGM_CONTENT_TYPE,
  BGM_TRACKS,
  BGM_VOLUMES,
  DEFAULT_BGM_VOLUME,
  assertOwnedBgm,
  bgmTrackVersion,
  ensurePresetBgmBlob,
  isValidBgmTrack,
  readBgmTrack,
  resolveBgmSource,
};
