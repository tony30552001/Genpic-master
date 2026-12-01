import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import NarrationExtensionDialog from "../NarrationExtensionDialog";

afterEach(cleanup);

const review = {
  totalSeconds: 20,
  extensions: [
    { shotId: "s1", index: 0, title: "戴手套", from: 6, to: 8 },
    { shotId: "s3", index: 2, title: "", from: 4, to: 5 },
  ],
};

describe("NarrationExtensionDialog", () => {
  it("lists every lengthened shot with the new film length", () => {
    render(<NarrationExtensionDialog review={review} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByText("第 1 幕・戴手套")).toBeTruthy();
    expect(screen.getByText("第 3 幕")).toBeTruthy();
    expect(screen.getByText(/20 → 23/)).toBeTruthy();
  });

  it("submits only when the user confirms the extension", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<NarrationExtensionDialog review={review} onConfirm={onConfirm} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole("button", { name: "返回修改" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();

    cleanup();
    render(<NarrationExtensionDialog review={review} onConfirm={onConfirm} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "延長並送出" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
