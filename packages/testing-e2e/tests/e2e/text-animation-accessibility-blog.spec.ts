import { expect, type Locator, type Page, test } from "@playwright/test";

async function tabUntilFocused(
	page: Page,
	target: Locator,
	maxTabs = 80,
): Promise<boolean> {
	const handle = await target.elementHandle();
	if (!handle) return false;

	for (let i = 0; i < maxTabs; i++) {
		await page.keyboard.press("Tab");
		const isFocused = await page.evaluate(
			(el) => document.activeElement === el,
			handle,
		);
		if (isFocused) {
			return true;
		}
	}
	return false;
}

test.describe("TextAnimation accessibility and interaction (blog)", () => {
	test("hero navigation links stay reachable by Tab/Enter, clickable by mouse, and keep visible accessible names after animation init", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto("/");

		// Wait for TextAnimation initialization on hero kicker and hero action pills
		const heroKickerWrapper = page
			.locator('.blog-hero [data-text-animation="per-character-rise"]')
			.first();
		await expect(heroKickerWrapper).toHaveClass(/text-animation--initialized/);
		await expect(
			heroKickerWrapper.locator(".text-animation-unit").first(),
		).toBeVisible();

		const heroActionWrappers = page.locator(
			'.blog-hero__actions [data-text-animation="micro-scale-fade"]',
		);
		await expect(heroActionWrappers).toHaveCount(3);
		for (const wrapper of await heroActionWrappers.all()) {
			await expect(wrapper).toHaveClass(/text-animation--initialized/);
		}

		// Kicker exposes unbroken sr-only text and hides character units from AT
		const kickerInfo = await page.evaluate(() => {
			const kicker = document.querySelector(".blog-hero__kicker");
			const srOnly = [...(kicker?.querySelectorAll(".sr-only") ?? [])].map(
				(el) => el.textContent,
			);
			const units = [
				...(kicker?.querySelectorAll(".text-animation-unit") ?? []),
			];
			return {
				srOnly,
				unitCount: units.length,
				allAriaHidden:
					units.length > 0 &&
					units.every((u) => u.getAttribute("aria-hidden") === "true"),
				visualText: units.map((u) => u.textContent).join(""),
			};
		});
		expect(kickerInfo.srOnly).toHaveLength(1);
		expect(kickerInfo.allAriaHidden).toBe(true);
		expect(kickerInfo.srOnly[0]).toBe(kickerInfo.visualText);

		// Hero navigation links remain native <a> elements with visible accessible names
		const heroLinks = page.locator(".blog-hero__actions a.blog-pill");
		await expect(heroLinks).toHaveCount(3);
		const firstHeroLink = heroLinks.nth(0);
		const secondHeroLink = heroLinks.nth(1);
		const firstHref = await firstHeroLink.getAttribute("href");
		const secondHref = await secondHeroLink.getAttribute("href");
		expect(firstHref).toBeTruthy();
		expect(secondHref).toBeTruthy();

		for (const link of await heroLinks.all()) {
			const visibleLabel = (await link.innerText()).trim();
			expect(visibleLabel.length).toBeGreaterThan(0);
			await expect(link).toHaveAccessibleName(visibleLabel);
			await expect(link.locator(".text-animation-unit")).toHaveCount(0);
		}

		// Tab must reach the hero navigation link and Enter must navigate to its expected destination
		const reachedFirst = await tabUntilFocused(page, firstHeroLink);
		expect(reachedFirst).toBe(true);
		await Promise.all([
			page.waitForURL((url) => url.pathname === firstHref),
			page.keyboard.press("Enter"),
		]);
		expect(new URL(page.url()).pathname).toBe(firstHref);

		// Mouse interaction must still work after animation initialization
		await page.goto("/");
		await expect(
			page
				.locator('.blog-hero__actions [data-text-animation="micro-scale-fade"]')
				.nth(1),
		).toHaveClass(/text-animation--initialized/);
		await Promise.all([
			page.waitForURL((url) => url.pathname === secondHref),
			secondHeroLink.click(),
		]);
		expect(new URL(page.url()).pathname).toBe(secondHref);
	});

	test("post-title links stay reachable by Tab/Enter, clickable by mouse, keep accessible names, and preserve line-clamp-3", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto("/author/yuniel-acosta-perez/");

		const firstHeading = page.locator("article h3").first();
		await firstHeading.evaluate((el) =>
			el.scrollIntoView({ behavior: "instant", block: "center" }),
		);

		const firstAnimWrapper = firstHeading.locator(
			'[data-text-animation="per-word-crossfade"]',
		);
		await expect(firstAnimWrapper).toHaveClass(/text-animation--initialized/);
		await expect(
			firstHeading.locator("a .text-animation-unit").first(),
		).toBeVisible();

		const firstPostLink = firstHeading.locator("a").first();
		const expectedHref = await firstPostLink.getAttribute("href");
		expect(expectedHref).toBeTruthy();

		const postCardInfo = await firstHeading.evaluate((h3) => {
			const a = h3.querySelector("a");
			const srOnly = [...(a?.querySelectorAll(".sr-only") ?? [])].map(
				(el) => el.textContent,
			);
			const units = [...(a?.querySelectorAll(".text-animation-unit") ?? [])];
			const style = getComputedStyle(h3);
			const lineHeight = Number.parseFloat(style.lineHeight);
			const height = h3.getBoundingClientRect().height;
			return {
				srOnly,
				unitCount: units.length,
				allAriaHidden:
					units.length > 0 &&
					units.every((u) => u.getAttribute("aria-hidden") === "true"),
				visualText: units.map((u) => u.textContent).join(""),
				lineClamp: style.webkitLineClamp,
				height,
				maxThreeLinesHeight: Number.isFinite(lineHeight)
					? lineHeight * 3 + 8
					: 200,
			};
		});

		expect(postCardInfo.srOnly).toHaveLength(1);
		expect(postCardInfo.allAriaHidden).toBe(true);
		expect(postCardInfo.srOnly[0]).toBe(postCardInfo.visualText);
		expect(postCardInfo.lineClamp).toBe("3");
		expect(postCardInfo.height).toBeLessThanOrEqual(
			postCardInfo.maxThreeLinesHeight,
		);

		// Accessible name must match the visible label
		await expect(firstPostLink).toHaveAccessibleName(postCardInfo.visualText);

		// Tab must reach the post-title link and Enter must navigate to its expected destination
		if (!expectedHref) {
			throw new Error("Expected post link href to be defined");
		}
		const expectedPathname = new URL(expectedHref, page.url()).pathname;
		const reachedPostLink = await tabUntilFocused(page, firstPostLink, 100);
		expect(reachedPostLink).toBe(true);
		await Promise.all([
			page.waitForURL((url) => url.pathname === expectedPathname),
			page.keyboard.press("Enter"),
		]);
		expect(new URL(page.url()).pathname).toBe(expectedPathname);

		// Mouse click must also navigate to the expected destination after animation init
		await page.goto("/author/yuniel-acosta-perez/");
		await firstHeading.evaluate((el) =>
			el.scrollIntoView({ behavior: "instant", block: "center" }),
		);
		await expect(firstAnimWrapper).toHaveClass(/text-animation--initialized/);
		await Promise.all([
			page.waitForURL((url) => url.pathname === expectedPathname),
			firstPostLink.click(),
		]);
		expect(new URL(page.url()).pathname).toBe(expectedPathname);
	});

	test("reduced-motion leaves original DOM untouched and immediately visible", async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.setViewportSize({ width: 1280, height: 900 });

		await page.goto("/");
		await page.waitForTimeout(400);

		const heroCheck = await page.evaluate(() => {
			const kicker = document.querySelector(".blog-hero__kicker");
			return {
				heroLinks: document.querySelectorAll(".blog-hero__actions a.blog-pill")
					.length,
				animationUnits: document.querySelectorAll(".text-animation-unit")
					.length,
				injectedSrOnly: document.querySelectorAll(
					"[data-text-animation] .sr-only",
				).length,
				kickerOpacity: kicker ? getComputedStyle(kicker).opacity : null,
			};
		});
		expect(heroCheck.heroLinks).toBe(3);
		expect(heroCheck.animationUnits).toBe(0);
		expect(heroCheck.injectedSrOnly).toBe(0);
		expect(heroCheck.kickerOpacity).toBe("1");

		await page.goto("/author/yuniel-acosta-perez/");
		const firstHeading = page.locator("article h3").first();
		await firstHeading.scrollIntoViewIfNeeded();
		await page.waitForTimeout(400);

		const firstLink = firstHeading.locator("a").first();
		const visibleTitle = (await firstLink.innerText()).trim();
		await expect(firstLink).toHaveAccessibleName(visibleTitle);
		await expect(firstHeading.locator(".text-animation-unit")).toHaveCount(0);
		await expect(firstHeading.locator(".sr-only")).toHaveCount(0);
	});

	test("small-viewport line wrapping and nested inline emphasis preserve word spacing and line-clamp", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await page.goto("/author/yuniel-acosta-perez/");

		const firstHeading = page.locator("article h3").first();
		await firstHeading.evaluate((el) =>
			el.scrollIntoView({ behavior: "instant", block: "center" }),
		);
		await expect(
			firstHeading.locator('[data-text-animation="per-word-crossfade"]'),
		).toHaveClass(/text-animation--initialized/);

		const layoutCheck = await firstHeading.evaluate((h3) => {
			const style = getComputedStyle(h3);
			const lineHeight = Number.parseFloat(style.lineHeight);
			const height = h3.getBoundingClientRect().height;
			return {
				scrollWidth: document.documentElement.scrollWidth,
				clientWidth: document.documentElement.clientWidth,
				lineClamp: style.webkitLineClamp,
				height,
				maxThreeLinesHeight: Number.isFinite(lineHeight)
					? lineHeight * 3 + 8
					: 200,
			};
		});
		expect(layoutCheck.scrollWidth).toBeLessThanOrEqual(
			layoutCheck.clientWidth,
		);
		expect(layoutCheck.lineClamp).toBe("3");
		expect(layoutCheck.height).toBeLessThanOrEqual(
			layoutCheck.maxThreeLinesHeight,
		);

		// Verify nested inline emphasis spacing at small viewport using the live TextAnimation bundle
		await page.evaluate(() => {
			const container = document.createElement("h3");
			container.id = "nested-emphasis-regression";
			container.className =
				"font-display text-2xl leading-[124%] max-w-[260px] line-clamp-3";
			container.innerHTML =
				'<span class="text-animation text-animation--per-word-crossfade" data-text-animation="per-word-crossfade" data-animation-delay="0" style="display: inline; transform-style: preserve-3d;"><a href="/search/">Hello<em> world</em> and <strong>resilient </strong>systems wrap cleanly</a></span>';
			document.body.prepend(container);
			container.scrollIntoView({ behavior: "instant", block: "center" });
			document.dispatchEvent(new Event("astro:page-load"));
		});

		const syntheticWrapper = page.locator(
			"#nested-emphasis-regression [data-text-animation]",
		);
		await expect(syntheticWrapper).toHaveClass(/text-animation--initialized/);
		await expect(
			syntheticWrapper.locator(".text-animation-unit").first(),
		).toBeVisible();

		const syntheticLink = page.locator("#nested-emphasis-regression a");
		await expect(syntheticLink).toHaveAccessibleName(
			"Hello world and resilient systems wrap cleanly",
		);

		const emphasisCheck = await syntheticLink.evaluate((a) => {
			const units = [...a.querySelectorAll(".text-animation-unit")];
			const visualText = units.map((u) => u.textContent).join("");
			const srText = [...a.querySelectorAll(".sr-only")]
				.map((s) => s.textContent)
				.join("");
			const wordRects = units
				.filter((u) => /\S/.test(u.textContent ?? ""))
				.map((u) => ({
					text: u.textContent,
					top: Math.round(u.getBoundingClientRect().top),
					left: Math.round(u.getBoundingClientRect().left),
					right: Math.round(u.getBoundingClientRect().right),
				}));
			const distinctLines = new Set(wordRects.map((r) => r.top)).size;
			const helloRect = wordRects.find((r) => r.text === "Hello");
			const worldRect = wordRects.find((r) => r.text === "world");
			return {
				visualText,
				srText,
				distinctLines,
				helloWorldGap:
					helloRect && worldRect && helloRect.top === worldRect.top
						? worldRect.left - helloRect.right
						: null,
			};
		});

		expect(emphasisCheck.srText).toBe(
			"Hello world and resilient systems wrap cleanly",
		);
		expect(emphasisCheck.visualText).toBe(
			"Hello world and resilient systems wrap cleanly",
		);
		expect(emphasisCheck.distinctLines).toBeGreaterThanOrEqual(2);
		if (emphasisCheck.helloWorldGap !== null) {
			expect(emphasisCheck.helloWorldGap).toBeGreaterThan(0);
		}
	});
});
