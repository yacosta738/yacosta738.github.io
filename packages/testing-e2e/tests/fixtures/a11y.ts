import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/**
 * Shared axe-core audit helper for a11y tests.
 *
 * Contrast is included in this audit so regressions in either color theme fail
 * the same route-level checks as other WCAG A/AA violations.
 */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

export async function auditRoute(
	page: Page,
	route: string,
	theme?: "dark" | "light",
) {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(route);
	await page.locator("main").waitFor({ state: "visible" });
	if (theme) {
		await page.addStyleTag({
			content:
				"*, *::before, *::after { animation-duration: 0s !important; transition-duration: 0s !important; }",
		});
		await setTheme(page, theme);
		await page.evaluate(
			() =>
				new Promise<void>((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
				),
		);
	}

	const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();

	expect(results.violations).toEqual([]);
}

export async function setTheme(page: Page, theme: "dark" | "light") {
	await page.evaluate((nextTheme) => {
		document.documentElement.classList.toggle("dark", nextTheme === "dark");
		localStorage.setItem("theme", nextTheme);
		document.dispatchEvent(
			new CustomEvent("themeChanged", { detail: { theme: nextTheme } }),
		);
	}, theme);
}

/**
 * Verifies WCAG 2.2 SC 1.4.11 (Non-text Contrast >= 3:1) for an interactive
 * control's border against both its own background and the nearest opaque
 * ancestor background, while confirming the border resolves from
 * `--color-border-control`.
 */
export async function expectControlBorderContrast(
	page: Page,
	selector: string,
	minRatio = 3,
) {
	const result = await page.evaluate((sel) => {
		const el = document.querySelector<HTMLElement>(sel);
		if (!el) return { found: false as const };

		// Resolve `--color-border-control` via a temporary probe to get RGB
		const probe = document.createElement("div");
		probe.style.color = "var(--color-border-control)";
		el.parentElement?.appendChild(probe);
		const expectedRgb = getComputedStyle(probe).color;
		probe.remove();

		const parseRgb = (
			value: string,
		): [number, number, number, number] | null => {
			const match = value.match(
				/rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/,
			);
			if (!match) return null;
			return [
				Number(match[1]),
				Number(match[2]),
				Number(match[3]),
				match[4] !== undefined ? Number(match[4]) : 1,
			];
		};

		const relativeLuminance = (r: number, g: number, b: number) => {
			const toLinear = (channel: number) => {
				const c = channel / 255;
				return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
			};
			return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
		};

		const contrastRatio = (
			c1: [number, number, number, number],
			c2: [number, number, number, number],
		) => {
			const l1 = relativeLuminance(c1[0], c1[1], c1[2]);
			const l2 = relativeLuminance(c2[0], c2[1], c2[2]);
			return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
		};

		const findOpaqueBg = (node: HTMLElement | null) => {
			let current = node;
			while (current) {
				const parsed = parseRgb(getComputedStyle(current).backgroundColor);
				if (parsed && parsed[3] > 0.99) return parsed;
				current = current.parentElement;
			}
			return [255, 255, 255, 1] as [number, number, number, number];
		};

		const computed = getComputedStyle(el);
		const borderColor = computed.borderTopColor;
		const borderRgb = parseRgb(borderColor);
		const innerBgRgb = findOpaqueBg(el);
		const outerBgRgb = findOpaqueBg(el.parentElement);

		return {
			found: true as const,
			borderColor,
			expectedRgb,
			innerContrast: borderRgb ? contrastRatio(borderRgb, innerBgRgb) : 0,
			outerContrast: borderRgb ? contrastRatio(borderRgb, outerBgRgb) : 0,
		};
	}, selector);

	expect(result.found, `Element ${selector} should exist`).toBe(true);
	if (!result.found) return;
	expect(
		result.borderColor,
		`${selector} border should resolve from --color-border-control`,
	).toBe(result.expectedRgb);
	expect(
		result.innerContrast,
		`${selector} border contrast vs input background`,
	).toBeGreaterThanOrEqual(minRatio);
	expect(
		result.outerContrast,
		`${selector} border contrast vs surrounding background`,
	).toBeGreaterThanOrEqual(minRatio);
}
