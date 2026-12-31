import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { Window } from "happy-dom";
import { expect, test, vi } from "vitest";
import Header from "./Header.astro";

vi.mock("@/i18n/components/LocaleSelect.astro", async () => ({
	default: (await import("../../../tests/mocks/LocaleSelect.astro")).default,
}));

const renderHeader = async (url: string, lang: "en" | "es") => {
	const container = await AstroContainer.create({
		astroConfig: {
			i18n: { locales: ["en", "es"], defaultLocale: "en" },
		},
	});
	const html = await container.renderToString(Header, {
		request: new Request(url),
		params: { lang },
	});
	const window = new Window();
	return new window.DOMParser().parseFromString(html, "text/html");
};

test("Header does not nest nav elements and gives desktop and mobile nav distinct labels in English", async () => {
	const document = await renderHeader("https://portfolio.example.com/", "en");

	expect(document.querySelector("nav nav")).toBeNull();
	expect(
		document.querySelector("header > div.safari-header-nav"),
	).not.toBeNull();

	const headerNavs = document.querySelectorAll("header nav");
	expect(headerNavs).toHaveLength(1);
	expect(headerNavs[0]?.getAttribute("aria-label")).toBe("Main navigation");

	const drawerNav = document.querySelector("#mobile-drawer nav");
	expect(drawerNav?.getAttribute("aria-label")).toBe("Mobile navigation");
});

test("Header gives desktop and mobile nav distinct localized labels in Spanish", async () => {
	const document = await renderHeader(
		"https://portfolio.example.com/es/",
		"es",
	);

	expect(document.querySelector("nav nav")).toBeNull();

	const headerNavs = document.querySelectorAll("header nav");
	expect(headerNavs).toHaveLength(1);
	expect(headerNavs[0]?.getAttribute("aria-label")).toBe(
		"Navegación principal",
	);

	const drawerNav = document.querySelector("#mobile-drawer nav");
	expect(drawerNav?.getAttribute("aria-label")).toBe("Navegación móvil");
});
