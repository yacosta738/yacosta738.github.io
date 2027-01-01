import { expect, test } from "@playwright/test";

test("language suggestion accessible name matches its visible destination", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.goto("/es/");
	const languageLink = page.locator("#js-link");

	await expect(languageLink).toBeVisible();
	await expect(languageLink).toHaveText("English");
	await expect(languageLink).toHaveAccessibleName("English");
});

test("first Tab press on /es/ focuses skip link before LocaleSuggest", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.goto("/es/");

	const languageLink = page.locator("#js-link");
	await expect(languageLink).toBeVisible();

	await page.keyboard.press("Tab");

	const skipLink = page.locator('header > a[href="#main-content"]');
	await expect(skipLink).toBeFocused();
	await expect(languageLink).not.toBeFocused();
});
