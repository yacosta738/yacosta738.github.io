import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { helpers, i18nData, selectors } from "../fixtures";
import { setTheme } from "../fixtures/a11y";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const ZERO_RESULTS_QUERY = "qqqzzz999888777";

async function expectFocusVisibleOutline(locator: Locator) {
	const styles = await locator.evaluate((el) => {
		const computed = window.getComputedStyle(el);
		return {
			focusVisible: el.matches(":focus-visible"),
			outlineStyle: computed.outlineStyle,
			outlineWidth: computed.outlineWidth,
			outlineOffset: computed.outlineOffset,
		};
	});

	expect(styles.focusVisible).toBe(true);
	expect(styles.outlineStyle).toBe("solid");
	expect(styles.outlineWidth).toBe("2px");
	expect(styles.outlineOffset).toBe("2px");
}

async function tabToLocator(page: Page, locator: Locator, maxTabs = 25) {
	for (let i = 0; i < maxTabs; i++) {
		await page.keyboard.press("Tab");
		const isFocused = await locator.evaluate(
			(el) => document.activeElement === el,
		);
		if (isFocused) {
			return true;
		}
	}
	return false;
}

test.describe("Search accessibility (blog)", () => {
	test("pre-mounts persistent status live region and renders h2 on zero results", async ({
		page,
	}) => {
		await page.goto("/search");
		await helpers.waitForSearchUI(page);

		const statusRegion = page.locator(selectors.search.emptyState);
		await expect(statusRegion).toHaveCount(1);
		await expect(statusRegion).toHaveAttribute("role", "status");
		await expect(statusRegion).toHaveAttribute("aria-live", "polite");
		await expect(statusRegion).toHaveAttribute("aria-atomic", "true");
		await expect(statusRegion).toHaveText("");

		// Live region must be mounted outside Pagefind's internal #search DOM container.
		await expect(
			page.locator(
				`${selectors.search.container} ${selectors.search.emptyState}`,
			),
		).toHaveCount(0);

		await helpers.performSearch(page, ZERO_RESULTS_QUERY);

		const emptyHeading = statusRegion.locator("h2");
		await expect(emptyHeading).toBeVisible();
		await expect(emptyHeading).toHaveText(
			new RegExp(
				`${i18nData.en.searchEmptyTitle}|${i18nData.es.searchEmptyTitle}`,
			),
		);
		await expect(statusRegion.locator("h3")).toHaveCount(0);
		await expect(statusRegion).toContainText(ZERO_RESULTS_QUERY);

		// Clearing the query empties the status region without unmounting it.
		await page.locator(selectors.search.clearButton).click();
		await expect(statusRegion).toHaveCount(1);
		await expect(statusRegion).toHaveAttribute("role", "status");
		await expect(statusRegion).toHaveText("");
	});

	for (const theme of ["light", "dark"] as const) {
		test(`shows visible :focus-visible outlines on search controls in ${theme} mode`, async ({
			page,
		}) => {
			await page.goto("/search");
			await helpers.waitForSearchUI(page);
			await setTheme(page, theme);

			const searchInput = page.locator(selectors.search.input);
			await searchInput.focus();
			await expectFocusVisibleOutline(searchInput);

			// Search for a common term so the clear button and results appear.
			await searchInput.fill("a");
			await expect(page.locator(selectors.search.clearButton)).toBeVisible();

			// Tab from search input to the clear button.
			const clearButton = page.locator(selectors.search.clearButton);
			expect(await tabToLocator(page, clearButton, 5)).toBe(true);
			await expectFocusVisibleOutline(clearButton);

			// If results exist in the index, verify keyboard focus ring on result link and load-more button.
			const firstResultLink = page.locator(selectors.search.resultLink).first();
			const hasResults = await firstResultLink
				.waitFor({ state: "visible", timeout: 3000 })
				.then(() => true)
				.catch(() => false);

			if (hasResults) {
				expect(await tabToLocator(page, firstResultLink, 10)).toBe(true);
				await expectFocusVisibleOutline(firstResultLink);

				const loadMoreButton = page.locator(selectors.search.loadMoreButton);
				if (await loadMoreButton.isVisible()) {
					expect(await tabToLocator(page, loadMoreButton, 30)).toBe(true);
					await expectFocusVisibleOutline(loadMoreButton);
				}
			}
		});

		test(`zero-result search state has no axe-core violations in ${theme} mode`, async ({
			page,
		}) => {
			await page.emulateMedia({ reducedMotion: "reduce" });
			await page.goto("/search");
			await helpers.waitForSearchUI(page);
			await setTheme(page, theme);

			await helpers.performSearch(page, ZERO_RESULTS_QUERY);
			await expect(
				page.locator(`${selectors.search.emptyState} h2`),
			).toBeVisible();

			const results = await new AxeBuilder({ page })
				.withTags(WCAG_TAGS)
				.analyze();
			expect(results.violations).toEqual([]);
		});
	}
});
