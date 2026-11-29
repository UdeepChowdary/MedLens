import { Page } from "@playwright/test";

export const TEST_USER = {
  uid: "usr_playwright_test_01",
  email: "playwright@medlens.health",
  displayName: "Playwright Tester",
  photoURL: null,
};

/**
 * Seeds local demo authentication in localStorage so protected /dashboard/* routes
 * authenticate deterministically in local/CI mode without external Firebase OAuth popups.
 */
export async function signInLocalDemo(page: Page): Promise<void> {
  await page.addInitScript((user) => {
    window.localStorage.setItem("medlens_local_user", JSON.stringify(user));
    window.localStorage.setItem("medlens_session_id", user.uid);
  }, TEST_USER);
}
