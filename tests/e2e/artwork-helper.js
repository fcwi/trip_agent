import { expect } from "@playwright/test";

export async function expectCoverArtwork(page, tripId, theme) {
  const image = page.locator(".travel-cover__image img");
  const actualTheme = theme || await page.locator(".travel-shell").getAttribute("data-theme");
  const destination = tripId.split("_")[1];
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute("data-artwork-theme", actualTheme);
  await expect(image).toHaveAttribute("src", new RegExp(`/artwork/covers/${destination}-${actualTheme === "dark" ? "night" : "day"}\\.jpg$`));
  await expect.poll(() => image.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true);
}
