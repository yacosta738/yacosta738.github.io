import { expect, test } from "@playwright/test";

test("keeps the decorative effect automatic without adding a control", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.goto(`/?technology-animation-test=${Date.now()}`);
	const activeIcon = page.locator(
		"#icons .tech-icon.animate-moving-background",
	);

	expect(await page.locator("[data-technology-animation-toggle]").count()).toBe(
		0,
	);
	await expect
		.poll(() =>
			activeIcon.evaluate((icon) =>
				icon
					.getAnimations()
					.some((animation) => animation.playState === "running"),
			),
		)
		.toBe(true);
});
