import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { Window } from "happy-dom";
import { expect, test, vi } from "vitest";
import BlogFooter from "@/components/organisms/BlogFooter.astro";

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

test.each([
	["en", "/#contact", "Contact"],
	["es", "/es/#contact", "Contacto"],
])(
	"footer contact points to the portfolio for %s",
	async (locale, path, label) => {
		const container = await AstroContainer.create();
		const result = await container.renderToString(BlogFooter, {
			request: new Request(
				`https://blog.yunielacosta.com/${locale === "es" ? "es/" : ""}`,
			),
		});
		const parsed = new new Window().DOMParser().parseFromString(
			result,
			"text/html",
		);
		const link = [...parsed.querySelectorAll("footer nav a")].find(
			(anchor) => anchor.textContent?.trim() === label,
		);
		expect(link?.getAttribute("href")).toBe(`https://yunielacosta.com${path}`);
	},
);
