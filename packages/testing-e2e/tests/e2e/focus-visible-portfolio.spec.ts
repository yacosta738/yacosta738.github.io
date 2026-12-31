import { expect, type Locator, type Page, test } from "@playwright/test";

async function tabUntilFocused(
	page: Page,
	target: Locator,
	maxTabs = 40,
): Promise<void> {
	for (let i = 0; i < maxTabs; i++) {
		await page.keyboard.press("Tab");
		const isFocused = await target.evaluate(
			(el) => document.activeElement === el,
		);
		if (isFocused) {
			return;
		}
	}
	throw new Error(`Element was not reached via Tab within ${maxTabs} presses`);
}

async function getOutlineStyles(locator: Locator) {
	return locator.evaluate((el) => {
		const style = getComputedStyle(el);
		return {
			matchesFocusVisible: el.matches(":focus-visible"),
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth,
			outlineOffset: style.outlineOffset,
			outlineColor: style.outlineColor,
		};
	});
}

test.describe("standardized :focus-visible indicators", () => {
	test("desktop Header LocaleSelect renders visible outline on keyboard focus in light and dark modes", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto("/");

		const headerSelect = page
			.locator("header select[data-test='lang-toggle']")
			.first();
		await expect(headerSelect).toBeVisible();

		for (const theme of ["light", "dark"] as const) {
			await page.evaluate((mode) => {
				document.documentElement.classList.toggle("dark", mode === "dark");
				document.documentElement.classList.toggle("light", mode === "light");
			}, theme);

			await page.locator("header a").first().focus();
			await tabUntilFocused(page, headerSelect, 20);

			const styles = await getOutlineStyles(headerSelect);
			expect(styles.matchesFocusVisible).toBe(true);
			expect(styles.outlineStyle).toBe("solid");
			expect(styles.outlineWidth).toBe("2px");
			expect(styles.outlineOffset).toBe("2px");
		}
	});

	test("MobileDrawer LocaleSelect renders visible outline on keyboard focus in light and dark modes", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 393, height: 852 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.goto("/");

		const openButton = page.getByRole("button", { name: "Open menu" });
		const drawer = page.locator("#mobile-drawer");
		const drawerSelect = drawer.locator("select[data-test='lang-toggle']");

		for (const theme of ["light", "dark"] as const) {
			await page.evaluate((mode) => {
				document.documentElement.classList.toggle("dark", mode === "dark");
				document.documentElement.classList.toggle("light", mode === "light");
			}, theme);

			await openButton.click();
			await expect(drawer).toBeVisible();
			await expect(drawerSelect).toBeVisible();

			await tabUntilFocused(page, drawerSelect, 25);

			const styles = await getOutlineStyles(drawerSelect);
			expect(styles.matchesFocusVisible).toBe(true);
			expect(styles.outlineStyle).toBe("solid");
			expect(styles.outlineWidth).toBe("2px");
			expect(styles.outlineOffset).toBe("2px");

			await page.keyboard.press("Escape");
			await expect(drawer).not.toBeVisible();
		}
	});

	test("Experience tabs show distinct :focus-visible outline on keyboard focus and stay clean on mouse click", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto("/");

		const tab0 = page.locator("elegant-jobs #tab-0");
		const tab1 = page.locator("elegant-jobs #tab-1");
		await expect(tab0).toHaveAttribute("aria-selected", "true");
		await tab0.scrollIntoViewIfNeeded();

		for (const theme of ["light", "dark"] as const) {
			await page.evaluate((mode) => {
				document.documentElement.classList.toggle("dark", mode === "dark");
				document.documentElement.classList.toggle("light", mode === "light");
			}, theme);

			// Activate keyboard modality, then focus active tab #tab-0 and verify Arrow navigation
			await page.keyboard.press("Tab");
			await tab0.focus();
			await page.keyboard.press("ArrowDown");
			await expect(tab1).toBeFocused();

			const inactiveTabFocusStyles = await getOutlineStyles(tab1);
			expect(inactiveTabFocusStyles.matchesFocusVisible).toBe(true);
			expect(inactiveTabFocusStyles.outlineStyle).toBe("solid");
			expect(inactiveTabFocusStyles.outlineWidth).toBe("2px");
			expect(inactiveTabFocusStyles.outlineOffset).toBe("-2px");

			await page.keyboard.press("ArrowUp");
			await expect(tab0).toBeFocused();

			const activeTabFocusStyles = await getOutlineStyles(tab0);
			expect(activeTabFocusStyles.matchesFocusVisible).toBe(true);
			expect(activeTabFocusStyles.outlineStyle).toBe("solid");
			expect(activeTabFocusStyles.outlineWidth).toBe("2px");
			expect(activeTabFocusStyles.outlineOffset).toBe("-2px");
		}

		// Mouse click should not leave a :focus-visible outline
		await tab1.click();
		await expect(tab1).toHaveAttribute("aria-selected", "true");
		const clickStyles = await getOutlineStyles(tab1);
		expect(clickStyles.matchesFocusVisible).toBe(false);
		expect(clickStyles.outlineStyle).toBe("none");
	});
});
