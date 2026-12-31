import { expect, type Page, test } from "@playwright/test";

const scrollTo = (page: Page, top: number) =>
	page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), top);

const assertReverseTabNotObscured = async (page: Page, steps = 8) => {
	// Focus a link well down the page inside <main> so Shift+Tab walks upward through content.
	const startIndex = await page.evaluate(() => {
		const links = [
			...document.querySelectorAll<HTMLAnchorElement>("main a[href]"),
		].filter((el) => {
			const rect = el.getBoundingClientRect();
			const style = getComputedStyle(el);
			return (
				rect.width > 0 &&
				rect.height > 0 &&
				style.visibility !== "hidden" &&
				style.display !== "none"
			);
		});
		const target =
			links[
				Math.min(links.length - 1, Math.max(0, Math.floor(links.length / 2)))
			];
		if (!target) return -1;
		target.scrollIntoView({ block: "center", behavior: "instant" });
		target.focus();
		return links.indexOf(target);
	});

	expect(startIndex).toBeGreaterThanOrEqual(0);

	// Ensure the fixed header is visible before reverse tabbing so any overlap is detected.
	await page.evaluate(() => {
		const currentY = window.scrollY;
		if (currentY > 200) {
			window.scrollTo({ top: currentY - 60, behavior: "instant" });
		}
	});

	for (let i = 0; i < steps; i++) {
		await page.keyboard.press("Shift+Tab");
		const state = await page.evaluate(() => {
			const active = document.activeElement as HTMLElement | null;
			const header = document.querySelector<HTMLElement>(
				"[data-header-scroll]",
			);
			const menuBox = document.getElementById("drawer-menu-button-box");
			if (!active || !header) return null;
			const inHeader = header.contains(active);
			const inMenuBox = Boolean(menuBox?.contains(active));
			const headerRect = header.getBoundingClientRect();
			const activeRect = active.getBoundingClientRect();
			return {
				tag: active.tagName,
				inHeader,
				inMenuBox,
				headerHidden: header.classList.contains("hide"),
				headerBottom: headerRect.bottom,
				activeTop: activeRect.top,
				activeBottom: activeRect.bottom,
			};
		});

		expect(state).not.toBeNull();
		if (!state) break;

		if (state.inHeader || state.inMenuBox) {
			expect(state.headerHidden).toBe(false);
			expect(state.activeTop).toBeGreaterThanOrEqual(-1);
			break;
		}

		// When the header is visible on screen, the focused element must sit below its bottom edge.
		if (!state.headerHidden && state.headerBottom > 0) {
			expect(state.activeTop).toBeGreaterThanOrEqual(state.headerBottom - 1);
		}
	}
};

test.describe("Fixed header scroll padding and focus reveal (WCAG 2.4.11)", () => {
	test("desktop: sets scroll-padding-top >= 81px, reveals header on focusin, and keeps Shift+Tab targets below header", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto("/");

		const scrollPaddingTop = await page.evaluate(() =>
			Number.parseFloat(
				getComputedStyle(document.documentElement).scrollPaddingTop,
			),
		);
		expect(scrollPaddingTop).toBeGreaterThanOrEqual(81);

		const header = page.locator("[data-header-scroll]");
		const headerLink = header.locator("a[href]").first();
		const mainLink = page.locator("main a[href]").last();

		await scrollTo(page, 600);
		await expect(header).toHaveClass(/\bhide\b/);

		// Focusing a link inside the hidden header immediately removes .hide
		await headerLink.focus();
		await expect(header).not.toHaveClass(/\bhide\b/);
		await expect
			.poll(async () => (await header.boundingBox())?.y ?? -100)
			.toBeGreaterThanOrEqual(-1);

		// Scrolling down while focus remains inside header keeps header visible
		await scrollTo(page, 900);
		await page.evaluate(
			() =>
				new Promise((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(resolve)),
				),
		);
		await expect(header).not.toHaveClass(/\bhide\b/);

		// Moving focus out and scrolling down resumes auto-hide
		await mainLink.evaluate((el) =>
			(el as HTMLElement).focus({ preventScroll: true }),
		);
		await scrollTo(page, 1200);
		await expect(header).toHaveClass(/\bhide\b/);

		// Reverse Shift+Tab keeps focused links below the fixed header
		await assertReverseTabNotObscured(page);
	});

	test("mobile: sets scroll-padding-top >= 64px, reveals header & menu button on focusin, and keeps Shift+Tab targets below header", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto("/");

		const scrollPaddingTop = await page.evaluate(() =>
			Number.parseFloat(
				getComputedStyle(document.documentElement).scrollPaddingTop,
			),
		);
		expect(scrollPaddingTop).toBeGreaterThanOrEqual(64);

		const header = page.locator("[data-header-scroll]");
		const menuBox = page.locator("#drawer-menu-button-box");
		const menuButton = page.locator("#drawer-menu-button");
		const mainLink = page.locator("main a[href]").last();

		await scrollTo(page, 600);
		await expect(header).toHaveClass(/\bhide\b/);
		await expect(menuBox).toHaveClass(/\bis-hidden\b/);

		// Focusing the mobile menu button immediately removes .hide and .is-hidden
		await menuButton.focus();
		await expect(header).not.toHaveClass(/\bhide\b/);
		await expect(menuBox).not.toHaveClass(/\bis-hidden\b/);
		await expect
			.poll(async () => (await menuButton.boundingBox())?.y ?? -100)
			.toBeGreaterThanOrEqual(0);

		// Scrolling down while focus stays on menu button keeps header & button visible
		await scrollTo(page, 900);
		await page.evaluate(
			() =>
				new Promise((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(resolve)),
				),
		);
		await expect(header).not.toHaveClass(/\bhide\b/);
		await expect(menuBox).not.toHaveClass(/\bis-hidden\b/);

		// Moving focus out and scrolling down resumes auto-hide
		await mainLink.evaluate((el) =>
			(el as HTMLElement).focus({ preventScroll: true }),
		);
		await scrollTo(page, 1200);
		await expect(header).toHaveClass(/\bhide\b/);
		await expect(menuBox).toHaveClass(/\bis-hidden\b/);

		// Reverse Shift+Tab keeps focused links below the fixed header
		await assertReverseTabNotObscured(page);
	});
});
