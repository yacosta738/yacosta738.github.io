import { test } from "@playwright/test";
import {
	auditRoute,
	expectControlBorderContrast,
	setTheme,
} from "../fixtures/a11y";

/**
 * Portfolio-specific a11y audit routes.
 * Excluded from blog test runs via testIgnore pattern.
 */
test.describe("Accessibility audit (portfolio)", () => {
	for (const theme of ["light", "dark"] as const) {
		test(`Spanish homepage has no ${theme} theme violations`, async ({
			page,
		}) => {
			await auditRoute(page, "/es", theme);
		});

		test(`contact form inputs meet WCAG 2.2 SC 1.4.11 border contrast in ${theme} theme`, async ({
			page,
		}) => {
			await page.emulateMedia({ reducedMotion: "reduce" });
			await page.goto("/");
			await setTheme(page, theme);
			await page.locator("#contact-form").scrollIntoViewIfNeeded();

			for (const selector of ["#name", "#email", "#subject", "#message"]) {
				await expectControlBorderContrast(page, selector);
			}
		});
	}
});
