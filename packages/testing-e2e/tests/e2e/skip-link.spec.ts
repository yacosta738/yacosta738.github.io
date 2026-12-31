import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { setTheme } from "../fixtures/a11y";

test.describe("Skip link accessibility", () => {
	test("first Tab focuses a visible, unclipped skip link inside header and activates #main-content", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.goto("/");
		await page.locator("main#main-content").waitFor({ state: "visible" });

		await page.keyboard.press("Tab");

		const skipLink = page.locator('header > a[href="#main-content"]');
		await expect(skipLink).toBeFocused();
		await expect(skipLink).toBeVisible();

		const styles = await skipLink.evaluate((el) => {
			const computed = window.getComputedStyle(el);
			const rect = el.getBoundingClientRect();
			return {
				width: rect.width,
				height: rect.height,
				top: rect.top,
				left: rect.left,
				overflow: computed.overflow,
				clip: computed.clip,
				backgroundColor: computed.backgroundColor,
				color: computed.color,
				boxShadow: computed.boxShadow,
				outlineStyle: computed.outlineStyle,
			};
		});

		expect(styles.width).toBeGreaterThan(20);
		expect(styles.height).toBeGreaterThan(20);
		expect(styles.top).toBeGreaterThanOrEqual(0);
		expect(styles.left).toBeGreaterThanOrEqual(0);
		expect(styles.overflow).toBe("visible");
		expect(styles.clip).toBe("auto");
		expect(styles.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
		expect(styles.backgroundColor).not.toBe("transparent");
		expect(styles.boxShadow !== "none" || styles.outlineStyle !== "none").toBe(
			true,
		);

		await page.keyboard.press("Enter");
		await expect(page.locator("#main-content")).toBeFocused();
	});

	test("focusing the skip link reveals a hidden header (header.hide:focus-within)", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.goto("/");
		await page.locator("main#main-content").waitFor({ state: "visible" });

		const header = page.locator("header").first();
		const skipLink = header.locator('> a[href="#main-content"]');

		await header.evaluate((el) => {
			el.classList.add("hide", "scrolled");
		});

		await skipLink.focus();
		await expect(skipLink).toBeFocused();

		// Wait for header transform transition to settle
		await expect
			.poll(async () => {
				const rect = await skipLink.boundingBox();
				return rect ? rect.y : -999;
			})
			.toBeGreaterThanOrEqual(0);
	});

	for (const theme of ["light", "dark"] as const) {
		for (const viewport of [
			{ name: "desktop", width: 1280, height: 720 },
			{ name: "mobile", width: 390, height: 844 },
		] as const) {
			test(`skip link has zero axe region or contrast violations (${theme}, ${viewport.name})`, async ({
				page,
			}) => {
				await page.setViewportSize({
					width: viewport.width,
					height: viewport.height,
				});
				await page.emulateMedia({ reducedMotion: "reduce" });
				await page.goto("/");
				await page.locator("main#main-content").waitFor({ state: "visible" });
				await setTheme(page, theme);

				const skipLink = page.locator('header > a[href="#main-content"]');
				await skipLink.focus();
				await expect(skipLink).toBeFocused();

				const results = await new AxeBuilder({ page })
					.include('a[href="#main-content"]')
					.withRules(["region", "color-contrast"])
					.analyze();

				expect(results.violations).toEqual([]);
			});
		}
	}
});
