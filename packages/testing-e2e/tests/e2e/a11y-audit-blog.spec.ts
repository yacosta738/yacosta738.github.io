import { expect, test } from "@playwright/test";
import { auditRoute } from "../fixtures/a11y";

/**
 * Blog-specific a11y audit routes.
 * Excluded from portfolio test runs via testIgnore pattern.
 */
test.describe("Accessibility audit (blog)", () => {
	test("article links include their visible CTA in the accessible name", async ({
		page,
	}) => {
		await page.goto("/");

		const articleLinks = page.locator(".blog-article-card__link");
		await expect(articleLinks.first()).toBeVisible();

		for (const articleLink of await articleLinks.all()) {
			await expect(articleLink).toHaveAccessibleName(/Read more|Leer más/);
		}
	});

	for (const theme of ["light", "dark"] as const) {
		test(`blog homepage has no ${theme} theme violations`, async ({ page }) => {
			await auditRoute(page, "/", theme);
		});

		test(`search page has no ${theme} theme violations`, async ({ page }) => {
			await auditRoute(page, "/search", theme);
		});

		test(`Spanish blog homepage has no ${theme} theme violations`, async ({
			page,
		}) => {
			await auditRoute(page, "/es", theme);
		});
	}
});
