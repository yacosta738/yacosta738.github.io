import { Window } from "happy-dom";
import { afterEach, expect, test, vi } from "vitest";

const portfolio = "https://yunielacosta.com";
const blog = "https://blog.yunielacosta.com";
let browser: Window | undefined;

afterEach(async () => {
	vi.resetModules();
	vi.unstubAllGlobals();
	await browser?.close();
	browser = undefined;
});

function createPage(url: string, origin: string, lang: string) {
	const window = new Window({
		url,
		settings: {
			disableJavaScriptFileLoading: true,
			disableIframePageLoading: true,
		},
	});
	browser = window;
	const { document } = window;
	document.documentElement.dataset.margindropOrigin = origin;
	document.documentElement.lang = lang;
	const mount = document.createElement("div");
	mount.id = "site-feedback";
	document.body.append(mount);
	vi.stubGlobal("document", document);
	vi.stubGlobal("window", window);
	return { window, document, mount };
}

test("does not request the production loader on an unauthorized preview", async () => {
	const { mount } = createPage("http://localhost:4321", portfolio, "en-US");
	await import("./margindrop-widget.js");

	expect(mount.querySelector("script")).toBeNull();
	expect(mount.dataset.margindropInitialized).toBeUndefined();
});

test("never loads feedback on the portfolio, even with an old mount in the page", async () => {
	const { mount } = createPage(portfolio, portfolio, "en-US");
	await import("./margindrop-widget.js");

	expect(mount.querySelector("script")).toBeNull();
});

test("mounts one Spanish blog widget and preserves its container", async () => {
	const { window, document, mount } = createPage(blog, blog, "es-ES");
	await import("./margindrop-widget.js");

	const loader = mount.querySelector("script");
	expect(loader?.src).toBe(
		"https://margindrop.profiletailors.com/feedback-loader.js",
	);
	expect(loader?.dataset).toMatchObject({
		projectId: "2",
		locale: "es",
	});
	expect(loader?.hasAttribute("data-astro-exec")).toBe(true);
	expect(loader?.async).toBe(true);

	const widget = document.createElement("div");
	const frame = document.createElement("iframe");
	frame.id = "margindrop-widget-2";
	widget.append(frame);
	document.body.append(widget);
	loader?.dispatchEvent(new window.Event("load"));
	expect(widget.parentElement).toBe(mount);

	vi.resetModules();
	await import("./margindrop-widget.js");
	expect(mount.querySelectorAll("script")).toHaveLength(1);
});
