import { expect, type Page, test } from "@playwright/test";

type TechnologyWindow = Window & {
	activeTechnologyIntervals: number;
	initialTechnologyIconCount: number;
	maximumTechnologyIntervals: number;
};

async function recordInitialIconCount(page: Page) {
	await page.addInitScript(() => {
		const testWindow = window as TechnologyWindow;
		testWindow.initialTechnologyIconCount = -1;
		document.addEventListener(
			"DOMContentLoaded",
			() => {
				testWindow.initialTechnologyIconCount =
					document.querySelectorAll("#icons .tech-icon").length;
			},
			{ once: true },
		);
	});
}

async function openHomepage(page: Page, scenario: string) {
	await page.goto(`/?technology-${scenario}-test=${Date.now()}`);
	// Static hosts can navigate from the legacy blog entry to /es/ with a
	// meta refresh. Wait for the app document rather than the redirect page.
	await page.locator("main").waitFor({ state: "attached" });
}

async function getVisibleIconCount(page: Page) {
	return page.locator("#icons .tech-icon").count();
}

test("renders no decorative SVGs in initial DOM and uses a bounded desktop pool", async ({
	page,
}) => {
	await recordInitialIconCount(page);
	await page.setViewportSize({ width: 1920, height: 1080 });
	await openHomepage(page, "pool");

	expect(
		await page.evaluate(
			() => (window as TechnologyWindow).initialTechnologyIconCount,
		),
	).toBe(0);
	await expect.poll(() => getVisibleIconCount(page)).toBeGreaterThan(0);
	expect(await getVisibleIconCount(page)).toBeLessThanOrEqual(12);
	expect(await page.locator("[data-technology-animation-toggle]").count()).toBe(
		0,
	);
});

test("does not create decorative SVGs below the desktop breakpoint", async ({
	page,
}) => {
	await recordInitialIconCount(page);
	await page.setViewportSize({ width: 393, height: 852 });
	await openHomepage(page, "mobile");

	expect(
		await page.evaluate(
			() => (window as TechnologyWindow).initialTechnologyIconCount,
		),
	).toBe(0);
	expect(await getVisibleIconCount(page)).toBe(0);
});

test("does not create the icon pool when reduced motion is requested", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await recordInitialIconCount(page);
	await page.setViewportSize({ width: 1920, height: 1080 });
	await openHomepage(page, "motion");

	expect(
		await page.evaluate(
			() => (window as TechnologyWindow).initialTechnologyIconCount,
		),
	).toBe(0);
	expect(await getVisibleIconCount(page)).toBe(0);
});

test("does not create the icon pool when Save-Data is enabled", async ({
	page,
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "connection", {
			configurable: true,
			value: {
				saveData: true,
				effectiveType: "4g",
				addEventListener() {},
				removeEventListener() {},
			},
		});
	});
	await recordInitialIconCount(page);
	await page.setViewportSize({ width: 1920, height: 1080 });
	await openHomepage(page, "save-data");

	expect(
		await page.evaluate(
			() => (window as TechnologyWindow).initialTechnologyIconCount,
		),
	).toBe(0);
	expect(await getVisibleIconCount(page)).toBe(0);
});

test("pauses and resumes the animation interval across visibility and navigation", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const activeIntervals = new Set<number>();
		let maximumIntervals = 0;
		const nativeSetInterval = window.setInterval.bind(window);
		const nativeClearInterval = window.clearInterval.bind(window);
		const testWindow = window as TechnologyWindow;

		testWindow.activeTechnologyIntervals = 0;
		testWindow.maximumTechnologyIntervals = 0;
		window.setInterval = ((handler, timeout, ...args) => {
			const intervalId = nativeSetInterval(handler, timeout, ...args);
			if (timeout === 3000) {
				activeIntervals.add(Number(intervalId));
				maximumIntervals = Math.max(maximumIntervals, activeIntervals.size);
				testWindow.activeTechnologyIntervals = activeIntervals.size;
				testWindow.maximumTechnologyIntervals = maximumIntervals;
			}
			return intervalId;
		}) as typeof window.setInterval;
		window.clearInterval = ((intervalId) => {
			activeIntervals.delete(Number(intervalId));
			testWindow.activeTechnologyIntervals = activeIntervals.size;
			return nativeClearInterval(intervalId);
		}) as typeof window.clearInterval;
	});
	await page.setViewportSize({ width: 1920, height: 1080 });
	await openHomepage(page, "lifecycle");
	await expect
		.poll(() =>
			page.evaluate(
				() => (window as TechnologyWindow).activeTechnologyIntervals,
			),
		)
		.toBe(1);

	await page.evaluate(() => {
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value: "hidden",
		});
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect
		.poll(() =>
			page.evaluate(
				() => (window as TechnologyWindow).activeTechnologyIntervals,
			),
		)
		.toBe(0);

	await page.evaluate(() => {
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value: "visible",
		});
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect
		.poll(() =>
			page.evaluate(
				() => (window as TechnologyWindow).activeTechnologyIntervals,
			),
		)
		.toBe(1);

	await page.evaluate(() => {
		document.dispatchEvent(new Event("astro:before-swap"));
	});
	await expect
		.poll(() =>
			page.evaluate(
				() => (window as TechnologyWindow).activeTechnologyIntervals,
			),
		)
		.toBe(0);
	await expect.poll(() => getVisibleIconCount(page)).toBe(0);

	await page.evaluate(() => {
		document.dispatchEvent(new Event("astro:page-load"));
	});
	await expect
		.poll(() =>
			page.evaluate(
				() => (window as TechnologyWindow).activeTechnologyIntervals,
			),
		)
		.toBe(1);
	expect(
		await page.evaluate(
			() => (window as TechnologyWindow).maximumTechnologyIntervals,
		),
	).toBe(1);
});
