import { expect, test } from "@playwright/test";

test("the blog navigation keeps one theme toggle and remembers the choice", async ({
	page,
}) => {
	await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
	await page.goto("/");

	const menu = page.getByRole("button", { name: "Abrir menú", exact: true });
	const openControls = async () => {
		if (await menu.isVisible()) {
			await menu.click();
			await expect(page.locator("#mobile-drawer")).toBeVisible();
		}
		return page.getByRole("button", { name: "Alternar Tema", exact: true });
	};

	const html = page.locator("html");
	await expect(html).toHaveAttribute("data-theme-preference", "system");
	const toggle = await openControls();
	await expect(toggle).toHaveCount(1);
	await expect(page.locator(".theme-system-button")).toHaveCount(0);
	await expect(toggle.locator('[data-icon="lucide:sun"]')).toBeVisible();

	await toggle.click();
	await expect(html).toHaveAttribute("data-theme-preference", "light");
	await expect(toggle.locator('[data-icon="lucide:moon"]')).toBeVisible();

	await page.reload();
	const reloaded = await openControls();
	await expect(reloaded).toHaveCount(1);
	await expect(html).toHaveAttribute("data-theme-preference", "light");
	await expect(reloaded.locator('[data-icon="lucide:moon"]')).toBeVisible();

	await reloaded.click();
	await expect(html).toHaveAttribute("data-theme-preference", "dark");
	await expect(reloaded.locator('[data-icon="lucide:sun"]')).toBeVisible();
});
