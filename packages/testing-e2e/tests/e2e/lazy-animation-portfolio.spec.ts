import { expect, test } from "@playwright/test";

type WindowWithInitialPageLoad = Window & {
	initialAstroPageLoad: Promise<void>;
};

test("loads animation helpers when an animated element approaches the viewport", async ({
	page,
	browserName,
}) => {
	test.skip(browserName !== "chromium", "Network and CPU throttling use CDP.");
	const animationRequests: string[] = [];
	page.on("request", (request) => {
		if (new URL(request.url()).pathname.includes("/text-animations.")) {
			animationRequests.push(request.url());
		}
	});
	const devTools = await page.context().newCDPSession(page);
	await devTools.send("Network.enable");
	await devTools.send("Network.emulateNetworkConditions", {
		offline: false,
		latency: 150,
		downloadThroughput: 200_000,
		uploadThroughput: 50_000,
		connectionType: "cellular4g",
	});
	await devTools.send("Emulation.setCPUThrottlingRate", { rate: 4 });

	await page.addInitScript(() => {
		history.scrollRestoration = "manual";
		const testWindow = window as WindowWithInitialPageLoad;
		testWindow.initialAstroPageLoad = new Promise((resolve) => {
			document.addEventListener(
				"astro:page-load",
				() => {
					window.scrollTo(0, 0);
					resolve();
				},
				{ once: true },
			);
		});
	});
	await page.setViewportSize({ width: 393, height: 852 });
	await page.goto(`/?lazy-animation-test=${Date.now()}`);
	await page.evaluate(async () => {
		await (window as WindowWithInitialPageLoad).initialAstroPageLoad;
	});
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
	const firstAnimatedText = page.locator("[data-text-animation]").first();
	await expect(firstAnimatedText).toBeVisible();
	await page.waitForTimeout(300);

	expect(animationRequests).toHaveLength(0);

	await page.mouse.wheel(0, 200);
	await expect.poll(() => animationRequests.length).toBeGreaterThan(0);
	await devTools.detach();
});

test("does not load animation helpers when reduced motion is requested", async ({
	page,
}) => {
	const animationRequests: string[] = [];
	page.on("request", (request) => {
		if (new URL(request.url()).pathname.includes("/text-animations.")) {
			animationRequests.push(request.url());
		}
	});
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 393, height: 852 });
	await page.goto(`/?reduced-motion-test=${Date.now()}`);
	await page.evaluate(() => window.scrollBy(0, 400));
	await page.waitForTimeout(300);

	expect(animationRequests).toHaveLength(0);
});
