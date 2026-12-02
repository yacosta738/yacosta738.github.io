import { expect, test } from "@playwright/test";

test("shows reload guidance when the lazy contact module fails to load", async ({
	page,
}) => {
	let failedModuleRequests = 0;
	await page.route(/contact-form/, (route) => {
		failedModuleRequests++;
		return route.abort();
	});
	await page.setViewportSize({ width: 393, height: 852 });
	await page.goto(`/?contact-resilience-test=${Date.now()}`);
	await page.locator("#contact-form").scrollIntoViewIfNeeded();
	await expect.poll(() => failedModuleRequests).toBeGreaterThan(0);

	const loadError = page.locator("#contact-module-load-error");
	await expect(loadError).toBeVisible();
	await expect(loadError).toContainText(
		"The contact form could not load. Reload the page to try again.",
	);
});
