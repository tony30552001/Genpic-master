import { describe, expect, it } from "vitest";
import { audioTimeline, bgmEnvelope, inferAudioMimeType, storyboardNeedsRender } from "../videoStoryboard";

const shot = (id, duration, narration = "") => ({ id, duration, narration, source: "generate", onScreenText: [] });

describe("storyboard audio helpers", () => {
  it("places narration at the start of its shot, capped by the shot length", () => {
    const timeline = audioTimeline([shot("a", 4, "早安"), shot("b", 3), shot("c", 2, "這是一段很長很長很長很長很長很長很長很長的旁白")]);

    expect(timeline.map(({ id, start, speech }) => ({ id, start, speech }))).toEqual([
      { id: "a", start: 0, speech: [0, 1] },
      { id: "b", start: 4, speech: null },
      { id: "c", start: 7, speech: [7, 9] },
    ]);
  });

  it("fades the music in and out and ducks it under narration, merging back-to-back lines", () => {
    const envelope = bgmEnvelope(audioTimeline([shot("a", 5), shot("b", 4, "這一句旁白會一路講到這一幕結束為止"), shot("c", 4, "接著另一句"), shot("d", 5)]));
    const at = (t) => envelope.find(([time]) => Math.abs(time - t) < 1e-9)?.[1];

    expect(envelope[0]).toEqual([0, 0]);
    expect(envelope.at(-1)).toEqual([18, 0]);
    expect(at(0.6)).toBe(1);
    expect(at(5)).toBe(1);
    expect(at(5.08)).toBeCloseTo(0.4);
    // Narration in shots b and c is one continuous duck, with no recovery at the 9s cut.
    expect(envelope.filter(([t]) => t > 5.08 && t <= 11).every(([, gain]) => Math.abs(gain - 0.4) < 1e-9)).toBe(true);
    expect(at(11.45)).toBe(1);
  });

  it("requires a render pass for background music and infers audio types from the extension", () => {
    const storyboard = { global: { bgm: { source: "preset", trackId: "warm-chill", volume: "low" } }, shots: [shot("a", 5)] };
    expect(storyboardNeedsRender(storyboard, 1)).toBe(true);
    expect(storyboardNeedsRender({ ...storyboard, global: {} }, 1)).toBe(false);
    expect(inferAudioMimeType(new File([""], "Theme.MP3"))).toBe("audio/mpeg");
    expect(inferAudioMimeType(new File([""], "take.wav"))).toBe("audio/wav");
    expect(inferAudioMimeType(new File([""], "voice.m4a"))).toBe("");
  });
});
