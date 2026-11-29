// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { optimizePackagingImage } from "@/lib/imageOptimizer";
import UploadZone from "@/components/scanner/UploadZone";

describe("Client-side image optimization & UploadZone resize", () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.createImageBitmap = originalCreateImageBitmap;
    vi.restoreAllMocks();
  });

  it("downscales oversized packaging photos to <= 1600px preserving aspect ratio and target size", async () => {
    const closeSpy = vi.fn();
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 4000,
      height: 3000,
      close: closeSpy,
    });

    const drawImageSpy = vi.fn();
    const toBlobSpy = vi.fn((cb: BlobCallback, _type?: string, quality?: number) => {
      const size = quality && quality >= 0.85 ? 520_000 : 280_000;
      cb(new Blob([new Uint8Array(size)], { type: "image/jpeg" }));
    });

    const origCreateElement = document.createElement.bind(document);
    let capturedCanvas: HTMLCanvasElement | null = null;
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === "canvas") {
        capturedCanvas = el as HTMLCanvasElement;
        vi.spyOn(capturedCanvas, "getContext").mockReturnValue({
          drawImage: drawImageSpy,
          imageSmoothingEnabled: true,
          imageSmoothingQuality: "high",
        } as unknown as CanvasRenderingContext2D);
        vi.spyOn(capturedCanvas, "toBlob").mockImplementation(toBlobSpy);
      }
      return el;
    });

    const bigFile = new File([new Uint8Array(2_400_000)], "blister.png", { type: "image/png" });
    const result = await optimizePackagingImage(bigFile);

    expect(capturedCanvas).not.toBeNull();
    expect(capturedCanvas!.width).toBe(1600);
    expect(capturedCanvas!.height).toBe(1200);
    expect(drawImageSpy).toHaveBeenCalledTimes(1);
    expect(toBlobSpy).toHaveBeenCalledTimes(2);
    expect(result.type).toBe("image/jpeg");
    expect(result.name).toBe("blister.jpg");
    expect(result.size).toBe(280_000);
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("skips re-encoding small <= 350KB and <= 1600px samples untouched", async () => {
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 1024,
      height: 768,
      close: vi.fn(),
    });
    const canvasSpy = vi.spyOn(document, "createElement");

    const smallSample = new File([new Uint8Array(180_000)], "dolo_650.jpg", { type: "image/jpeg" });
    const result = await optimizePackagingImage(smallSample);

    expect(result).toBe(smallSample);
    expect(canvasSpy).not.toHaveBeenCalledWith("canvas");
  });

  it("optimizes files selected through UploadZone before invoking onFileSelected", async () => {
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 3200,
      height: 1600,
      close: vi.fn(),
    });
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === "canvas") {
        const c = el as HTMLCanvasElement;
        vi.spyOn(c, "getContext").mockReturnValue({
          drawImage: vi.fn(),
        } as unknown as CanvasRenderingContext2D);
        vi.spyOn(c, "toBlob").mockImplementation((cb) => {
          cb(new Blob([new Uint8Array(250_000)], { type: "image/jpeg" }));
        });
      }
      return el;
    });

    const onFileSelected = vi.fn();
    const { container } = render(<UploadZone onFileSelected={onFileSelected} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    const rawUpload = new File([new Uint8Array(1_500_000)], "camera_raw.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [rawUpload] } });

    await waitFor(() => expect(onFileSelected).toHaveBeenCalledTimes(1));
    const passedFile = onFileSelected.mock.calls[0][0] as File;
    expect(passedFile.type).toBe("image/jpeg");
    expect(passedFile.size).toBe(250_000);
  });
});
