import { Window } from "happy-dom";
import { afterEach, expect, test, vi } from "vitest";
import {
	lineByLineSlide,
	microScaleFade,
	observeAndAnimate,
	perCharacterRise,
	perWordCrossfade,
	softBlurIn,
} from "./text-animations";

let testWindow: Window | undefined;

const FAST_RUNTIME = {
	speedMultiplier: 0,
	yTravelMultiplier: 0.5,
	initialDelayRange: [0, 0] as [number, number],
};

function setupDom() {
	const dom = new Window();
	testWindow = dom;
	vi.stubGlobal("document", dom.document);
	vi.stubGlobal("window", dom);
	Object.defineProperty(dom.HTMLElement.prototype, "animate", {
		configurable: true,
		value: () => ({ finished: Promise.resolve() }),
	});
	return dom;
}

afterEach(() => {
	vi.unstubAllGlobals();
	testWindow?.close();
	testWindow = undefined;
});

test("softBlurIn preserves nested elements, marks visual units aria-hidden, and exposes sr-only text", async () => {
	const dom = setupDom();

	const element = dom.document.createElement("div");
	element.innerHTML = "<strong>A</strong>da";
	dom.document.body.append(element);

	await softBlurIn(element, FAST_RUNTIME);

	const strong = element.querySelector("strong");
	expect(strong).not.toBeNull();

	const srOnlyText = [...element.querySelectorAll(".sr-only")]
		.map((node) => node.textContent)
		.join("");
	expect(srOnlyText).toBe("Ada");

	const units = [...element.querySelectorAll(".text-animation-unit")];
	expect(units).toHaveLength(3);
	expect(
		units.every((unit) => unit.getAttribute("aria-hidden") === "true"),
	).toBe(true);
	expect(units.map((unit) => unit.textContent).join("")).toBe("Ada");
});

test("microScaleFade animates container in place and preserves nested anchor links", async () => {
	const dom = setupDom();

	const element = dom.document.createElement("span");
	element.innerHTML = '<a class="blog-pill" href="/search/">Search</a>';
	dom.document.body.append(element);
	const originalLink = element.querySelector("a");

	await microScaleFade(element, FAST_RUNTIME);

	const linkAfter = element.querySelector("a");
	expect(linkAfter).toBe(originalLink);
	expect(linkAfter?.getAttribute("href")).toBe("/search/");
	expect(linkAfter?.classList.contains("blog-pill")).toBe(true);
	expect(linkAfter?.textContent).toBe("Search");
	expect(element.querySelectorAll(".text-animation-unit")).toHaveLength(0);
	expect(element.querySelectorAll(".sr-only")).toHaveLength(0);
});

test("perWordCrossfade preserves anchor links inside headings with intact href, classes, and accessible text", async () => {
	const dom = setupDom();

	const heading = dom.document.createElement("h3");
	const wrapper = dom.document.createElement("span");
	wrapper.innerHTML =
		'<a href="/posts/resilient-systems/" class="transition-colors hover:text-brand-accent focus-visible:ring-2">Building Resilient Systems</a>';
	heading.append(wrapper);
	dom.document.body.append(heading);
	const originalLink = wrapper.querySelector("a");

	await perWordCrossfade(wrapper, FAST_RUNTIME);

	const linkAfter = heading.querySelector("a");
	expect(linkAfter).toBe(originalLink);
	expect(linkAfter?.getAttribute("href")).toBe("/posts/resilient-systems/");
	expect(linkAfter?.classList.contains("focus-visible:ring-2")).toBe(true);

	const srOnly = linkAfter?.querySelector(".sr-only");
	expect(srOnly?.textContent).toBe("Building Resilient Systems");

	const units = [
		...(linkAfter?.querySelectorAll(".text-animation-unit") ?? []),
	];
	expect(units.length).toBeGreaterThanOrEqual(5);
	expect(
		units.every((unit) => unit.getAttribute("aria-hidden") === "true"),
	).toBe(true);
	expect(units.map((unit) => unit.textContent).join("")).toBe(
		"Building Resilient Systems",
	);
});

