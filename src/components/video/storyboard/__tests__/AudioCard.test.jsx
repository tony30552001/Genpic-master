import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AudioCard from "../AudioCard";
import { uploadFile } from "@/services/storageService";

vi.mock("@/services/aiService", () => ({
  getVoicePreview: vi.fn(),
  getBgmTrack: vi.fn(),
  getUploadAudio: vi.fn(),
}));
vi.mock("@/services/storageService", () => ({ uploadFile: vi.fn() }));

const UPLOAD_ID = "55555555-5555-4555-8555-555555555555";
const tracks = [
  { id: "warm-chill", label: "溫暖舒緩", mood: "柔和感性", scenes: "品牌故事", version: "aaa111" },
  { id: "calm-ambient", label: "平靜專注", mood: "低調陪襯", scenes: "長篇解說", version: "bbb222" },
];
const speech = {
  configured: true,
  defaultVoice: "zh-TW-HsiaoChenNeural",
  voices: [{ id: "zh-TW-HsiaoChenNeural", label: "曉臻（女聲，自然親切）" }],
};
const shots = [{ id: "s1", duration: 5, narration: "早安" }, { id: "s2", duration: 5, narration: "" }];

const renderCard = (overrides = {}) => {
  const onChange = vi.fn();
  const onJump = vi.fn();
  render(
    <AudioCard
      global={{ voice: null, bgm: null }}
      speech={speech}
      bgmTracks={tracks}
      recommendedTrackId="warm-chill"
      hasNarration
      shots={shots}
      onChange={onChange}
      onJump={onJump}
      {...overrides}
    />
  );
  return { onChange, onJump };
};

describe("AudioCard", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("adds a preset track at the default volume and marks the AI pick", async () => {
    const { onChange } = renderCard();
    expect(screen.getByRole("button", { name: "試聽混音" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "加入配樂" }));
    const pick = await screen.findByRole("button", { name: /溫暖舒緩.*AI 推薦/ });
    fireEvent.click(pick);

    expect(onChange).toHaveBeenCalledWith({ bgm: { source: "preset", trackId: "warm-chill", volume: "medium" } });
  });

  it("changes only the volume of the chosen track", () => {
    const bgm = { source: "preset", trackId: "calm-ambient", volume: "medium" };
    const { onChange } = renderCard({ global: { voice: null, bgm } });

    fireEvent.click(screen.getByRole("button", { name: "偏強" }));

    expect(onChange).toHaveBeenCalledWith({ bgm: { ...bgm, volume: "high" } });
  });

  it("rejects unsupported files before uploading and selects an uploaded track", async () => {
    uploadFile.mockResolvedValue({ uploadId: UPLOAD_ID, status: "ready" });
    const { onChange } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "加入配樂" }));
    await screen.findByRole("button", { name: /上傳 MP3/ });
    const input = document.querySelector('input[type="file"]');

    fireEvent.change(input, { target: { files: [new File(["x"], "voice.m4a")] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("配樂僅支援 MP3 或 WAV 檔");
    expect(uploadFile).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { files: [new File(["x"], "theme.mp3")] } });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({
      bgm: { source: "upload", uploadId: UPLOAD_ID, fileName: "theme.mp3", volume: "medium" },
    }));
    expect(uploadFile).toHaveBeenCalledWith(expect.any(File), "audio");
  });

  it("disables voice previews until Azure AI Speech is configured and explains why", async () => {
    renderCard({ speech: { ...speech, configured: false } });

    expect(screen.getByText(/管理員尚未設定 Azure AI Speech/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "試聽混音" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "旁白人聲：曉臻" }));
    expect(await screen.findByRole("button", { name: "試聽曉臻" })).toBeDisabled();
  });

  it("jumps to a shot from the timeline", () => {
    const { onJump } = renderCard();

    fireEvent.click(screen.getByRole("button", { name: "前往第 2 幕（0:05–0:10）" }));

    expect(onJump).toHaveBeenCalledWith("s2");
  });
});
