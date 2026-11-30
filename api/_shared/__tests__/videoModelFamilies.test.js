import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  buildVideoRequest,
  listVideoFamilies,
  validateVideoOptions,
} = require("../videoModelFamilies");
const { validateVideoModelInput } = require("../videoModels");

const h3 = {
  family: "minimax-h3-max",
  deploymentName: "Fal-MiniMax-H3-Max",
  maxDurationSeconds: 15,
  maxResolution: "1080P",
  allowAudio: true,
};
const kling = {
  family: "kling-v3-pro",
  deploymentName: "Fal-Kling-V3-Pro",
  maxDurationSeconds: 15,
  maxResolution: null,
  allowAudio: true,
};

describe("video model families", () => {
  it("builds the H3 request shape and disables provider prompt expansion", () => {
    const options = validateVideoOptions({
      model: h3,
      mode: "t2v",
      durationSeconds: 5,
      resolution: "768P",
      aspectRatio: "16:9",
      generateAudio: false,
    });
    const request = buildVideoRequest({
      model: h3,
      compiled: { prompt: "A slow camera move", multiPrompt: null, negativePrompt: null },
      options,
      mode: "t2v",
    });
    expect(request.path).toBe("minimax/h3-max/text-to-video");
    expect(request.body).toMatchObject({
      model: "Fal-MiniMax-H3-Max",
      duration: 5,
      resolution: "768P",
      prompt_expansion_mode: "disabled",
      enable_safety_checker: true,
    });
  });

  it("sends Kling multi-shot storyboards with duration strings and first-frame fields", () => {
    const options = validateVideoOptions({
      model: kling,
      mode: "i2v",
      durationSeconds: 3,
      generateAudio: false,
    });
    const request = buildVideoRequest({
      model: kling,
      compiled: {
        prompt: null,
        multiPrompt: [{ prompt: "Open", duration: "1" }, { prompt: "Close", duration: "2" }],
        negativePrompt: "blur",
      },
      options,
      mode: "i2v",
      imageDataUrl: "data:image/jpeg;base64,abc",
      endImageDataUrl: "data:image/jpeg;base64,def",
    });
    expect(request.body).toMatchObject({
      duration: "3",
      generate_audio: false,
      start_image_url: "data:image/jpeg;base64,abc",
      end_image_url: "data:image/jpeg;base64,def",
      multi_prompt: [{ prompt: "Open", duration: "1" }, { prompt: "Close", duration: "2" }],
      shot_type: "customize",
      negative_prompt: "blur",
    });
    expect(request.body).not.toHaveProperty("resolution");
    expect(request.body).not.toHaveProperty("prompt");
  });

  it("sends Kling reference elements only on image-to-video", () => {
    const options = validateVideoOptions({ model: kling, mode: "i2v", durationSeconds: 3 });
    const compiled = {
      prompt: "@Element1 waves",
      multiPrompt: null,
      negativePrompt: null,
      characterMode: "elements",
      elements: [{ characterId: "c1" }],
    };
    const request = buildVideoRequest({
      model: kling,
      compiled,
      options,
      mode: "i2v",
      imageDataUrl: "data:start",
      elementImages: [["data:front", "data:side", "data:back"]],
    });
    expect(request.body.elements).toEqual([
      { frontal_image_url: "data:front", reference_image_urls: ["data:side", "data:back"] },
    ]);
    expect(() => buildVideoRequest({ model: kling, compiled, options, mode: "t2v", elementImages: [["a", "b"]] }))
      .toThrow(/不支援/);
  });

  it("enforces catalog and family limits", () => {
    expect(() => validateVideoOptions({
      model: { ...h3, maxDurationSeconds: 3 },
      mode: "t2v",
      durationSeconds: 5,
      resolution: "768P",
      aspectRatio: "16:9",
    })).toThrow(/秒數/);
    expect(() => validateVideoOptions({
      model: { ...h3, maxResolution: "480P" },
      mode: "t2v",
      durationSeconds: 3,
      resolution: "1080P",
      aspectRatio: "16:9",
    })).toThrow(/上限/);
    expect(() => validateVideoOptions({
      model: kling,
      mode: "t2v",
      durationSeconds: 3,
      aspectRatio: "21:9",
    })).toThrow(/比例/);
  });

  it("exposes family pricing tiers and validates tiered USD pricing", () => {
    const families = Object.fromEntries(listVideoFamilies().map((item) => [item.id, item]));
    expect(families["kling-v3-pro"].pricingTiers.map((tier) => tier.key)).toEqual(["audio_off", "audio_on"]);
    expect(families["minimax-h3-max"].pricingTiers.map((tier) => tier.key)).toEqual(["480P", "768P", "1080P"]);

    const base = {
      modelKey: "fal-kling",
      label: "Kling",
      family: "kling-v3-pro",
      deploymentName: "Fal-Kling-V3-Pro",
      endpoint: "https://test.services.ai.azure.com/providers/falai/v1",
      maxDurationSeconds: 10,
      allowAudio: true,
    };
    expect(validateVideoModelInput({
      ...base,
      pricingUsd: { audio_off: 0.1232, audio_on: 0.1848 },
    }).pricingUsd).toEqual({ audio_off: 0.1232, audio_on: 0.1848 });

    expect(validateVideoModelInput({
      ...base,
      modelKey: "fal-h3",
      family: "minimax-h3-max",
      maxResolution: "1080P",
      pricingUsd: { "480P": 0.05, "768P": 0.08, "1080P": 0.16 },
    }).pricingUsd).toEqual({ "480P": 0.05, "768P": 0.08, "1080P": 0.16 });

    expect(validateVideoModelInput({ ...base, pricingUsd: { audio_off: 0, audio_on: null } }).pricingUsd)
      .toEqual({ audio_off: 0 });
    expect(() => validateVideoModelInput({ ...base, pricingUsd: { "768P": 0.08 } }))
      .toThrow(/不支援的單價級距/);
    expect(() => validateVideoModelInput({ ...base, pricingUsd: { audio_off: -0.01 } }))
      .toThrow(/每秒單價/);
    expect(() => validateVideoModelInput({ ...base, pricingUsd: { audio_off: 0.0000001 } }))
      .toThrow(/每秒單價/);
  });
});
