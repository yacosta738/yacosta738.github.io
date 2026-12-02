import { expect, test } from "@playwright/test";

test("shows the typed cursor while animating text", async ({ page }) => {
	await page.setViewportSize({ width: 393, height: 852 });
	await page.goto(`/?typed-cursor-test=${Date.now()}`);
	const typedText = page.locator(".typed-text").first();
	const cursor = typedText.locator(".typed-cursor");

	await expect(typedText.locator(".typed-content")).not.toBeEmpty();
	await typedText.scrollIntoViewIfNeeded();
	await expect(cursor).toHaveCSS("display", "inline-block");
});

test("hides the typed cursor when reduced motion is requested", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 393, height: 852 });
	await page.goto(`/?typed-cursor-reduced-test=${Date.now()}`);
	const typedText = page.locator(".typed-text").first();
	const cursor = typedText.locator(".typed-cursor");

	await expect(typedText.locator(".typed-content")).not.toBeEmpty();
	await expect(cursor).toHaveCSS("display", "none");
});
