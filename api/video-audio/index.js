const crypto = require("node:crypto");
const { error, options, corsHeaders } = require("../_shared/http");
const { requireAuth } = require("../_shared/auth");
const { resolveIdentity } = require("../_shared/identity");
const { rateLimit } = require("../_shared/rateLimit");
const {
  generatedBlobExists,
  getGeneratedBlobDownload,
  uploadGeneratedBlob,
} = require("../_shared/blobStorage");
const { SpeechTtsError, isValidSpeechVoice, synthesizeSpeech } = require("../_shared/speechTts");
const { resolveSpeechConfig } = require("../_shared/videoPolicy");
const { BGM_CONTENT_TYPE, bgmTrackVersion, isValidBgmTrack, readBgmTrack } = require("../_shared/videoBgm");

const VOICE_PREVIEW_TEXT = "歡迎使用智繪影片旁白，這段試聽能協助您挑選最適合影片風格的語音。";
const VOICE_PREVIEW_CACHE = "private, max-age=604800";
const BGM_VERSIONED_CACHE = "private, max-age=31536000, immutable";
const BGM_UNVERSIONED_CACHE = "private, no-cache";

const voicePreviewBlobName = (voiceId) => {
  const hash = crypto.createHash("sha256").update(voiceId + VOICE_PREVIEW_TEXT).digest("hex").slice(0, 8);
  return `videos/voice-previews/${voiceId}-${hash}.wav`;
};

// Concurrent first requests for the same voice share one Speech call.
const pendingSyntheses = new Map();

const synthesizePreview = (voiceId, config) => {
  const blobName = voicePreviewBlobName(voiceId);
  if (!pendingSyntheses.has(blobName)) {
    const pending = (async () => {
      const synthesized = await synthesizeSpeech({ config, text: VOICE_PREVIEW_TEXT, voice: voiceId });
      await uploadGeneratedBlob({
        blobName,
        buffer: synthesized.audioBuffer,
        contentType: synthesized.contentType,
      });
      return synthesized;
    })().finally(() => pendingSyntheses.delete(blobName));
    pendingSyntheses.set(blobName, pending);
  }
  return pendingSyntheses.get(blobName);
};

const audioResponse = (req, { contentType, cacheControl, body, contentLength }) => ({
  status: 200,
  headers: {
    ...corsHeaders(req),
    "Content-Type": contentType,
    "Content-Length": contentLength || undefined,
    "Cache-Control": cacheControl,
  },
  body,
});

const handleVoicePreview = async (context, req, voiceId, tenantId) => {
  if (!isValidSpeechVoice(voiceId)) {
    context.res = error("旁白語音不是可用的選項", "not_found", 404, req);
    return;
  }
  const blobName = voicePreviewBlobName(voiceId);
  if (await generatedBlobExists({ blobName })) {
    const blob = await getGeneratedBlobDownload({ blobName });
    context.res = audioResponse(req, {
      contentType: "audio/wav",
      cacheControl: VOICE_PREVIEW_CACHE,
      body: blob.readableStreamBody,
      contentLength: blob.contentLength,
    });
    return;
  }
  const config = await resolveSpeechConfig(tenantId);
  if (!config) {
    context.res = error(
      "尚未設定語音旁白服務（Azure AI Speech），請聯絡管理員設定後再試",
      "speech_unconfigured",
      503,
      req
    );
    return;
  }
  try {
    const synthesized = await synthesizePreview(voiceId, config);
    context.res = audioResponse(req, {
      contentType: synthesized.contentType,
      cacheControl: VOICE_PREVIEW_CACHE,
      body: synthesized.audioBuffer,
      contentLength: synthesized.audioBuffer.length,
    });
  } catch (caught) {
    if (!(caught instanceof SpeechTtsError)) throw caught;
    context.res = error(caught.message, caught.code, caught.status, req);
  }
};

// Only a URL naming the current version may be cached forever; the track can be replaced.
const handleBgm = async (context, req, trackId) => {
  if (!isValidBgmTrack(trackId)) {
    context.res = error("找不到這首配樂", "not_found", 404, req);
    return;
  }
  const buffer = await readBgmTrack(trackId);
  context.res = audioResponse(req, {
    contentType: BGM_CONTENT_TYPE,
    cacheControl: req.query?.v === bgmTrackVersion(trackId) ? BGM_VERSIONED_CACHE : BGM_UNVERSIONED_CACHE,
    body: buffer,
    contentLength: buffer.length,
  });
};

/**
 * GET /api/video-audio/voices/:voiceId/preview — cached Speech sample.
 * GET /api/video-audio/bgm/:trackId?v=<version> — bundled CC0 background music.
 */
module.exports = async function (context, req) {
  const method = (req.method || "").toUpperCase();
  if (method === "OPTIONS") {
    context.res = options(req);
    return;
  }
  if (method !== "GET") {
    context.res = error("Method not allowed", "method_not_allowed", 405, req);
    return;
  }
  const auth = await requireAuth(context, req);
  if (!auth) return;
  const limited = rateLimit(req, auth.user);
  if (limited.limited) {
    context.res = error("請求過於頻繁", "rate_limited", 429, req);
    return;
  }
  const identity = await resolveIdentity(auth.user);
  if (!identity.userId || !identity.tenantId) {
    context.res = error("無法辨識使用者", "unauthorized", 401, req);
    return;
  }
  const { voiceId, trackId } = req.params || {};
  if (voiceId !== undefined) {
    await handleVoicePreview(context, req, voiceId, identity.tenantId);
    return;
  }
  await handleBgm(context, req, trackId);
};

module.exports.VOICE_PREVIEW_TEXT = VOICE_PREVIEW_TEXT;
