// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import LiveCamera from "@/components/scanner/LiveCamera";

describe("LiveCamera component", () => {
  const stopSpy = vi.fn();
  const getUserMediaMock = vi.fn();

  beforeEach(() => {
    stopSpy.mockReset();
    getUserMediaMock.mockReset();
    const fakeStream = {
      getTracks: () => [{ stop: stopSpy }],
    } as unknown as MediaStream;
    getUserMediaMock.mockResolvedValue(fakeStream);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: getUserMediaMock },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("disables capture until video dimensions are ready and stops tracks on unmount", async () => {
    const onCapture = vi.fn();
    const onClose = vi.fn();
    const { container, unmount } = render(<LiveCamera onCapture={onCapture} onClose={onClose} />);

    await waitFor(() => expect(getUserMediaMock).toHaveBeenCalledTimes(1));

    const captureBtn = screen.getByRole("button", { name: /initializing camera feed/i });
    expect(captureBtn).toBeDisabled();

    const video = container.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "videoWidth", { configurable: true, value: 640 });
    Object.defineProperty(video, "videoHeight", { configurable: true, value: 480 });
    fireEvent.loadedMetadata(video);

    const readyBtn = screen.getByRole("button", { name: /capture photo/i });
    expect(readyBtn).not.toBeDisabled();

    unmount();
    expect(stopSpy).toHaveBeenCalled();
  });

  it("shows visible alert and keeps tracks alive when canvas.toBlob returns null", async () => {
    const onCapture = vi.fn();
    const { container } = render(<LiveCamera onCapture={onCapture} onClose={vi.fn()} />);
    await waitFor(() => expect(getUserMediaMock).toHaveBeenCalledTimes(1));

    const video = container.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "videoWidth", { configurable: true, value: 640 });
    Object.defineProperty(video, "videoHeight", { configurable: true, value: 480 });
    fireEvent.loadedMetadata(video);

    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    vi.spyOn(canvas, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(canvas, "toBlob").mockImplementation((cb) => cb(null));

    fireEvent.click(screen.getByRole("button", { name: /capture photo/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/failed to capture image/i);
    expect(onCapture).not.toHaveBeenCalled();
    expect(stopSpy).not.toHaveBeenCalled();
  });
});
