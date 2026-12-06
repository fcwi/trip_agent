import { expect, test } from "@playwright/test";
import { authenticate } from "./auth-fixture.js";

const blockExternalRequests = async (page) => {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") {
      await route.continue();
      return;
    }
    await route.abort("blockedbyclient");
  });
};

// The app starts in light or dark mode depending on the runner's local hour.
async function setAppearance(page, theme) {
  const shell = page.locator(".travel-shell");
  const current = await shell.getAttribute("data-theme");
  expect(["light", "dark"]).toContain(current);
  if (current !== theme) {
    await page
      .getByRole("button", {
        name: theme === "dark" ? "切換到深色模式" : "切換到亮色模式",
        exact: true,
      })
      .click();
  }
  await expect(shell).toHaveAttribute("data-theme", theme);
}

test.describe("Standard, Senior & Kids View Modes", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await blockExternalRequests(page);
    await authenticate(page);
    await page.goto("/");
    await expect(
      page.getByRole("button", { name: "行程標題；連續點擊可開啟測試模式" }),
    ).toBeVisible();
  });

  test("Senior mode enlarges typography, supports overview driver card, AI two-way voice, and zero overflow in light & dark", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "長輩／兒童模式" }).click();
    await page.getByRole("menuitemradio", { name: /長輩模式/ }).click();

    await expect(page.locator("html")).toHaveAttribute("data-view-mode", "senior");

    const headerTitleSize = await page
      .locator(".travel-header__title")
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(headerTitleSize).toBeGreaterThanOrEqual(21);

    const dayStripLabelSize = await page
      .locator(".journal-route-day small")
      .first()
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(dayStripLabelSize).toBeGreaterThanOrEqual(15);

    // Emergency contact is immediately visible in Senior mode without expanding FlightInfoCard
    await expect(page.getByText("緊急聯絡：")).toBeVisible();

    // Overview quick action: open driver address card directly
    const driverBtn = page.getByRole("button", { name: "給司機看今晚飯店" });
    await expect(driverBtn).toBeVisible();
    await driverBtn.click();
    const driverDialog = page.getByRole("dialog");
    await expect(driverDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(driverDialog).toBeHidden();

    // Navigate to Day 1 and check timeline description font size
    await page.locator(".travel-day-index ol button").first().click();
    const descSize = await page
      .locator(".travel-timeline-event__description")
      .first()
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(descSize).toBeGreaterThanOrEqual(18);

    // AI tab: two-way voice buttons and no "存入記事" button
    await page.getByRole("button", { name: /^導遊/ }).click();
    await expect(page.getByRole("button", { name: "我說中文" })).toBeVisible();
    await expect(page.getByRole("button", { name: /對方說/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "存入記事" })).toHaveCount(0);

    // Guides tab loads cleanly
    await page.getByRole("button", { name: /^指南/ }).click();
    await expect(
      page.getByRole("heading", { name: "實用參考指南" }),
    ).toBeVisible();

    // Check horizontal overflow in light mode, then dark mode
    await setAppearance(page, "light");
    const lightOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(lightOverflow).toBe(false);

    await setAppearance(page, "dark");
    const darkOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(darkOverflow).toBe(false);
  });

  test("Kids mode shows stamp badges, dark-mode emergency card, nested Escape isolation, and multiplication exit gate", async ({
    page,
  }) => {
    // Switch to dark mode first
    await setAppearance(page, "dark");
    await expect(page.locator("html")).toHaveClass(/dark/);

    await page.getByRole("button", { name: "長輩／兒童模式" }).click();
    await page.getByRole("menuitemradio", { name: /兒童模式/ }).click();

    await expect(page.locator("html")).toHaveAttribute("data-view-mode", "kids");

    // TripDayIndex shows stamp badges even without weather forecast
    await expect(
      page.locator(".travel-day-index .travel-badge", { hasText: "0/" }).first(),
    ).toBeVisible();

    // Go to Day 1 and open KidsEmergencyCardModal in dark mode
    await page.locator(".travel-day-index button").first().click();
    await expect(
      page.getByRole("heading", { name: "今日探險關卡" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "走散急救卡" }).click();
    const emergencyDialog = page.getByRole("dialog", { name: "走散急救卡" });
    await expect(emergencyDialog).toBeVisible();

    const bgColor = await emergencyDialog.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    expect(bgColor).not.toBe("rgb(255, 255, 255)");

    // Open nested ParentGateModal, press Escape -> only ParentGateModal closes
    await page
      .getByRole("button", { name: /家長編輯聯絡資料/ })
      .click();
    const parentGate = page.getByRole("dialog", { name: "家長驗證" });
    await expect(parentGate).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(parentGate).toBeHidden();
    await expect(emergencyDialog).toBeVisible();

    // Close emergency card
    await page.keyboard.press("Escape");
    await expect(emergencyDialog).toBeHidden();

    // Stamp a stop on Day 1, return to overview, and test parent-gated stamp reset
    await page.getByRole("button", { name: "蓋章打卡" }).first().click();
    await page.getByRole("button", { name: "總覽" }).click();
    await expect(page.getByText(/已收集 1 \//)).toBeVisible();

    await page.getByRole("button", { name: "重設集章進度" }).click();
    const resetGate = page.getByRole("dialog", { name: "重設探險集章" });
    await expect(resetGate).toBeVisible();
    const resetPrompt = await resetGate
      .locator("text=/\\d+\\s*×\\s*\\d+\\s*=\\s*\\?/")
      .textContent();
    const resetMatch = resetPrompt.match(/(\d+)\s*×\s*(\d+)/);
    expect(resetMatch).not.toBeNull();
    await resetGate
      .getByLabel("算術題答案")
      .fill(String(Number(resetMatch[1]) * Number(resetMatch[2])));
    await resetGate.getByRole("button", { name: "確認解鎖" }).click();
    await expect(page.getByText(/已收集 0 \//)).toBeVisible();

    // Exit Kids mode via TripHeader compact switcher -> requires multiplication answer
    await page
      .getByRole("button", { name: /目前為兒童模式/ })
      .click();
    await page.getByRole("menuitemradio", { name: /標準模式/ }).click();

    const exitGate = page.getByRole("dialog", { name: "切回大人模式" });
    await expect(exitGate).toBeVisible();

    const promptText = await exitGate
      .locator("text=/\\d+\\s*×\\s*\\d+\\s*=\\s*\\?/")
      .textContent();
    const match = promptText.match(/(\d+)\s*×\s*(\d+)/);
    expect(match).not.toBeNull();
    const answer = String(Number(match[1]) * Number(match[2]));

    await exitGate.getByLabel("算術題答案").fill(answer);
    await exitGate.getByRole("button", { name: "確認解鎖" }).click();

    await expect(page.locator("html")).toHaveAttribute(
      "data-view-mode",
      "standard",
    );
  });
});
