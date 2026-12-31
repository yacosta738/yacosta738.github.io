import { expect, test } from "@playwright/test";
import {
	auditRoute,
	expectControlBorderContrast,
	setTheme,
} from "../fixtures/a11y";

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

		test(`search input meets WCAG 2.2 SC 1.4.11 border contrast in ${theme} theme`, async ({
			page,
		}) => {
			await page.emulateMedia({ reducedMotion: "reduce" });
			await page.goto("/search");
			await setTheme(page, theme);

			const searchInput = page.locator(
				"#search .pagefind-ui .pagefind-ui__search-input",
			);
			await expect(searchInput).toBeVisible();
			// Blur the autofocused input so we verify its resting border contrast
			await searchInput.blur();
			await expectControlBorderContrast(
				page,
				"#search .pagefind-ui .pagefind-ui__search-input",
			);
		});

		test(`Spanish blog homepage has no ${theme} theme violations`, async ({
			page,
		}) => {
			await auditRoute(page, "/es", theme);
		});
	}
});
