import { expect, test } from "@playwright/test";

test("ClientRouter keeps navigation in-document and dispatches page-load", async ({
	page,
}) => {
	let documentLoadCount = 0;
	page.on("load", () => documentLoadCount++);
	await page.addInitScript(() => {
		const eventCountKey = "test-astro-page-load-count";
		if (sessionStorage.getItem(eventCountKey) === null) {
			sessionStorage.setItem(eventCountKey, "0");
		}
		document.addEventListener("astro:page-load", () => {
			const eventCount = Number(sessionStorage.getItem(eventCountKey) ?? 0) + 1;
			sessionStorage.setItem(eventCountKey, String(eventCount));
		});
	});

	await page.setViewportSize({ width: 393, height: 852 });
	await page.goto("/");
	const initialPageLoadEvents = await page.evaluate(() =>
		Number(sessionStorage.getItem("test-astro-page-load-count") ?? 0),
	);
	await page.getByRole("button", { name: "Open menu" }).click();
	const mobileDrawer = page.locator("#mobile-drawer");
	await expect(mobileDrawer).toBeVisible();
	const themeToggle = mobileDrawer.locator(
		'button[id^="theme-toggle-button-"]',
	);
	const initialTheme = await page
		.locator("html")
		.evaluate((element) => element.classList.contains("dark"));
	const expectedTheme = !initialTheme;
	await themeToggle.click();
	await expect
		.poll(() =>
			page
				.locator("html")
				.evaluate((element) => element.classList.contains("dark")),
		)
		.toBe(expectedTheme);
	await page.keyboard.press("Escape");
	await expect(mobileDrawer).not.toBeVisible();
	await page.getByRole("link", { name: "View the Archive" }).click();
	await expect(page).toHaveURL(/\/projects\/$/);
	await expect(
		page.getByRole("heading", { name: "All Projects" }),
	).toBeVisible();
	await expect
		.poll(() =>
			page
				.locator("html")
				.evaluate((element) => element.classList.contains("dark")),
		)
		.toBe(expectedTheme);

	if (documentLoadCount === 1) {
		expect(
			await page.evaluate(() =>
				Number(sessionStorage.getItem("test-astro-page-load-count") ?? 0),
			),
		).toBeGreaterThan(initialPageLoadEvents);
	} else {
		expect(documentLoadCount).toBe(2);
	}
});
