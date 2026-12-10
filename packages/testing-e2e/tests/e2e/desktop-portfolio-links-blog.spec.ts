import { expect, test } from "@playwright/test";
import { expectSpanishPortfolioLinks, selectors } from "../fixtures";

test.describe("Spanish blog portfolio navigation", () => {
	test("opens matching sections from the desktop header", async ({ page }) => {
		// Open the blog with the desktop header visible.
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto("/");
		const header = page.locator(selectors.navigation.mainNav);

		// Verify the four cross-site handoffs target the Spanish portfolio.
		await expectSpanishPortfolioLinks(header);

		// Blog remains on the current origin.
		await expect(
			header.getByRole("link", { name: "Blog", exact: true }),
		).toHaveAttribute("href", "/");
	});
});
