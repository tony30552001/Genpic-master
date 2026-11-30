import { describe, expect, it } from "vitest";
import { planPreview } from "../useAudioPreview";

describe("planPreview", () => {
  it("plays a voice sample in full", () => {
    expect(planPreview({ voiceSeconds: 3.2 })).toEqual({ total: 3.2, voiceAt: 0, music: [] });
  });

  it("auditions a track alone at full gain for at most 15 seconds", () => {
    expect(planPreview({ musicSeconds: 60 })).toEqual({ total: 15, voiceAt: null, music: [[0.3, 1], [14, 1], [15, 0]] });
  });

  it("mixes narration over the music, ducking to 40% of the chosen level and recovering after", () => {
    const plan = planPreview({ musicSeconds: 60, voiceSeconds: 4, level: 0.3 });

    expect(plan.total).toBe(8);
    expect(plan.voiceAt).toBe(1.5);
    const [attack, held, release] = plan.music.slice(2, 5);
    expect(attack[0]).toBeCloseTo(1.58);
    expect(attack[1]).toBeCloseTo(0.12);
    expect(held).toEqual([5.5, attack[1]]);
    expect(release[0]).toBeCloseTo(5.95);
    expect(release[1]).toBe(0.3);
    expect(plan.music.at(-1)).toEqual([8, 0]);
  });
});
