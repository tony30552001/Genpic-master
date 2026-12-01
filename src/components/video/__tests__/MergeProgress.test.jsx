import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import MergeProgress from "../MergeProgress";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("MergeProgress", () => {
  it("names the server phase and ticks from the anchored start", () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const { container } = render(<MergeProgress phase="processing" startedAt={35_000} segmentCount={5} />);
    expect(screen.getByRole("status").textContent).toBe("正在合成 5 段影片（含旁白、字幕與轉場）");
    expect(container.textContent).toContain("・1:05");
  });

  it("explains an automatic retry and waits for the first poll before showing a clock", () => {
    const { container, rerender } = render(<MergeProgress phase={null} startedAt={null} segmentCount={2} />);
    expect(screen.getByRole("status").textContent).toBe("正在準備合成");
    expect(container.textContent).not.toContain("・");
    rerender(<MergeProgress phase="retrying" startedAt={Date.now()} segmentCount={2} />);
    expect(screen.getByRole("status").textContent).toBe("合成服務忙碌，稍後自動重試");
  });
});
