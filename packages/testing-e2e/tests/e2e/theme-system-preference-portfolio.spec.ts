import { expect, type Page, test } from "@playwright/test";

async function openThemeControls(page: Page) {
	const menu = page.getByRole("button", { name: "Open menu" });
	if (await menu.isVisible()) {
		await menu.click();
		await expect(page.locator("#mobile-drawer")).toBeVisible();
	}
	return page.getByRole("button", { name: "Toggle Theme" });
}

test.describe("system color preference on initial load", () => {
	test.use({ colorScheme: "dark" });

	test("uses dark semantic colors when the OS prefers dark", async ({
		page,
	}) => {
		await page.goto("/");

		await expect(page.locator("html")).toHaveClass(/dark/);
		await expect(page.locator("html")).toHaveAttribute(
			"data-theme-preference",
			"system",
		);
		await expect
			.poll(() =>
				page
					.locator("html")
					.evaluate((element) =>
						getComputedStyle(element)
							.getPropertyValue("--color-background")
							.trim(),
					),
			)
			.toBe("#0a192f");

		const nativeColorScheme = await page
			.locator("html")
			.evaluate((element) => getComputedStyle(element).colorScheme);
		expect(nativeColorScheme).toBe("dark");
		await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
			"content",
			"light dark",
		);

		const darkUtilityBackground = await page.evaluate(() => {
			const probe = document.createElement("div");
			probe.className = "dark:bg-slate-800/50";
			document.body.append(probe);
			const background = getComputedStyle(probe).backgroundColor;
			probe.remove();
			return background;
		});
		expect(darkUtilityBackground).not.toBe("rgba(0, 0, 0, 0)");
	});
});

test.describe("system color preference controls", () => {
	test.use({ colorScheme: "dark", reducedMotion: "reduce" });

	test("explicit light overrides the dark OS preference", async ({ page }) => {
		await page.goto("/");
		await (await openThemeControls(page)).click();

		await expect(page.locator("html")).toHaveClass(/light/);
		await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
			"content",
			"light",
		);
		await expect
			.poll(() =>
				page.locator("html").evaluate((element) => {
					const background = getComputedStyle(element)
						.getPropertyValue("--color-background")
						.trim();
					const probe = document.createElement("div");
					probe.style.backgroundColor = background;
					document.body.append(probe);
					const normalizedBackground = getComputedStyle(probe).backgroundColor;
					probe.remove();
					return normalizedBackground;
				}),
			)
			.toBe("rgb(255, 255, 255)");
	});

	test("tracks OS scheme changes while system preference is active", async ({
		page,
	}) => {
		await page.emulateMedia({ colorScheme: "light" });
		await page.goto("/");
		await page.emulateMedia({ colorScheme: "dark" });

		await expect
			.poll(() =>
				page
					.locator("html")
					.evaluate((element) =>
						getComputedStyle(element)
							.getPropertyValue("--color-background")
							.trim(),
					),
			)
			.toBe("#0a192f");
		await expect(page.locator("html")).toHaveAttribute(
			"data-theme-preference",
			"system",
		);
	});

	test("keeps .dark for an explicit dark choice", async ({ page }) => {
		await page.emulateMedia({ colorScheme: "light" });
		await page.goto("/");
		await (await openThemeControls(page)).click();

		await expect(page.locator("html")).toHaveClass(/dark/);
		await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
			"content",
			"dark",
		);
		const darkUtilityBackground = await page.evaluate(() => {
			const probe = document.createElement("div");
			probe.className = "dark:bg-slate-800/50";
			document.body.append(probe);
			const background = getComputedStyle(probe).backgroundColor;
			probe.remove();
			return background;
		});
		expect(darkUtilityBackground).not.toBe("rgba(0, 0, 0, 0)");
		await expect
			.poll(() => page.evaluate(() => localStorage.getItem("theme")))
			.toBe("dark");
	});

	test("keeps an explicit choice when it matches the OS", async ({ page }) => {
		await page.goto("/");
		const toggle = await openThemeControls(page);
		await toggle.click();
		await toggle.click();

		await expect(page.locator("html")).toHaveAttribute(
			"data-theme-preference",
			"dark",
		);
		await expect
			.poll(() => page.evaluate(() => localStorage.getItem("theme")))
			.toBe("dark");

		await page.emulateMedia({ colorScheme: "light" });
		await expect(page.locator("html")).toHaveClass(/dark/);
	});

	test("keeps a single sun and moon toggle after an explicit choice", async ({
		page,
	}) => {
		await page.goto("/");
		const toggle = await openThemeControls(page);
		const sun = toggle.locator('[data-icon="lucide:sun"]');
		const moon = toggle.locator('[data-icon="lucide:moon"]');

		await expect(toggle).toHaveCount(1);
		await expect(sun).toBeVisible();
		await toggle.click();
		await expect(moon).toBeVisible();
		await expect(page.locator("html")).toHaveAttribute(
			"data-theme-preference",
			"light",
		);
		await expect(page.locator(".theme-system-button")).toHaveCount(0);

		await page.reload();
		const reloaded = await openThemeControls(page);
		await expect(reloaded.locator('[data-icon="lucide:moon"]')).toBeVisible();
		await reloaded.click();
		await expect(reloaded.locator('[data-icon="lucide:sun"]')).toBeVisible();
		await expect(page.locator("html")).toHaveAttribute(
			"data-theme-preference",
			"dark",
		);
		await expect(page.locator(".theme-system-button")).toHaveCount(0);
	});

	test("syncs theme overrides from another tab", async ({ page, context }) => {
		await page.goto("/");
		const otherPage = await context.newPage();
		await otherPage.goto("/");

		await otherPage.evaluate(() => localStorage.setItem("theme", "light"));

		await expect(page.locator("html")).toHaveClass(/light/);
		await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
			"content",
			"light",
		);
		const toggle = await openThemeControls(page);
		await expect(toggle.locator('[data-icon="lucide:moon"]')).toBeVisible();
	});
});
