import { expect, test } from "@playwright/test";

test("mobile drawer stays static with reduced motion and supports dismissal", async ({
	page,
}) => {
	await page.setViewportSize({ width: 393, height: 852 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");

	const openButton = page.getByRole("button", { name: "Open menu" });
	const drawer = page.locator("#mobile-drawer");
	await openButton.click();
	await expect(drawer).toBeVisible();
	await expect(drawer).toHaveAttribute("closedby", "any");
	await expect
		.poll(() => drawer.evaluate((element) => element.matches(":modal")))
		.toBe(true);

	const drawerStyles = await drawer.evaluate((element) => {
		const dialogStyle = getComputedStyle(element);
		const backdropStyle = getComputedStyle(element, "::backdrop");
		return {
			translate: dialogStyle.translate,
			transitionDuration: dialogStyle.transitionDuration,
			backdropTransitionDuration: backdropStyle.transitionDuration,
			backdropBackgroundColor: backdropStyle.backgroundColor,
			backdropFilter: backdropStyle.backdropFilter,
		};
	});

	expect(drawerStyles).toEqual({
		translate: "0px",
		transitionDuration: "0s",
		backdropTransitionDuration: "0s",
		backdropBackgroundColor: "rgba(0, 0, 0, 0.5)",
		backdropFilter: "blur(4px)",
	});

	await drawer.getByRole("button", { name: "Close menu" }).click();
	await expect(drawer).not.toBeVisible();
	await expect(openButton).toBeFocused();

	await openButton.click();
	await expect(drawer).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(drawer).not.toBeVisible();
	await expect(openButton).toBeFocused();
});
