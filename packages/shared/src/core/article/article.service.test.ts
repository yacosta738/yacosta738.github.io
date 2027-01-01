/** biome-ignore-all lint/suspicious/noExplicitAny: Mocking */
import { getCollection } from "astro:content";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { parseEntityId } from "@/lib/collection.entity";
import { setBuildCacheEnabledForTest } from "../content-references";
import { toArticles, toNotionArticles } from "./article.mapper";
import {
	getAllArticlesIncludingExternal,
	getArticleById,
	getArticles,
	hasArticles,
	resetArticleServiceCache,
} from "./article.service";

// Mock the dependencies
vi.mock("astro:content", () => ({
	getCollection: vi.fn(),
}));

vi.mock("./article.mapper", () => ({
	toArticles: vi.fn((articles: Array<{ id: string; data: any }>) =>
		Promise.resolve(
			articles.map((a) => ({
				id: a.id,
				author: a.data.author,
				category: a.data.category,
				tags: a.data.tags,
				draft: a.data.draft,
				featured: a.data.featured,
				date: a.data.date,
			})),
		),
	),
	toExternalArticles: vi.fn((articles: Array<{ id: string; data: any }>) =>
		Promise.resolve(
			articles.map((a) => ({
				id: a.id,
				author: a.data.author,
				category: a.data.category,
				tags: a.data.tags,
				draft: a.data.draft,
				featured: false, // External articles don't have featured field
				date: a.data.date,
			})),
		),
	),
	toNotionArticles: vi.fn((articles: Array<{ id: string; data: any }>) =>
		Promise.resolve(
			articles.map((a) => ({
				id: a.id,
				author: a.data.author,
				category: a.data.category,
				tags: a.data.tags,
				draft: a.data.draft,
				featured: a.data.featured,
				date: a.data.date,
			})),
		),
	),
}));

vi.mock("@/lib/collection.entity", () => ({
	parseEntityId: vi.fn(),
}));

const mockArticles = [
	{
		id: "en/article-1",
		data: {
			draft: false,
			author: { id: "author-1" },
			tags: [{ id: "tag-1" }],
			category: { id: "category-1" },
			featured: true,
			date: new Date("2023-01-01"),
		},
	},
	{
		id: "es/article-2",
		data: {
			draft: true,
			author: { id: "author-2" },
			tags: [{ id: "tag-2" }],
			category: { id: "category-2" },
			featured: false,
			date: new Date("2023-01-02"),
		},
	},
	{
		id: "en/article-3",
		data: {
			draft: false,
			author: { id: "author-1" },
			tags: [{ id: "tag-1" }, { id: "tag-2" }],
			category: { id: "category-1" },
			featured: false,
			date: new Date("2023-01-03"),
		},
	},
];

const mockNotionArticles = [
	{
		id: "en/article-1",
		data: {
			draft: false,
			author: { id: "author-1" },
			tags: [{ id: "tag-2" }],
			category: { id: "category-1" },
			featured: false,
			date: new Date("2023-01-04"),
		},
	},
	{
		id: "en/notion-1",
		data: {
			draft: false,
			author: { id: "author-1" },
			tags: [{ id: "tag-2" }],
			category: { id: "category-1" },
			featured: true,
			date: new Date("2023-01-05"),
		},
	},
	{
		id: "es/notion-2",
		data: {
			draft: true,
			author: { id: "author-2" },
			tags: [{ id: "tag-2" }],
			category: { id: "category-2" },
			featured: false,
			date: new Date("2023-01-06"),
		},
	},
];

const mockExternalArticles = [
	{
		id: "en/external-1",
		data: {
			draft: false,
			author: { id: "author-1" },
			tags: [{ id: "en/r" }],
			category: { id: "category-1" },
			date: new Date("2023-02-01"),
		},
	},
	{
		id: "es/external-2",
		data: {
			draft: true,
			author: { id: "author-2" },
			tags: [{ id: "es/r" }],
			category: { id: "category-2" },
			date: new Date("2023-02-02"),
		},
	},
	{
		id: "en/article-1", // Duplicate ID with mockArticles
		data: {
			draft: false,
			author: { id: "author-1" },
			tags: [{ id: "en/r" }],
			category: { id: "category-1" },
			date: new Date("2023-02-03"),
		},
	},
];

