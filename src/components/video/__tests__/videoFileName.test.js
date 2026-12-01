import { describe, expect, it } from "vitest";
import { videoFileName } from "../videoFileName";

describe("videoFileName", () => {
  it("keeps a Chinese title and drops characters file systems reject", () => {
    expect(videoFileName("新品:發表/預告?", "mp4")).toBe("新品 發表 預告.mp4");
    expect(videoFileName("新品發表", "srt")).toBe("新品發表.srt");
  });

  it("falls back to a default title when none is usable", () => {
    expect(videoFileName("", "mp4", 2)).toBe("Pixora 影片-第2段.mp4");
    expect(videoFileName(' <>"| ', "mp4")).toBe("Pixora 影片.mp4");
  });
});
