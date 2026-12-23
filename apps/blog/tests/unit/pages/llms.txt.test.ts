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

import { GET } from "@blog/pages/llms.txt";

const context = { site: new URL("https://preview.example.com") } as APIContext;

describe("GET /llms.txt", () => {
	beforeEach(() => {
		mocks.getArticles.mockReset();
		mocks.getBlogPostUrl
			.mockReset()
			.mockImplementation(({ id }) => `/${id.split("/").slice(1).join("/")}/`);
	});

	it("returns a plain text index of at most 12 published Spanish articles on the canonical blog", async () => {
		mocks.getArticles.mockResolvedValue([
			{ id: "es/draft", title: "Draft", draft: true },
			{ id: "en/english", title: "English", draft: false },
			...Array.from({ length: 13 }, (_, index) => ({
				id: `es/2026/12/01/post-${index}`,
				title: `Post [${index}]`,
				draft: false,
			})),
		]);
		const response = await GET(context);
		const body = await response.text();
		expect(response.headers.get("content-type")).toBe(
			"text/plain; charset=utf-8",
		);
		expect(mocks.getArticles).toHaveBeenCalledWith({
			lang: "es",
			includeDrafts: false,
		});
		expect(body).toContain("https://blog.yunielacosta.com/");
		expect(body).toContain(
			"[Post \\[0\\]](https://blog.yunielacosta.com/2026/12/01/post-0/)",
		);
		expect(body).not.toContain("preview.example.com");
		expect(body).not.toContain("/draft/");
		expect(body).not.toContain("/english/");
		expect(body).not.toContain("/post-12/");
		expect(mocks.getBlogPostUrl).toHaveBeenCalledTimes(12);
	});

	it("keeps stable public links when no articles are available", async () => {
		mocks.getArticles.mockResolvedValue([]);
		const body = await (await GET(context)).text();
		expect(body).toContain("https://blog.yunielacosta.com/about/");
		expect(body).not.toContain("Artículos recientes");
	});
});
