import { expect, test } from "@playwright/test";

const cardSelector = '[data-card-animation="micro-scale-fade"] > article';
type WindowWithInitialPageLoad = Window & {
	initialAstroPageLoad: Promise<void>;
};

test("AnimatedCard applies its selected effect to the visible card", async ({
	page,
}) => {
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
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.goto(`/?animated-card-test=${Date.now()}`);
	await page.evaluate(async () => {
		await (window as WindowWithInitialPageLoad).initialAstroPageLoad;
	});
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
	const card = page.locator(cardSelector).first();
	await expect(card).toBeAttached();
	await card.scrollIntoViewIfNeeded();
	await expect
		.poll(() =>
			card.evaluate(
				(element) => element.parentElement?.dataset.cardAnimationBound,
			),
		)
		.toBe("true");

	await expect
		.poll(() =>
			card.evaluate((element) => {
				const animation = element.getAnimations()[0];
				const timing = animation?.effect?.getTiming();
				return timing
					? { duration: timing.duration, easing: timing.easing }
					: null;
			}),
		)
		.toEqual({
			duration: 600,
			easing: "cubic-bezier(0.32, 0.72, 0, 1)",
		});
});

test("AnimatedCard remains static when reduced motion is requested", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	const card = page.locator(cardSelector).first();
	await expect(card).toBeAttached();
	await card.scrollIntoViewIfNeeded();

	await expect(card).toHaveCSS("opacity", "1");
	expect(await card.evaluate((element) => element.getAnimations().length)).toBe(
		0,
	);
});
