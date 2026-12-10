import { expect, test } from "@playwright/test";
import { expectSpanishPortfolioLinks, selectors } from "../fixtures";

test.describe("Spanish blog portfolio navigation", () => {
	test("opens matching sections from the mobile drawer", async ({ page }) => {
		// Open the blog at an iPhone-sized viewport.
		await page.setViewportSize({ width: 440, height: 956 });
		await page.goto("/");

		// Open the mobile drawer using the menu button's accessible name.
		await page.getByRole("button", { name: "Abrir menú" }).click();
		const drawer = page.locator(selectors.navigation.blogDrawerNav);

		// Verify the four cross-site handoffs target the Spanish portfolio.
		await expectSpanishPortfolioLinks(drawer);

		// Blog remains on the current origin.
		await expect(
			drawer.getByRole("link", { name: "Blog", exact: true }),
		).toHaveAttribute("href", "/");
	});
});
