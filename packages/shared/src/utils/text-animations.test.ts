import { Window } from "happy-dom";
import { afterEach, expect, test, vi } from "vitest";
import { softBlurIn } from "./text-animations";

let testWindow: Window | undefined;

afterEach(() => {
	vi.unstubAllGlobals();
	testWindow?.close();
	testWindow = undefined;
});

test("softBlurIn replaces nested content with per-character spans and preserves text", async () => {
	const dom = new Window();
	testWindow = dom;
	vi.stubGlobal("document", dom.document);
	Object.defineProperty(dom.HTMLElement.prototype, "animate", {
		configurable: true,
		value: () => ({ finished: Promise.resolve() }),
	});

	const element = dom.document.createElement("div");
	element.innerHTML = "<strong>A</strong>da";
	dom.document.body.append(element);
	await softBlurIn(element, {
		speedMultiplier: 0,
		yTravelMultiplier: 0.5,
		initialDelayRange: [0, 0],
	});

	expect(element.textContent).toBe("Ada");
	expect(element.querySelector("strong")).toBeNull();
	expect(element.children).toHaveLength(3);
	expect(
		[...element.children].every((child) =>
			child.classList.contains("text-animation-unit"),
		),
	).toBe(true);
});