test("perCharacterRise exposes unbroken kicker text via sr-only and hides character spans", async () => {
	const dom = setupDom();

	const wrapper = dom.document.createElement("span");
	wrapper.innerHTML =
		'\n\t<span class="blog-hero__kicker">\n\t\tTechnical journal\n\t</span>\n';
	dom.document.body.append(wrapper);

	await perCharacterRise(wrapper, FAST_RUNTIME);

	const kicker = wrapper.querySelector(".blog-hero__kicker");
	expect(kicker).not.toBeNull();

	const srOnlySpans = [...wrapper.querySelectorAll(".sr-only")];
	expect(srOnlySpans).toHaveLength(1);
	expect(srOnlySpans[0]?.textContent).toBe("Technical journal");

	const units = [...wrapper.querySelectorAll(".text-animation-unit")];
	expect(units).toHaveLength("Technical journal".length);
	expect(
		units.every((unit) => unit.getAttribute("aria-hidden") === "true"),
	).toBe(true);
});

test("lineByLineSlide preserves nested spans and exposes unbroken accessible text", async () => {
	const dom = setupDom();

	const wrapper = dom.document.createElement("span");
	wrapper.innerHTML = "<span>First line\nSecond line</span>";
	dom.document.body.append(wrapper);

	await lineByLineSlide(wrapper, FAST_RUNTIME);

	const innerSpan = wrapper.querySelector("span");
	expect(innerSpan).not.toBeNull();

	const srOnly = innerSpan?.querySelector(".sr-only");
	expect(srOnly?.textContent).toBe("First line\nSecond line");

	const units = [...wrapper.querySelectorAll(".text-animation-unit")];
	expect(units).toHaveLength(2);
	expect(units.map((unit) => unit.textContent)).toEqual([
		"First line",
		"Second line",
	]);
	expect(
		units.every((unit) => unit.getAttribute("aria-hidden") === "true"),
	).toBe(true);
});

test("observeAndAnimate leaves DOM untouched and marks initialized under prefers-reduced-motion", () => {
	const dom = setupDom();
	vi.spyOn(dom, "matchMedia").mockReturnValue({
		matches: true,
		media: "(prefers-reduced-motion: reduce)",
		onchange: null,
		addListener: vi.fn(),
		removeListener: vi.fn(),
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		dispatchEvent: vi.fn(),
	} as unknown as MediaQueryList);

	const wrapper = dom.document.createElement("span");
	wrapper.dataset.textAnimation = "per-word-crossfade";
	wrapper.innerHTML = '<a href="/search/">Search</a>';
	dom.document.body.append(wrapper);
	const originalLink = wrapper.querySelector("a");
	const animationSpy = vi.fn().mockResolvedValue(undefined);

	const cleanup = observeAndAnimate("[data-text-animation]", animationSpy);
	cleanup();

	expect(animationSpy).not.toHaveBeenCalled();
	expect(wrapper.classList.contains("text-animation--initialized")).toBe(true);
	expect(wrapper.querySelector("a")).toBe(originalLink);
	expect(wrapper.querySelectorAll(".text-animation-unit")).toHaveLength(0);
	expect(wrapper.querySelectorAll(".sr-only")).toHaveLength(0);
});

test("perWordCrossfade preserves spaces inside and around nested inline emphasis without merging words", async () => {
	const dom = setupDom();

	const cases = [
		{
			html: "<a>Hello <em>world</em> today</a>",
			expected: "Hello world today",
		},
		{
			html: "<a>Hello<em> world</em>!</a>",
			expected: "Hello world!",
		},
		{
			html: "<a><em>Hello </em>world</a>",
			expected: "Hello world",
		},
		{
			html: "<a>\n\tBuild <strong>resilient</strong> systems\n</a>",
			expected: "Build resilient systems",
		},
	];

	for (const { html, expected } of cases) {
		const wrapper = dom.document.createElement("span");
		wrapper.innerHTML = html;
		dom.document.body.append(wrapper);

		await perWordCrossfade(wrapper, FAST_RUNTIME);

		const srOnlyText = [...wrapper.querySelectorAll(".sr-only")]
			.map((node) => node.textContent)
			.join("");
		expect(srOnlyText).toBe(expected);

		const visualText = [...wrapper.querySelectorAll(".text-animation-unit")]
			.map((node) => node.textContent)
			.join("");
		expect(visualText).toBe(expected);

		const spaceUnits = [
			...wrapper.querySelectorAll<HTMLElement>(".text-animation-unit"),
		].filter((unit) => unit.textContent === " ");
		expect(spaceUnits.length).toBeGreaterThan(0);
		expect(
			spaceUnits.every(
				(unit) =>
					unit.style.display === "inline" && unit.style.whiteSpace === "normal",
			),
		).toBe(true);

		wrapper.remove();
	}
});
