import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { Window } from "happy-dom";
import { expect, test, vi } from "vitest";
import Menu from "./Menu.astro";

vi.mock("@/i18n/components/LocaleSelect.astro", async () => ({
	default: (await import("../../../tests/mocks/LocaleSelect.astro")).default,
}));

const renderMenu = async () => {
	const container = await AstroContainer.create({
		astroConfig: {
			i18n: { locales: ["en", "es"], defaultLocale: "en" },
		},
	});
	const request = new Request("https://portfolio.example.com/es/");
	const html = await container.renderToString(Menu, {
		request,
		params: { lang: "es" },
	});
	const window = new Window();
	const document = new window.DOMParser().parseFromString(html, "text/html");

	return { document, request };
};

test("Spanish portfolio Blog navigation points to the blog root", async () => {
	const { document, request } = await renderMenu();
	const link = document.querySelector("#nav-blog");

	expect(link).not.toBeNull();
	expect(new URL(link?.getAttribute("href") ?? "", request.url).pathname).toBe(
		"/",
	);
});

test("Spanish portfolio RSS link points to the root blog feed", async () => {
	const { document, request } = await renderMenu();
	const link = document.querySelector('a[aria-label="Fuente RSS"]');

	expect(link).not.toBeNull();
	expect(new URL(link?.getAttribute("href") ?? "", request.url).pathname).toBe(
		"/rss.xml",
	);
});
