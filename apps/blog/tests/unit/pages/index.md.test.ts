import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getArticles: vi.fn(),
	getBlogPostUrl: vi.fn(),
}));
vi.mock("@blog/core/article", () => ({ getArticles: mocks.getArticles }));
vi.mock("@blog/lib/blog-post.utils", () => ({
	getBlogPostUrl: mocks.getBlogPostUrl,
}));

import { GET } from "@blog/pages/index.md";

const context = { site: new URL("https://preview.example.com") } as APIContext;

describe("GET /index.md", () => {
	beforeEach(() => {
		mocks.getArticles.mockReset();
		mocks.getBlogPostUrl
			.mockReset()
			.mockImplementation(({ id }) => `/${id.split("/").slice(1).join("/")}/`);
	});

	it("returns a Markdown blog guide with recent published Spanish articles", async () => {
		mocks.getArticles.mockResolvedValue([
			{ id: "es/draft", title: "Draft", draft: true },
			{ id: "en/english", title: "English", draft: false },
			{
				id: "es/2026/12/01/software-architecture",
				title: "Software architecture",
				draft: false,
			},
		]);

		const response = await GET(context);
		const body = await response.text();

		expect(response.headers.get("content-type")).toBe(
			"text/markdown; charset=utf-8",
		);
		expect(mocks.getArticles).toHaveBeenCalledWith({
			lang: "es",
			includeDrafts: false,
		});
		expect(body).toContain("# Blog de Yuniel Acosta");
		expect(body).toContain("ingeniería de software");
		expect(body).toContain("https://blog.yunielacosta.com/about/");
		expect(body).toContain("https://blog.yunielacosta.com/llms.txt");
		expect(body).toContain(
			"[Software architecture](https://blog.yunielacosta.com/2026/12/01/software-architecture/)",
		);
		expect(body).not.toContain("Draft");
		expect(body).not.toContain("English");
		expect(body).not.toContain("preview.example.com");
	});

	it("returns a useful guide when no articles are available", async () => {
		mocks.getArticles.mockResolvedValue([]);

		const body = await (await GET(context)).text();

		expect(body).toContain("# Blog de Yuniel Acosta");
		expect(body).toContain("https://blog.yunielacosta.com/about/");
		expect(body).not.toContain("## Artículos recientes");
	});
});
