import { expect, test } from "@playwright/test";

test("the mobile drawer enters from the right and stays on that edge", async ({
	page,
}) => {
	await page.setViewportSize({ width: 440, height: 956 });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/");

	const menu = page.locator('button[aria-controls="mobile-drawer"]:visible');
	const drawer = page.locator("#mobile-drawer");

	// Sample inside the MutationObserver, before Playwright's click returns.
	const capture = drawer.evaluate((dialog) => {
		const viewWidth = document.documentElement.clientWidth;
		return new Promise<{
			viewWidth: number;
			frames: { left: number; right: number; scrollX: number }[];
			animated: boolean;
		}>((resolve) => {
			new MutationObserver((_, observer) => {
				if (!dialog.hasAttribute("open")) return;
				observer.disconnect();
				const frames: { left: number; right: number; scrollX: number }[] = [];
				const sample = () => {
					const { left, right } = dialog.getBoundingClientRect();
					frames.push({ left, right, scrollX: window.scrollX });
				};
				sample();
				const transitions = dialog
					.getAnimations()
					.filter((animation) => animation.effect instanceof KeyframeEffect);
				const sampler = window.setInterval(sample, 16);
				void Promise.allSettled(
					transitions.map((animation) => animation.finished),
				).then(() => {
					window.clearInterval(sampler);
					sample();
					resolve({ viewWidth, frames, animated: transitions.length > 0 });
				});
			}).observe(dialog, { attributes: true, attributeFilter: ["open"] });
		});
	});

	await menu.click();
	const { viewWidth, frames, animated } = await capture;
	const last = frames.at(-1);
	expect(last).toBeDefined();
	expect(last?.left).toBeGreaterThan(0);
	expect(Math.abs((last?.right ?? 0) - viewWidth)).toBeLessThan(2);
	expect(
		frames.every(
			({ right, scrollX }) => right >= viewWidth - 2 && scrollX === 0,
		),
	).toBe(true);
	if (animated) {
		expect(frames[0]?.left).toBeGreaterThanOrEqual(viewWidth - 2);
	}

	await expect(drawer).toBeVisible();
	await drawer.locator("button[data-drawer-close]").click();
	await expect(drawer).not.toHaveAttribute("open", "");
});
