import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const auth = require("../../_shared/auth");
const identity = require("../../_shared/identity");
const rateLimit = require("../../_shared/rateLimit");
const blobStorage = require("../../_shared/blobStorage");
const speechTts = require("../../_shared/speechTts");
const videoPolicy = require("../../_shared/videoPolicy");

auth.requireAuth = vi.fn();
identity.resolveIdentity = vi.fn();
rateLimit.rateLimit = vi.fn();
blobStorage.generatedBlobExists = vi.fn();
blobStorage.getGeneratedBlobDownload = vi.fn();
blobStorage.uploadGeneratedBlob = vi.fn();
speechTts.synthesizeSpeech = vi.fn();
videoPolicy.resolveSpeechConfig = vi.fn();

const handler = require("../index");
const { bgmTrackVersion } = require("../../_shared/videoBgm");

const speechConfig = { apiKey: "key", region: "eastasia" };
const invoke = async (params, query = {}) => {
  const context = {};
  await handler(context, { method: "GET", headers: {}, params, query });
  return context.res;
};

describe("video audio API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.requireAuth.mockResolvedValue({ user: { sub: "user" } });
    identity.resolveIdentity.mockResolvedValue({ tenantId: "tenant-1", userId: "user-1" });
    rateLimit.rateLimit.mockReturnValue({ limited: false });
    blobStorage.generatedBlobExists.mockResolvedValue(false);
    blobStorage.uploadGeneratedBlob.mockResolvedValue({});
    videoPolicy.resolveSpeechConfig.mockResolvedValue(speechConfig);
    speechTts.synthesizeSpeech.mockResolvedValue({
      audioBuffer: Buffer.from("RIFFwav"),
      contentType: "audio/wav",
    });
  });

  it("streams a cached voice preview without calling Speech", async () => {
    const stream = { pipe: vi.fn() };
    blobStorage.generatedBlobExists.mockResolvedValue(true);
    blobStorage.getGeneratedBlobDownload.mockResolvedValue({ readableStreamBody: stream, contentLength: 9 });

    const res = await invoke({ voiceId: "zh-TW-YunJheNeural" });

    expect(res.status).toBe(200);
    expect(res.body).toBe(stream);
    expect(res.headers["Content-Type"]).toBe("audio/wav");
    expect(res.headers["Cache-Control"]).toBe("private, max-age=604800");
    expect(blobStorage.generatedBlobExists.mock.calls[0][0].blobName).toMatch(
      /^videos\/voice-previews\/zh-TW-YunJheNeural-[0-9a-f]{8}\.wav$/
    );
    expect(speechTts.synthesizeSpeech).not.toHaveBeenCalled();
  });

  it("synthesizes a missing preview once for concurrent requests and caches it", async () => {
    const [first, second] = await Promise.all([
      invoke({ voiceId: "zh-TW-HsiaoYuNeural" }),
      invoke({ voiceId: "zh-TW-HsiaoYuNeural" }),
    ]);

    expect(first.body.toString()).toBe("RIFFwav");
    expect(second.body.toString()).toBe("RIFFwav");
    expect(speechTts.synthesizeSpeech).toHaveBeenCalledTimes(1);
    expect(speechTts.synthesizeSpeech).toHaveBeenCalledWith({
      config: speechConfig,
      text: handler.VOICE_PREVIEW_TEXT,
      voice: "zh-TW-HsiaoYuNeural",
    });
    expect(blobStorage.uploadGeneratedBlob).toHaveBeenCalledTimes(1);
    expect(blobStorage.uploadGeneratedBlob.mock.calls[0][0]).toMatchObject({ contentType: "audio/wav" });
  });

  it("reports an unconfigured Speech service on a cache miss", async () => {
    videoPolicy.resolveSpeechConfig.mockResolvedValue(null);

    const res = await invoke({ voiceId: "zh-TW-HsiaoChenNeural" });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("speech_unconfigured");
  });

  it("surfaces Speech failures with their status", async () => {
    speechTts.synthesizeSpeech.mockRejectedValue(
      new speechTts.SpeechTtsError("語音服務忙碌", "speech_failed", 502)
    );

    const res = await invoke({ voiceId: "zh-TW-HsiaoChenNeural" });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("speech_failed");
    expect(blobStorage.uploadGeneratedBlob).not.toHaveBeenCalled();
  });

  it("rejects unknown voices and tracks", async () => {
    expect((await invoke({ voiceId: "en-US-JennyNeural" })).status).toBe(404);
    expect((await invoke({ trackId: "../secret" })).status).toBe(404);
    expect(blobStorage.generatedBlobExists).not.toHaveBeenCalled();
  });

  it("caches bundled background music forever only at its current version", async () => {
    const res = await invoke({ trackId: "lofi-focus" }, { v: bgmTrackVersion("lofi-focus") });

    expect(res.status).toBe(200);
    expect(res.headers["Content-Type"]).toBe("audio/mpeg");
    expect(res.headers["Cache-Control"]).toBe("private, max-age=31536000, immutable");
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.headers["Content-Length"]).toBe(res.body.length);

    const stale = await invoke({ trackId: "lofi-focus" }, { v: "replaced" });
    expect(stale.status).toBe(200);
    expect(stale.headers["Cache-Control"]).toBe("private, no-cache");
  });
});
