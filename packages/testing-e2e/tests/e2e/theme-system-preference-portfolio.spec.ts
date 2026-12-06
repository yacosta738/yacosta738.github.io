import { expect, test } from "@playwright/test";

test.describe("system color preference without JavaScript", () => {
	test.use({ colorScheme: "dark", javaScriptEnabled: false });

	test("uses dark semantic colors when the OS prefers dark", async ({
		page,
	}) => {
		await page.goto("/");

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
		expect(nativeColorScheme).toBe("light dark");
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
	test.use({ colorScheme: "dark" });

	test("explicit light overrides the dark OS preference", async ({ page }) => {
		await page.goto("/");
		await page.getByRole("button", { name: "Toggle Theme" }).click();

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
		await page.getByRole("button", { name: "Toggle Theme" }).click();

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
		const toggle = page.getByRole("button", { name: "Toggle Theme" });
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

	test("provides a visible control to restore the system preference", async ({
		page,
	}) => {
		await page.goto("/");
		await page.getByRole("button", { name: "Toggle Theme" }).click();

		const systemPreferenceButton = page.getByRole("button", {
			name: "Use system theme",
		});
		await expect(systemPreferenceButton).toBeVisible();
		await systemPreferenceButton.click();

		await expect
			.poll(() => page.evaluate(() => localStorage.getItem("theme")))
			.toBeNull();
		await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
			"content",
			"light dark",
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
		await expect(
			page.getByRole("button", { name: "Use system theme" }),
		).toBeVisible();
	});
});
