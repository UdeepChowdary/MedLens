// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const getAnalysesMock = vi.fn();
const deleteAnalysisMock = vi.fn();

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api", () => ({
  getAnalyses: (...args: unknown[]) => getAnalysesMock(...args),
  deleteAnalysis: (...args: unknown[]) => deleteAnalysisMock(...args),
}));

import HistoryPage from "@/app/dashboard/history/page";

const SAMPLE_SCAN = {
  analysis_id: "scan-123",
  status: "verified",
  image_sha256: "abc",
  detected_name: "Dolo 650",
  dosage_form: "Tablet",
  active_ingredients: ["Paracetamol"],
  confidence_score: 0.96,
  created_at: "2026-11-28T10:00:00Z",
  processing_time_ms: 1200,
};

describe("HistoryPage delete flow", () => {
  beforeEach(() => {
    getAnalysesMock.mockReset();
    deleteAnalysisMock.mockReset();
    getAnalysesMock.mockResolvedValue({ data: [SAMPLE_SCAN], error: null });
  });

  it("requires two-click confirmation and removes scan on delete success without wrapping button in link", async () => {
    deleteAnalysisMock.mockResolvedValue({ data: true, error: null });
    render(<HistoryPage />);

    const scanHeading = await screen.findByText("Dolo 650");
    const deleteBtn = screen.getByRole("button", { name: /delete scan for dolo 650/i });
    expect(deleteBtn.closest("a")).toBeNull();

    // First click opens Confirm / Cancel
    fireEvent.click(deleteBtn);
    const confirmBtn = screen.getByRole("button", { name: /confirm delete scan for dolo 650/i });
    const cancelBtn = screen.getByRole("button", { name: /cancel delete scan for dolo 650/i });
    expect(confirmBtn).toBeInTheDocument();

    // Cancel returns to initial Delete button
    fireEvent.click(cancelBtn);
    expect(screen.queryByRole("button", { name: /confirm delete scan/i })).toBeNull();

    // Confirm triggers deleteAnalysis and removes row
    fireEvent.click(screen.getByRole("button", { name: /delete scan for dolo 650/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete scan for dolo 650/i }));

    await waitFor(() => expect(deleteAnalysisMock).toHaveBeenCalledWith("scan-123"));
    await waitFor(() => expect(screen.queryByText("Dolo 650")).toBeNull());
    expect(scanHeading).not.toBeInTheDocument();
  });

  it("shows error alert when deleteAnalysis fails", async () => {
    deleteAnalysisMock.mockResolvedValue({
      data: null,
      error: { error_code: "ERR_FORBIDDEN", message: "Access denied" },
    });
    render(<HistoryPage />);

    await screen.findByText("Dolo 650");
    fireEvent.click(screen.getByRole("button", { name: /delete scan for dolo 650/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete scan for dolo 650/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/access denied/i);
    expect(screen.getByText("Dolo 650")).toBeInTheDocument();
  });
});
