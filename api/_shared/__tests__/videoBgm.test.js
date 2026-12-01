import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const blobStorage = require("../blobStorage");

blobStorage.generatedBlobExists = vi.fn();
blobStorage.uploadGeneratedBlob = vi.fn();

const { BGM_TRACKS, bgmTrackVersion, ensurePresetBgmBlob, readBgmTrack } = require("../videoBgm");

describe("bundled background music", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ships a valid MP3 for every catalog track", async () => {
    for (const track of BGM_TRACKS) {
      const head = (await readBgmTrack(track.id)).subarray(0, 3);
      const isMp3 = head.toString("latin1") === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
      expect(isMp3, track.id).toBe(true);
    }
  });

  it("uploads a preset once under a content-hashed name", async () => {
    blobStorage.generatedBlobExists.mockResolvedValue(false);

    const blobName = await ensurePresetBgmBlob("calm-ambient");
    const again = await ensurePresetBgmBlob("calm-ambient");

    expect(blobName).toBe(`videos/bgm-presets/calm-ambient-${bgmTrackVersion("calm-ambient")}.mp3`);
    expect(again).toBe(blobName);
    expect(blobStorage.uploadGeneratedBlob).toHaveBeenCalledTimes(1);
    expect(blobStorage.uploadGeneratedBlob.mock.calls[0][0]).toMatchObject({ blobName, contentType: "audio/mpeg" });
  });

  it("reuses a preset blob that already exists", async () => {
    blobStorage.generatedBlobExists.mockResolvedValue(true);

    await ensurePresetBgmBlob("warm-chill");

    expect(blobStorage.uploadGeneratedBlob).not.toHaveBeenCalled();
  });

  it("refuses track ids outside the catalog", () => {
    expect(() => readBgmTrack("../../package")).toThrow();
  });
});
