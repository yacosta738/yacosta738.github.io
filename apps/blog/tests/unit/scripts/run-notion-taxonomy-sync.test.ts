import { afterEach, describe, expect, it, vi } from "vitest";

const { runTaxonomySync } = vi.hoisted(() => ({ runTaxonomySync: vi.fn() }));

vi.mock("../../../scripts/notion-taxonomy.mjs", () => ({ runTaxonomySync }));

afterEach(() => {
	vi.resetModules();
	vi.resetAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("Notion taxonomy sync CLI", () => {
	it("passes the configured database, property names and trimmed locales to the sync", async () => {
		vi.stubEnv("NOTION_TAXONOMY_LOCALES", " es, , en ");
		vi.stubEnv("NOTION_TAXONOMY_DATABASE_ID", "taxonomy-db");
		vi.stubEnv("NOTION_DATABASE_ID", "article-db");
		vi.stubEnv("NOTION_TOKEN", "test-token");
		vi.stubEnv("NOTION_TAXONOMY_TAGS_PROPERTY", "Topics");
		vi.stubEnv("NOTION_TAXONOMY_CATEGORIES_PROPERTY", "Section");
		const log = vi.spyOn(console, "log").mockImplementation(() => {});
		runTaxonomySync.mockResolvedValue({ createdTags: 2, createdCategories: 1 });

		await import("../../../scripts/run-notion-taxonomy-sync.mjs");

		expect(runTaxonomySync).toHaveBeenCalledWith({
			dataRoot: expect.stringMatching(/packages\/shared\/src\/data$/),
			databaseId: "taxonomy-db",
			token: "test-token",
			locales: ["es", "en"],
			properties: { tags: "Topics", category: "Section" },
		});
		expect(log).toHaveBeenCalledWith(
			"[notion:taxonomy] created 2 tags and 1 categories for locales: es, en",
		);
	});

	it("uses the article database and Spanish taxonomy by default", async () => {
		vi.stubEnv("NOTION_TAXONOMY_DATABASE_ID", undefined);
		vi.stubEnv("NOTION_TAXONOMY_LOCALES", undefined);
		vi.stubEnv("NOTION_TAXONOMY_TAGS_PROPERTY", undefined);
		vi.stubEnv("NOTION_TAXONOMY_CATEGORIES_PROPERTY", undefined);
		vi.stubEnv("NOTION_DATABASE_ID", "article-db");
		vi.spyOn(console, "log").mockImplementation(() => {});
		runTaxonomySync.mockResolvedValue({ createdTags: 0, createdCategories: 0 });

		await import("../../../scripts/run-notion-taxonomy-sync.mjs");

		expect(runTaxonomySync).toHaveBeenCalledWith(
			expect.objectContaining({
				databaseId: "article-db",
				locales: ["es"],
				properties: { tags: "Tags", category: "Category" },
			}),
		);
	});
});