describe("ArticleService", () => {
	beforeEach(() => {
		resetArticleServiceCache();
		setBuildCacheEnabledForTest(undefined);
		// Notion loader is enabled by default (NOTION_LOADER !== "0")

		// Mock the getCollection to simulate filtering for both collections
		vi.mocked(getCollection).mockImplementation(
			async (collection: string, entryFilter) => {
				const source =
					collection === "externalArticles"
						? mockExternalArticles
						: collection === "notionArticles"
							? mockNotionArticles
							: mockArticles;
				if (entryFilter) {
					return source.filter((entry) => {
						return Boolean(entryFilter(entry));
					}) as any;
				}
				return source as any;
			},
		);

		// Mock parseEntityId
		vi.mocked(parseEntityId).mockImplementation((id) => ({
			lang: id.split("/")[0] as "en" | "es",
			path: id.split("/")[1],
		}));

		// Mock toArticles
		vi.mocked(toArticles).mockImplementation(async (articles) => {
			return articles.map((a) => ({
				id: a.id,
				author: a.data.author,
				category: a.data.category,
				tags: a.data.tags,
				draft: a.data.draft,
				featured: a.data.featured,
				date: a.data.date,
			}));
		});
	});

	afterEach(() => {
		resetArticleServiceCache();
		setBuildCacheEnabledForTest(undefined);
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
	});

	describe("getArticles", () => {
		it("should return non-draft articles by default", async () => {
			const articles = await getArticles();
			expect(getCollection).toHaveBeenCalledWith(
				"articles",
				expect.any(Function),
			);
			expect(getCollection).toHaveBeenCalledWith(
				"notionArticles",
				expect.any(Function),
			);
			expect(articles).toHaveLength(3);
			expect(articles.some((a) => a.draft)).toBe(false);
			expect(articles.map((article) => article.id)).toEqual([
				"en/notion-1",
				"en/article-3",
				"en/article-1",
			]);
		});

		it("should return local articles when Notion source is empty", async () => {
			vi.mocked(getCollection).mockImplementation(
				async (collection: string, entryFilter) => {
					const source = collection === "notionArticles" ? [] : mockArticles;
					if (entryFilter) {
						return source.filter((entry) => {
							return Boolean(entryFilter(entry));
						}) as any;
					}
					return source as any;
				},
			);

			const articles = await getArticles();
			expect(articles).toHaveLength(2);
		});

		it("should return Notion articles when local source is empty", async () => {
			vi.mocked(getCollection).mockImplementation(
				async (collection: string, entryFilter) => {
					const source = collection === "articles" ? [] : mockNotionArticles;
					if (entryFilter) {
						return source.filter((entry) => {
							return Boolean(entryFilter(entry));
						}) as any;
					}
					return source as any;
				},
			);

			const articles = await getArticles();
			expect(articles).toHaveLength(2);
		});

		it("should filter articles by lang, excluding drafts", async () => {
			const articles = await getArticles({ lang: "en" });
			expect(articles).toHaveLength(3);
		});

		it("should filter articles by lang, including drafts", async () => {
			const articles = await getArticles({ lang: "es", includeDrafts: true });
			expect(articles).toHaveLength(2);
		});

		it("should include draft articles when requested", async () => {
			const articles = await getArticles({ includeDrafts: true });
			expect(articles).toHaveLength(5);
		});

		it("should filter by author, including drafts", async () => {
			const articles = await getArticles({
				author: "author-2",
				includeDrafts: true,
			});
			expect(articles).toHaveLength(2);
		});

		it("should filter by tags, excluding drafts", async () => {
			const articles = await getArticles({ tags: "tag-2" });
			expect(articles).toHaveLength(3);
		});

		it("should filter by tags, including drafts", async () => {
			const articles = await getArticles({
				tags: "tag-2",
				includeDrafts: true,
			});
			expect(articles).toHaveLength(5);
		});

		it("should filter by category, including drafts", async () => {
			const articles = await getArticles({
				category: "category-2",
				includeDrafts: true,
			});
			expect(articles).toHaveLength(2);
		});

		it("should filter by featured", async () => {
			const articles = await getArticles({ featured: true });
			expect(articles).toHaveLength(2);
		});

		it("should prefer local articles on id collisions", async () => {
			const articles = await getArticles();
			const collided = articles.find(
				(article) => article.id === "en/article-1",
			);
			expect(collided?.tags[0].id).toBe("tag-1");
		});

		it("should warn and continue when collisions are detected", async () => {
			const warnSpy = vi
				.spyOn(console, "warn")
				.mockImplementation(() => undefined);

			const articles = await getArticles();
			const ids = articles.map((article) => article.id);
			const uniqueIds = new Set(ids);
			expect(ids.length).toBe(uniqueIds.size);
			expect(warnSpy).toHaveBeenCalledWith(
				expect.stringContaining("Duplicate article id detected"),
			);

			warnSpy.mockRestore();
		});

		it("should order entries by date with lastModified fallback", async () => {
			vi.mocked(getCollection).mockImplementation(
				async (collection: string, entryFilter) => {
					const source =
						collection === "notionArticles"
							? [
									{
										id: "en/notion-1",
										data: {
											date: undefined,
											lastModified: new Date("2024-01-03"),
											draft: false,
											author: { id: "author-1" },
											tags: [{ id: "tag-1" }],
											category: { id: "category-1" },
											featured: false,
										},
									},
								]
							: [
									{
										id: "en/article-1",
										data: {
											date: new Date("2023-01-02"),
											lastModified: new Date("2023-01-05"),
											draft: false,
											author: { id: "author-1" },
											tags: [{ id: "tag-1" }],
											category: { id: "category-1" },
											featured: false,
										},
									},
									{
										id: "en/article-2",
										data: {
											date: new Date("2022-12-31"),
											draft: false,
											author: { id: "author-1" },
											tags: [{ id: "tag-1" }],
											category: { id: "category-1" },
											featured: false,
										},
									},
								];
					if (entryFilter) {
						return source.filter((entry) => {
							return Boolean(entryFilter(entry));
						}) as any;
					}
					return source as any;
				},
			);

			vi.mocked(toArticles).mockImplementation(async (articles) =>
				articles.map((article) => ({
					id: article.id,
					author: article.data.author,
					category: article.data.category,
					tags: article.data.tags,
					draft: article.data.draft,
					featured: article.data.featured,
					date: article.data.date,
					lastModified: article.data.lastModified,
				})),
			);
			vi.mocked(toNotionArticles).mockImplementation(async (articles) =>
				articles.map((article) => ({
					id: article.id,
					author: article.data.author,
					category: article.data.category,
					tags: article.data.tags,
					draft: article.data.draft,
					featured: article.data.featured,
					date: article.data.date,
					lastModified: article.data.lastModified,
				})),
			);

			const articles = await getArticles();
			expect(articles.map((article) => article.id)).toEqual([
				"en/notion-1",
				"en/article-1",
				"en/article-2",
			]);
		});
	});

	describe("getArticleById", () => {
		it("should return an article by id", async () => {
			const article = await getArticleById("en/article-1");
			expect(article).toBeDefined();
			expect(article?.id).toBe("en/article-1");
		});

		it("should return undefined if article not found", async () => {
			const article = await getArticleById("non-existent");
			expect(article).toBeUndefined();
		});
	});

	describe("hasArticles", () => {
		it("should return true if articles exist", async () => {
			const result = await hasArticles();
			expect(result).toBe(true);
		});

		it("should return false if no articles exist that are not drafts", async () => {
			vi.mocked(getCollection).mockImplementation(
				async (_collection, entryFilter) => {
					const allDrafts = [
						{
							id: "en/article-1",
							data: { draft: true },
						},
					];
					if (entryFilter) {
						return allDrafts.filter((entry) => {
							return Boolean(entryFilter(entry));
						}) as any;
					}
					return allDrafts as any;
				},
			);
			const result = await hasArticles();
			expect(result).toBe(false);
		});
	});

	describe("getAllArticlesIncludingExternal", () => {
		it("should return combined articles from both collections", async () => {
			const articles = await getAllArticlesIncludingExternal();
			// Should return non-draft articles from both collections
			// mockArticles: 2 non-draft (en/article-1, en/article-3)
			// mockNotionArticles: 2 non-draft (en/article-1, en/notion-1)
			// mockExternalArticles: 1 non-draft (en/external-1)
			// After deduplication: en/article-1 should appear only once
			expect(articles.length).toBeGreaterThanOrEqual(2);
			expect(getCollection).toHaveBeenCalledWith(
				"articles",
				expect.any(Function),
			);
			expect(getCollection).toHaveBeenCalledWith(
				"notionArticles",
				expect.any(Function),
			);
			expect(getCollection).toHaveBeenCalledWith(
				"externalArticles",
				expect.any(Function),
			);
		});

		it("should deduplicate articles with same id from both collections", async () => {
			const articles = await getAllArticlesIncludingExternal();
			const ids = articles.map((a) => a.id);
			const uniqueIds = new Set(ids);
			// Should not have duplicate IDs
			expect(ids.length).toBe(uniqueIds.size);
		});

		it("should filter by lang across both collections", async () => {
			const articles = await getAllArticlesIncludingExternal({ lang: "en" });
			// All returned articles should be English
			expect(articles.every((a) => a.id.startsWith("en/"))).toBe(true);
		});

		it("should filter by tags across both collections", async () => {
			const articles = await getAllArticlesIncludingExternal({ tags: "en/r" });
			// Should return external articles with tag "en/r"
			expect(articles.length).toBeGreaterThanOrEqual(1);
		});

		it("should exclude drafts by default from both collections", async () => {
			const articles = await getAllArticlesIncludingExternal();
			expect(articles.every((a) => !a.draft)).toBe(true);
		});

		it("should include drafts when requested from both collections", async () => {
			const articles = await getAllArticlesIncludingExternal({
				includeDrafts: true,
			});
			// Should include all articles (drafts + non-drafts) from both collections
			expect(articles.length).toBeGreaterThanOrEqual(3);
		});

		it("should filter by author across both collections", async () => {
			const articles = await getAllArticlesIncludingExternal({
				author: "author-1",
			});
			expect(articles.every((a) => a.author.id === "author-1")).toBe(true);
		});

		it("should filter by category across both collections", async () => {
			const articles = await getAllArticlesIncludingExternal({
				category: "category-1",
			});
			expect(articles.every((a) => a.category.id === "category-1")).toBe(true);
		});
	});

	describe("build-scoped memoization", () => {
		it("should fetch collections once and filter cached corpus in memory when build cache is enabled", async () => {
			setBuildCacheEnabledForTest(true);
			vi.mocked(getCollection).mockClear();

			const published = await getArticles();
			const enArticles = await getArticles({ lang: "en" });
			const featuredArticles = await getArticles({ featured: true });
			const esWithDrafts = await getArticles({
				lang: "es",
				includeDrafts: true,
			});
			const exists = await hasArticles({ lang: "en" });
			const byId = await getArticleById("en/article-3");

			expect(published).toHaveLength(3);
			expect(enArticles).toHaveLength(3);
			expect(featuredArticles).toHaveLength(2);
			expect(esWithDrafts).toHaveLength(2);
			expect(exists).toBe(true);
			expect(byId?.id).toBe("en/article-3");

			const articleCalls = vi
				.mocked(getCollection)
				.mock.calls.filter(([name]) => name === "articles");
			const notionCalls = vi
				.mocked(getCollection)
				.mock.calls.filter(([name]) => name === "notionArticles");
			expect(articleCalls).toHaveLength(1);
			expect(notionCalls).toHaveLength(1);
		});

		it("should memoize getAllArticlesIncludingExternal across repeated calls with different criteria", async () => {
			setBuildCacheEnabledForTest(true);
			vi.mocked(getCollection).mockClear();

			const all = await getAllArticlesIncludingExternal();
			const enOnly = await getAllArticlesIncludingExternal({ lang: "en" });
			const tagged = await getAllArticlesIncludingExternal({ tags: "en/r" });
			const featured = await getAllArticlesIncludingExternal({
				featured: true,
			});

			expect(all.every((a) => !a.draft)).toBe(true);
			expect(enOnly.every((a) => a.id.startsWith("en/"))).toBe(true);
			expect(tagged.length).toBeGreaterThanOrEqual(1);
			expect(featured.length).toBeGreaterThanOrEqual(2);

			const articleCalls = vi
				.mocked(getCollection)
				.mock.calls.filter(([name]) => name === "articles");
			const notionCalls = vi
				.mocked(getCollection)
				.mock.calls.filter(([name]) => name === "notionArticles");
			const externalCalls = vi
				.mocked(getCollection)
				.mock.calls.filter(([name]) => name === "externalArticles");
			expect(articleCalls).toHaveLength(1);
			expect(notionCalls).toHaveLength(1);
			expect(externalCalls).toHaveLength(1);
		});

		it("should re-fetch collections after resetArticleServiceCache is called", async () => {
			setBuildCacheEnabledForTest(true);
			vi.mocked(getCollection).mockClear();

			await getArticles();
			resetArticleServiceCache();
			await getArticles();

			const articleCalls = vi
				.mocked(getCollection)
				.mock.calls.filter(([name]) => name === "articles");
			expect(articleCalls).toHaveLength(2);
		});

		it("should bypass build cache when disabled (dev/test mode)", async () => {
			setBuildCacheEnabledForTest(false);
			vi.mocked(getCollection).mockClear();

			await getArticles();
			await getArticles();

			const articleCalls = vi
				.mocked(getCollection)
				.mock.calls.filter(([name]) => name === "articles");
			expect(articleCalls).toHaveLength(2);
		});

		it("should skip notionArticles when NOTION_LOADER is 0 even with build cache enabled", async () => {
			setBuildCacheEnabledForTest(true);
			vi.stubEnv("NOTION_LOADER", "0");
			vi.mocked(getCollection).mockClear();

			const articles = await getArticles();
			expect(articles).toHaveLength(2);

			const notionCalls = vi
				.mocked(getCollection)
				.mock.calls.filter(([name]) => name === "notionArticles");
			expect(notionCalls).toHaveLength(0);
		});
	});
});
