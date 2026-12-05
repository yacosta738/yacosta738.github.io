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

vi.mock("@blog/core/article", () => ({ getArticles: mocks.getArticles }));

vi.mock("@blog/lib/blog-post.utils", () => ({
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
		mocks.getBlogPostUrl.mockReset().mockReturnValue("/hola-mundo/");
		mocks.rss.mockReset().mockReturnValue(
			new Response("rss", {
				headers: { "content-type": "application/rss+xml; charset=utf-8" },
			}),
		);
	});

	it("serves the Spanish feed directly at the canonical root", async () => {
		const { GET } = await import("../../../src/pages/rss.xml.js");
		const redirect = vi.fn(
			(path: string, status: number) =>
				new Response(null, { status, headers: { location: path } }),
		);

		const response = await GET({
			redirect,
			site: new URL("https://blog.yunielacosta.com"),
		});

		expect(redirect).not.toHaveBeenCalled();
		expect(response.status).toBe(200);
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
						link: "/hola-mundo/",
						title: "Hola Mundo",
					}),
				],
			}),
		);
		expect(await response.text()).toContain("rss");
	});
});
