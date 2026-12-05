import { buildLocalizedArticlePaths } from "@blog/lib/article-localization";
import { describe, expect, it } from "vitest";
import type Article from "@/core/article/article.model";

const createArticle = (id: string): Article => ({
	id,
	title: id,
	description: id,
	author: { name: "Yuniel" } as Article["author"],
	tags: [],
	draft: false,
	body: "",
	date: new Date("2026-03-30T00:00:00.000Z"),
	category: { slug: "backend" } as Article["category"],
	featured: false,
});

describe("buildLocalizedArticlePaths", () => {
	it("does not generate localized routes for English-only posts", () => {
		const paths = buildLocalizedArticlePaths(
			[
				createArticle(
					"en/2026/03/11/managing-backpressure-in-modern-backend-systems",
				),
			],
			["es"],
		);

		expect(paths).toEqual([]);
	});

	it("does not create routes for locales without an exact article", () => {
		const paths = buildLocalizedArticlePaths(
			[
				createArticle(
					"es/2026/03/11/managing-backpressure-in-modern-backend-systems",
				),
			],
			["en", "es"],
		);

		expect(paths).toHaveLength(1);
		expect(paths[0]).toMatchObject({
			params: {
				lang: "es",
				id: "2026/03/11/managing-backpressure-in-modern-backend-systems",
			},
			props: {
				post: {
					id: "es/2026/03/11/managing-backpressure-in-modern-backend-systems",
				},
				usedLangs: ["es"],
			},
		});
	});

	it("skips posts whose id has no slash (no lang prefix)", () => {
		// A post with id "no-slash-here" has no "/" so idPath is ""
		// This hits the `if (!idPath) continue` on line 34
		const paths = buildLocalizedArticlePaths(
			[createArticle("no-slash-here")],
			["en"],
		);

		expect(paths).toHaveLength(0);
	});

	it("preserves actual localized articles when available", () => {
		const paths = buildLocalizedArticlePaths(
			[
				createArticle(
					"en/2026/03/11/managing-backpressure-in-modern-backend-systems",
				),
				createArticle(
					"es/2026/03/11/managing-backpressure-in-modern-backend-systems",
				),
			],
			["es"],
		);

		expect(paths).toHaveLength(1);
		expect(paths[0]).toEqual({
			params: {
				lang: "es",
				id: "2026/03/11/managing-backpressure-in-modern-backend-systems",
			},
			props: {
				post: expect.objectContaining({
					id: "es/2026/03/11/managing-backpressure-in-modern-backend-systems",
				}),
				usedLangs: ["es"],
			},
		});
	});
});
