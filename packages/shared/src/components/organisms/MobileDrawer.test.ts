import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { Window } from "happy-dom";
import { expect, test, vi } from "vitest";
import MobileDrawer from "./MobileDrawer.astro";

vi.mock("@/i18n/components/LocaleSelect.astro", async () => ({
	default: (await import("../../../tests/mocks/LocaleSelect.astro")).default,
}));

test("Spanish portfolio drawer localizes Blog navigation and close button", async () => {
	const container = await AstroContainer.create({
		astroConfig: {
			i18n: { locales: ["en", "es"], defaultLocale: "en" },
		},
	});
	const request = new Request("https://portfolio.example.com/es/");
	const html = await container.renderToString(MobileDrawer, {
		request,
		params: { lang: "es" },
	});
	const window = new Window();
	const document = new window.DOMParser().parseFromString(html, "text/html");
	const closeButton = document.querySelector("button[data-drawer-close]");
	const link = [...document.querySelectorAll("a[data-drawer-close]")].find(
		(anchor) => anchor.textContent?.trim() === "Blog",
	);

	expect(closeButton).not.toBeNull();
	expect(closeButton?.getAttribute("aria-label")).toBe("Cerrar menú");
	expect(link).toBeDefined();
	expect(new URL(link?.getAttribute("href") ?? "", request.url).pathname).toBe(
		"/",
	);
});
