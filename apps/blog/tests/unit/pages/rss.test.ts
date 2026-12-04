import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getArticles: vi.fn(),
	getBlogPostUrl: vi.fn(),
	rss: vi.fn(),
}));

vi.mock("@astrojs/rss", () => ({ default: mocks.rss }));

vi.mock("@/configs/site.consts", () => ({
	SITE_TITLE: { es: "Título blog" },
	SITE_DESCRIPTION: { es: "Descripción blog" },
}));

vi.mock("@/i18n", () => ({
	localeParams: [{ params: { lang: "en" } }, { params: { lang: "es" } }],
}));

vi.mock("@blog/core/article", () => ({ getArticles: mocks.getArticles }));

vi.mock("@/lib/blog-post.utils", () => ({
	getBlogPostUrl: mocks.getBlogPostUrl,
}));

describe("RSS routes", () => {
	beforeEach(() => {
		mocks.getArticles.mockReset().mockResolvedValue([
			{
				id: "es/2026/03/29/hola-mundo",
				title: "Hola Mundo",
				description: "Descripción del artículo",
				date: new Date("2026-03-29"),
			},
		]);
		mocks.getBlogPostUrl.mockReset().mockReturnValue("/es/hola-mundo/");
		mocks.rss.mockReset().mockReturnValue(
			new Response("rss", {
				headers: { "content-type": "application/rss+xml; charset=utf-8" },
			}),
		);
	});

	it("redirects the legacy root feed to the Spanish feed", async () => {
		const redirect = vi.fn(
			(path: string, status: number) =>
				new Response(null, { status, headers: { location: path } }),
		);
		const { GET } = await import("../../../src/pages/rss.xml.js");
		const response = await GET({ redirect });

		expect(redirect).toHaveBeenCalledWith("/es/rss.xml", 301);
		expect(response.status).toBe(301);
		expect(response.headers.get("location")).toBe("/es/rss.xml");
	});

	it("ships a permanent Cloudflare redirect for the root feed", async () => {
		const redirects = await readFile(
			new URL("../../../public/_redirects", import.meta.url),
			"utf8",
		);

		expect(redirects.trim()).toBe("/rss.xml /es/rss.xml 301");
	});

	it("generates an RSS feed with Spanish articles only", async () => {
		const { GET, getStaticPaths } = await import(
			"../../../src/pages/[lang]/rss.xml.js"
		);
		expect(getStaticPaths()).toEqual([{ params: { lang: "es" } }]);

		const response = await GET({
			params: { lang: "es" },
			site: new URL("https://blog.yunielacosta.com"),
		});

		expect(mocks.getArticles).toHaveBeenCalledWith({ lang: "es" });
		expect(mocks.getBlogPostUrl).toHaveBeenCalledWith(
			expect.objectContaining({ id: "es/2026/03/29/hola-mundo" }),
			"es",
		);
		expect(mocks.rss).toHaveBeenCalledWith(
			expect.objectContaining({
				title: "Título blog",
				description: "Descripción blog",
				customData: "<language>es</language>",
				stylesheet: "/rss/styles.xsl",
				items: [
					expect.objectContaining({
						link: "/es/hola-mundo/",
						title: "Hola Mundo",
					}),
				],
			}),
		);
		expect(await response.text()).toContain("rss");
	});
});
