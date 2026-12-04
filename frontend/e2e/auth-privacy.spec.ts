import { expect, test } from "@playwright/test";
import { signInLocalDemo } from "./helpers";

test.describe("Auth redirect, BYOK key privacy, and account data purge", () => {
  test("redirects unauthenticated /dashboard access to /login with redirect query", async ({ page }) => {
    await page.goto("/dashboard/scan");
    await expect(page).toHaveURL(/\/login\?redirect=%2Fdashboard%2Fscan/);
    await expect(page.getByRole("heading", { name: /welcome to medlens/i })).toBeVisible();
  });

  test("stores BYOK Gemini API key strictly in sessionStorage and clears it on logout", async ({ page }) => {
    await signInLocalDemo(page);
    await page.goto("/dashboard/profile");
    await expect(page.getByRole("heading", { name: /health profile & safety settings/i })).toBeVisible();

    const apiKeyInput = page.getByLabel(/gemini api key/i);
    await apiKeyInput.fill("AIzaSyPlaywrightTestKey1234567890");
    await page.getByRole("button", { name: /save.*profile/i }).click();

    const storageState = await page.evaluate(() => ({
      sessionKey: window.sessionStorage.getItem("medlens_gemini_api_key"),
      localKey: window.localStorage.getItem("medlens_gemini_api_key"),
      sessionId: window.localStorage.getItem("medlens_session_id"),
    }));
    expect(storageState.sessionKey).toBe("AIzaSyPlaywrightTestKey1234567890");
    expect(storageState.localKey).toBeNull();
    expect(storageState.sessionId).toBeTruthy();

    // Logout clears BYOK/auth keys and rotates the anonymous browser session token
    await page.getByRole("button", { name: /sign out|logout|log out/i }).first().click();
    await expect(page).toHaveURL(/\/login/);

    const afterLogout = await page.evaluate(() => ({
      sessionKey: window.sessionStorage.getItem("medlens_gemini_api_key"),
      localKey: window.localStorage.getItem("medlens_gemini_api_key"),
      sessionId: window.localStorage.getItem("medlens_session_id"),
    }));
    expect(afterLogout.sessionKey).toBeNull();
    expect(afterLogout.localKey).toBeNull();
    expect(afterLogout.sessionId).toMatch(/^sess_/);
    expect(afterLogout.sessionId).not.toBe(storageState.sessionId);
  });
});
