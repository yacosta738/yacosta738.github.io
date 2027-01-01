import { expect, test } from "@playwright/test";

test.describe("TextAnimation accessibility and layout (portfolio)", () => {
	test("section headings keep semantic DOM, visibility, and accessible names after animation init", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto("/");

		const animatedHeadings = page.locator(
			'section h2 [data-text-animation="micro-scale-fade"]',
		);
		await expect(animatedHeadings.first()).toBeAttached();

		const firstWrapper = animatedHeadings.first();
		await firstWrapper.scrollIntoViewIfNeeded();
		await expect(firstWrapper).toHaveClass(/text-animation--initialized/);

		// Wait for micro-scale-fade WAAPI animation to settle
		await expect
			.poll(() =>
				firstWrapper.evaluate((el) => Number(getComputedStyle(el).opacity)),
			)
			.toBeGreaterThan(0.95);

		// Whole-unit animation preserves child markup without injecting split units
		await expect(firstWrapper.locator(".numbered-heading")).toHaveCount(1);
		await expect(firstWrapper.locator(".text-animation-unit")).toHaveCount(0);

		const parentHeading = page
			.locator('section h2:has([data-text-animation="micro-scale-fade"])')
			.first();
		const visibleHeadingText = (await parentHeading.innerText()).trim();
		expect(visibleHeadingText.length).toBeGreaterThan(0);
		await expect(parentHeading).toHaveAccessibleName(
			new RegExp(visibleHeadingText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
		);
	});

	test("reduced-motion keeps animated section headings immediately visible without wrapping", async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto("/");

		const firstWrapper = page
			.locator('section h2 [data-text-animation="micro-scale-fade"]')
			.first();
		await firstWrapper.scrollIntoViewIfNeeded();
		await page.waitForTimeout(300);

		const opacity = await firstWrapper.evaluate(
			(el) => getComputedStyle(el).opacity,
		);
		expect(opacity).toBe("1");
		await expect(firstWrapper.locator(".text-animation-unit")).toHaveCount(0);
		await expect(firstWrapper.locator(".numbered-heading")).toHaveCount(1);
	});

	test("small-viewport section headings wrap cleanly without horizontal overflow", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await page.goto("/");

		const firstWrapper = page
			.locator('section h2 [data-text-animation="micro-scale-fade"]')
			.first();
		await firstWrapper.scrollIntoViewIfNeeded();
		await expect(firstWrapper).toHaveClass(/text-animation--initialized/);

		const overflow = await page.evaluate(() => ({
			scrollWidth: document.documentElement.scrollWidth,
			clientWidth: document.documentElement.clientWidth,
		}));
		expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
	});
});
