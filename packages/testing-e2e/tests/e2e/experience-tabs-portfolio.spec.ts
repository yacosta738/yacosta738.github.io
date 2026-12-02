import { expect, test } from "@playwright/test";

type WindowWithScrollIntoViewCount = Window & {
	scrollIntoViewCalls: number;
};

test("experience tabs avoid initial scrolling and retain selection behavior", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const testWindow = window as WindowWithScrollIntoViewCount;
		testWindow.scrollIntoViewCalls = 0;
		const nativeScrollIntoView = Element.prototype.scrollIntoView;
		Element.prototype.scrollIntoView = function (options) {
			if (this.matches("elegant-jobs [role='tab']")) {
				testWindow.scrollIntoViewCalls++;
			}
			return nativeScrollIntoView.call(this, options);
		};
	});
	await page.setViewportSize({ width: 393, height: 852 });
	await page.goto(`/?experience-tabs-test=${Date.now()}`);

	const tabs = page.locator("elegant-jobs [role='tab']");
	await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
	await expect(tabs.first()).toHaveAttribute("aria-controls", "panel-0");
	await expect(page.locator("#panel-0")).toHaveAttribute(
		"aria-labelledby",
		"tab-0",
	);
	await tabs.evaluateAll(async (tabElements) => {
		await Promise.all(
			tabElements.flatMap((tab) =>
				tab
					.getAnimations()
					.map((animation) => animation.finished.catch(() => {})),
			),
		);
	});
	await page.evaluate(() => document.documentElement.classList.remove("dark"));
	expect(
		await page.evaluate(
			() => (window as WindowWithScrollIntoViewCount).scrollIntoViewCalls,
		),
	).toBe(0);

	const inactiveTabStyle = await tabs.nth(1).evaluate((tab) => {
		const style = getComputedStyle(tab);
		return {
			fontWeight: style.fontWeight,
			fontSize: style.fontSize,
			padding: style.padding,
			borderBottomWidth: style.borderBottomWidth,
			borderBottomColor: style.borderBottomColor,
		};
	});
	await tabs.nth(1).scrollIntoViewIfNeeded();
	await tabs.nth(1).click();
	await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "false");
	await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
	await expect(page.locator("#panel-0")).toHaveAttribute("aria-hidden", "true");
	await expect(page.locator("#panel-1")).toHaveAttribute(
		"aria-hidden",
		"false",
	);
	const activeTabStyle = await tabs.nth(1).evaluate((tab) => {
		const style = getComputedStyle(tab);
		return {
			fontWeight: style.fontWeight,
			fontSize: style.fontSize,
			padding: style.padding,
			borderBottomWidth: style.borderBottomWidth,
			borderBottomColor: style.borderBottomColor,
		};
	});
	expect(activeTabStyle.fontWeight).toBe(inactiveTabStyle.fontWeight);
	expect(activeTabStyle.fontSize).toBe(inactiveTabStyle.fontSize);
	expect(activeTabStyle.padding).toBe(inactiveTabStyle.padding);
	expect(activeTabStyle.borderBottomWidth).toBe(
		inactiveTabStyle.borderBottomWidth,
	);
	expect(activeTabStyle.borderBottomColor).not.toBe(
		inactiveTabStyle.borderBottomColor,
	);
	await expect
		.poll(() =>
			page.evaluate(
				() => (window as WindowWithScrollIntoViewCount).scrollIntoViewCalls,
			),
		)
		.toBe(1);
});
