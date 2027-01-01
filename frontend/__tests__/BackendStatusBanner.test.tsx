import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BackendStatusBanner from "@/components/BackendStatusBanner";
import {
  BACKEND_READY_FLASH_MS,
  BACKEND_TIMEOUT_MS,
  BACKEND_WARM_THRESHOLD_MS,
  BackendStatusProvider,
  computeWakeProgress,
} from "@/context/BackendStatusContext";

const pingMock = vi.fn<() => Promise<boolean>>();

vi.mock("@/lib/api", () => ({
  pingBackendHealth: () => pingMock(),
}));

function renderWithProvider() {
  return render(
    <BackendStatusProvider>
      <BackendStatusBanner />
    </BackendStatusProvider>
  );
}

describe("BackendStatusProvider & BackendStatusBanner", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    pingMock.mockReset();
    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("caps asymptotic progress strictly at 95%", () => {
    expect(computeWakeProgress(0)).toBe(0);
    expect(computeWakeProgress(35_000)).toBeGreaterThan(60);
    expect(computeWakeProgress(35_000)).toBeLessThan(65);
    expect(computeWakeProgress(90_000)).toBeLessThan(95);
    expect(computeWakeProgress(1_000_000)).toBe(95);
  });

  it("stays completely hidden when server responds warm (<2.5s)", async () => {
    pingMock.mockResolvedValueOnce(true);

    renderWithProvider();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(pingMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKEND_WARM_THRESHOLD_MS + BACKEND_READY_FLASH_MS);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows waking banner after 2.5s and flashes green ready for 3s when awake", async () => {
    let resolvePing!: (ok: boolean) => void;
    pingMock.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          resolvePing = resolve;
        })
    );

    renderWithProvider();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKEND_WARM_THRESHOLD_MS + 100);
    });

    expect(screen.getByRole("status")).toHaveTextContent(/Waking up API server/i);
    expect(screen.getByRole("status")).toHaveTextContent(/usually 40–60s/i);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();

    await act(async () => {
      resolvePing(true);
      await Promise.resolve();
    });

    expect(screen.getByRole("status")).toHaveTextContent("API server ready");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKEND_READY_FLASH_MS);
    });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("retries sequentially after failure and persists elapsed time across rerenders", async () => {
    pingMock
      .mockResolvedValueOnce(false)
      .mockImplementationOnce(
        () => new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 1_000))
      );

    const { rerender } = renderWithProvider();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKEND_WARM_THRESHOLD_MS - 100);
    });
    expect(pingMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    // Advance past 2.5s warm threshold -> waking banner appears and retry #2 starts (still pending)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(pingMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent(/2s elapsed/i);

    // Rerender simulating client route transition inside provider
    rerender(
      <BackendStatusProvider>
        <BackendStatusBanner />
      </BackendStatusProvider>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    // Still shows ready flash because waking banner had already appeared
    expect(screen.getByRole("status")).toHaveTextContent("API server ready");
  });

  it("dismisses waking banner and skips ready flash, but still surfaces timeout banner", async () => {
    pingMock.mockResolvedValue(false);

    renderWithProvider();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKEND_WARM_THRESHOLD_MS + 100);
    });
    expect(screen.getByRole("status")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /dismiss api wake-up banner/i }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    // Advance to timeout — timeout alert must resurface even though waking was dismissed.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKEND_TIMEOUT_MS);
    });

    expect(screen.getByRole("alert")).toHaveTextContent(/did not respond after 90s/i);
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("skips green ready flash when waking banner was dismissed before recovery", async () => {
    let resolvePing!: (ok: boolean) => void;
    pingMock.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          resolvePing = resolve;
        })
    );

    renderWithProvider();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKEND_WARM_THRESHOLD_MS + 100);
    });
    fireEvent.click(screen.getByRole("button", { name: /dismiss api wake-up banner/i }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await act(async () => {
      resolvePing(true);
      await Promise.resolve();
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("resets and retries cleanly when clicking Retry after timeout", async () => {
    pingMock.mockResolvedValue(false);

    renderWithProvider();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKEND_TIMEOUT_MS + 100);
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();

    pingMock.mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("pauses and hides banner while offline, then resumes when back online", async () => {
    Object.defineProperty(window.navigator, "onLine", {
      value: false,
      configurable: true,
    });
    pingMock.mockResolvedValue(true);

    renderWithProvider();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKEND_WARM_THRESHOLD_MS + 500);
    });
    expect(pingMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
    });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(pingMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
