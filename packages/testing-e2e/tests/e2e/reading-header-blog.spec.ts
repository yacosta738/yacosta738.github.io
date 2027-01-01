import { expect, test } from "@playwright/test";

const article = "/2022/10/22/caching-results-with-spring-boot/";

for (const colorScheme of ["light", "dark"] as const) {
	test.describe(colorScheme, () => {
		test.use({ colorScheme, reducedMotion: "reduce" });
		test("the returning navigation covers the reading tools but leaves the progress line", async ({
			page,
		}) => {
			await page.goto(article);

			const siteHeader = page.locator("[data-header-scroll]");
			const readingToolbar = page.locator("[data-progress-bar]");
			const readingTools = readingToolbar.locator(
				"[data-reading-toolbar-content]",
			);
			const indicator = readingToolbar.getByRole("progressbar");
			const scrollTo = (top: number) =>
				page.evaluate(
					(y) => window.scrollTo({ top: y, behavior: "instant" }),
					top,
				);
			await expect(readingToolbar).toHaveAttribute("inert", "");
			await expect(siteHeader).not.toHaveClass(/\bhide\b/);
			await expect(siteHeader).toHaveCSS("animation-name", "none");
			await expect(siteHeader).toHaveCSS("transition-duration", "0s");
			await scrollTo(780);
			await expect(siteHeader).toHaveClass(/\bhide\b/);
			await expect(siteHeader).toHaveCSS("display", "none");
			await expect(readingToolbar).not.toHaveAttribute("inert", "");
			await expect(readingToolbar).toHaveCSS("opacity", "1");
			await expect(readingTools).toBeVisible();
			expect(await indicator.evaluate((element) => element.tagName)).toBe(
				"PROGRESS",
			);

			await scrollTo(550);
			await expect(siteHeader).not.toHaveClass(/\bhide\b/);
			await expect(siteHeader).toHaveCSS(
				"background-color",
				colorScheme === "dark" ? "rgb(17, 34, 51)" : "rgb(246, 245, 242)",
			);
			await expect(readingTools).toBeHidden();
			await expect(readingToolbar).toHaveCSS("opacity", "1");
			await expect(indicator).toBeVisible();
			await expect
				.poll(() =>
					indicator.evaluate(
						(element) => (element as HTMLProgressElement).value,
					),
				)
				.toBeGreaterThan(0);
			await expect(indicator).toHaveCSS("height", "4px");
			await expect
				.poll(() =>
					indicator.evaluate((element) => {
						const elementWidth = element.getBoundingClientRect().width;
						const trackWidth =
							element.parentElement?.getBoundingClientRect().width ?? 0;
						return Math.abs(elementWidth - trackWidth);
					}),
				)
				.toBeLessThan(1);
			await expect
				.poll(async () => {
					const headerBox = await siteHeader.boundingBox();
					const lineBox = await indicator.boundingBox();
					return Math.abs(
						(lineBox?.y ?? -100) -
							((headerBox?.y ?? 0) + (headerBox?.height ?? 0)),
					);
				})
				.toBeLessThan(2);

			await scrollTo(780);
			await expect(siteHeader).toHaveClass(/\bhide\b/);
			await expect(readingTools).toBeVisible();

			await scrollTo(0);
			await expect(siteHeader).not.toHaveClass(/\bhide\b/);
			await expect(readingToolbar).toHaveCSS("opacity", "0");
		});
	});
}

test.describe("header movement without reduced motion", () => {
	test.use({ reducedMotion: "no-preference" });
	test("moves the hidden header above the viewport", async ({ page }) => {
		await page.goto(article);
		const siteHeader = page.locator("[data-header-scroll]");

		await page.evaluate(() =>
			window.scrollTo({ top: 780, behavior: "instant" }),
		);
		await expect(siteHeader).toHaveClass(/\bhide\b/);
		await expect
			.poll(async () => {
				const headerBox = await siteHeader.boundingBox();
				return headerBox
					? headerBox.y + headerBox.height
					: Number.POSITIVE_INFINITY;
			})
			.toBeLessThanOrEqual(0);
	});
});

test.describe("resizing with reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("keeps the progress line below the navigation after resizing it while hidden", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(article);

		const siteHeader = page.locator("[data-header-scroll]");
		const readingToolbar = page.locator("[data-progress-bar]");
		const readingTools = readingToolbar.locator(
			"[data-reading-toolbar-content]",
		);
		const indicator = readingToolbar.getByRole("progressbar");
		const scrollTo = (top: number) =>
			page.evaluate(
				(y) => window.scrollTo({ top: y, behavior: "instant" }),
				top,
			);

		await scrollTo(780);
		await expect(siteHeader).toBeHidden();
		await expect(readingTools).toBeVisible();

		await page.setViewportSize({ width: 850, height: 900 });
		await page.evaluate(
			() =>
				new Promise((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(resolve)),
				),
		);
		await expect(siteHeader).toBeHidden();

		await scrollTo(550);
		await expect(siteHeader).toBeVisible();
		await expect(readingTools).toBeHidden();
		await expect
			.poll(() =>
				indicator.evaluate((element) => (element as HTMLProgressElement).value),
			)
			.toBeGreaterThan(0);
		await expect
			.poll(async () => {
				const headerBox = await siteHeader.boundingBox();
				const lineBox = await indicator.boundingBox();
				if (!headerBox || !lineBox) return Number.POSITIVE_INFINITY;
				return Math.abs(lineBox.y - headerBox.y - headerBox.height);
			})
			.toBeLessThan(2);

		await scrollTo(780);
		await expect(siteHeader).toBeHidden();
		await expect(readingTools).toBeVisible();
	});
});
