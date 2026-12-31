import BlogFooter from "@blog/components/organisms/BlogFooter.astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { Window } from "happy-dom";
import { expect, test, vi } from "vitest";

vi.mock("@/core/resume/resume/resume.service", () => ({
	getMainResumeWithData: vi.fn(async () => ({
		basics: {
			profiles: [{ network: "GitHub", url: "https://github.com/example" }],
		},
	})),
}));

test("footer renders focus-visible target classes for navigation links", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(BlogFooter, {
		props: {},
	});

	expect(result).toContain("focus-visible:ring-2");
	expect(result).toContain("min-h-6");
});

test("Spanish footer contact links to the Spanish portfolio section", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(BlogFooter, {
		request: new Request("https://blog.yunielacosta.com/"),
	});
	const parsed = new new Window().DOMParser().parseFromString(
		result,
		"text/html",
	);
	const nav = parsed.querySelector("footer nav");
	const link = [...parsed.querySelectorAll("footer nav a")].find(
		(anchor) => anchor.textContent?.trim() === "Contacto",
	);
	const logoLink = [...parsed.querySelectorAll("footer a")].find((anchor) =>
		anchor.querySelector('img[alt="Yuniel Acosta logo"]'),
	);

	expect(nav?.getAttribute("aria-label")).toBe("Navegación del pie de página");
	const contactUrl = new URL(
		link?.getAttribute("href") ?? "",
		"https://example.com",
	);
	expect(contactUrl.origin).toBe("https://yunielacosta.com");
	expect(contactUrl.pathname).toBe("/es/");
	expect(contactUrl.hash).toBe("#contact");
	expect(logoLink?.getAttribute("href")).toBe("/");
});
