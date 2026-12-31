import { Window } from "happy-dom";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanupHeaderScroll, initializeHeaderScroll } from "./header-scroll";

let testWindow: Window | undefined;

const createFixture = () => {
	const dom = new Window();
	testWindow = dom;
	const { document } = dom;
	document.body.innerHTML = `
		<header
			id="main-header"
			class="animate-fade-in-down"
			data-header-scroll=""
			data-scroll-threshold="50"
			data-hide-threshold="100"
			data-drawer-menu-button-box-id="drawer-menu-button-box"
		>
			<nav>
				<a id="header-link" href="/about">About</a>
			</nav>
		</header>
		<div id="drawer-menu-button-box" class="menu-btn-box">
			<button id="drawer-menu-button" type="button">Menu</button>
		</div>
		<main>
			<a id="main-link" href="/projects">Projects</a>
		</main>
	`;

	let currentScrollY = 0;
	Object.defineProperty(dom, "scrollY", {
		configurable: true,
		get: () => currentScrollY,
	});

	const rafQueue = new Map<number, FrameRequestCallback>();
	let nextRafId = 1;
	const requestAnimationFrameMock = (cb: FrameRequestCallback): number => {
		const id = nextRafId++;
		rafQueue.set(id, cb);
		return id;
	};
	const cancelAnimationFrameMock = (id: number): void => {
		rafQueue.delete(id);
	};
	const flushRaf = () => {
		while (rafQueue.size > 0) {
			const entries = [...rafQueue.entries()];
			rafQueue.clear();
			for (const [, cb] of entries) {
				cb(0);
			}
		}
	};

	vi.stubGlobal("document", document);
	vi.stubGlobal("window", dom);
	vi.stubGlobal("requestAnimationFrame", requestAnimationFrameMock);
	vi.stubGlobal("cancelAnimationFrame", cancelAnimationFrameMock);

	const header = document.getElementById("main-header");
	const headerLink = document.getElementById("header-link");
	const menuButtonBox = document.getElementById("drawer-menu-button-box");
	const menuButton = document.getElementById("drawer-menu-button");
	const mainLink = document.getElementById("main-link");
	if (!header || !headerLink || !menuButtonBox || !menuButton || !mainLink) {
		throw new Error("Header fixture elements were not created");
	}

	const scrollTo = (y: number) => {
		currentScrollY = y;
		dom.dispatchEvent(new dom.Event("scroll"));
		flushRaf();
	};

	return {
		dom,
		document,
		header,
		headerLink,
		menuButtonBox,
		menuButton,
		mainLink,
		scrollTo,
		flushRaf,
	};
};

afterEach(() => {
	if (testWindow) {
		cleanupHeaderScroll();
	}
	vi.unstubAllGlobals();
	testWindow?.close();
	testWindow = undefined;
});

describe("header-scroll focus and auto-hide behavior", () => {
	test("reveals hidden header immediately on focusin inside header and keeps it visible while focused", () => {
		const { dom, header, headerLink, menuButtonBox, mainLink, scrollTo } =
			createFixture();
		initializeHeaderScroll();

		// Scroll down past hideThreshold -> header and mobile button hide
		scrollTo(300);
		expect(header.classList.contains("hide")).toBe(true);
		expect(header.classList.contains("scrolled")).toBe(true);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(true);

		// Focusing a link inside <header> immediately reveals both without waiting for RAF
		headerLink.focus();
		headerLink.dispatchEvent(new dom.FocusEvent("focusin", { bubbles: true }));
		expect(header.classList.contains("hide")).toBe(false);
		expect(header.classList.contains("scrolled")).toBe(true);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(false);

		// Scrolling further down while focus stays inside <header> does not re-hide
		scrollTo(500);
		expect(header.classList.contains("hide")).toBe(false);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(false);

		// Moving focus outside and scrolling down resumes normal auto-hide
		mainLink.focus();
		scrollTo(700);
		expect(header.classList.contains("hide")).toBe(true);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(true);
	});

	test("reveals hidden header and menu button immediately on focusin inside #drawer-menu-button-box", () => {
		const { dom, header, menuButtonBox, menuButton, mainLink, scrollTo } =
			createFixture();
		initializeHeaderScroll();

		scrollTo(300);
		expect(header.classList.contains("hide")).toBe(true);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(true);

		// Focusing the mobile menu button immediately reveals header and button
		menuButton.focus();
		menuButton.dispatchEvent(new dom.FocusEvent("focusin", { bubbles: true }));
		expect(header.classList.contains("hide")).toBe(false);
		expect(header.classList.contains("scrolled")).toBe(true);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(false);

		// Scrolling down while focus stays on menu button does not re-hide
		scrollTo(450);
		expect(header.classList.contains("hide")).toBe(false);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(false);

		// Leaving focus and scrolling down re-hides
		mainLink.focus();
		scrollTo(650);
		expect(header.classList.contains("hide")).toBe(true);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(true);
	});

	test("keeps top state without scrolled class when focusing header at top of page", () => {
		const { dom, header, headerLink, menuButtonBox } = createFixture();
		initializeHeaderScroll();

		headerLink.focus();
		headerLink.dispatchEvent(new dom.FocusEvent("focusin", { bubbles: true }));
		expect(header.classList.contains("hide")).toBe(false);
		expect(header.classList.contains("scrolled")).toBe(false);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(false);
	});

	test("cleans up scroll and focusin listeners on cleanupHeaderScroll", () => {
		const { dom, header, headerLink, menuButtonBox, menuButton, scrollTo } =
			createFixture();
		initializeHeaderScroll();

		scrollTo(300);
		expect(header.classList.contains("hide")).toBe(true);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(true);

		cleanupHeaderScroll();

		// After cleanup, focusin and scroll events should no longer mutate header classes
		headerLink.focus();
		headerLink.dispatchEvent(new dom.FocusEvent("focusin", { bubbles: true }));
		menuButton.focus();
		menuButton.dispatchEvent(new dom.FocusEvent("focusin", { bubbles: true }));
		expect(header.classList.contains("hide")).toBe(true);
		expect(menuButtonBox.classList.contains("is-hidden")).toBe(true);

		scrollTo(0);
		expect(header.classList.contains("hide")).toBe(true);
	});
});
