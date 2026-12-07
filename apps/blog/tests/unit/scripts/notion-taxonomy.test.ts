import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	collectTaxonomyFromPages,
	planTaxonomyFiles,
	queryNotionDatabasePages,
	slugifyTaxonomyValue,
	syncNotionTaxonomy,
} from "../../../scripts/notion-taxonomy.mjs";

describe("slugifyTaxonomyValue", () => {
	it("slugifies a multi-word label", () => {
		expect(slugifyTaxonomyValue("Patrones de diseño")).toBe(
			"patrones-de-diseno",
		);
	});

	it("slugifies a hyphenated label", () => {
		expect(slugifyTaxonomyValue("Event-Driven")).toBe("event-driven");
	});

	it("returns an empty slug for labels without usable characters", () => {
		expect(slugifyTaxonomyValue("***")).toBe("");
	});
});

describe("collectTaxonomyFromPages", () => {
	it("collects tags and categories from Notion pages", () => {
		const pages = [
			{
				properties: {
					Tags: {
						type: "multi_select",
						multi_select: [{ name: "Kafka" }, { name: "Event Driven" }],
					},
					Category: {
						type: "select",
						select: { name: "Software Development" },
					},
				},
			},
			{
				properties: {
					Tags: {
						type: "multi_select",
						multi_select: [{ name: "Kafka" }],
					},
					Category: { type: "select", select: null },
				},
			},
		];

		const taxonomy = collectTaxonomyFromPages(pages);

		expect([...taxonomy.tags].sort()).toEqual(["Event Driven", "Kafka"]);
		expect([...taxonomy.categories]).toEqual(["Software Development"]);
	});

	it("uses names and titles from tag relations without treating IDs as labels", () => {
		const { tags } = collectTaxonomyFromPages([
			{
				properties: {
					Tags: {
						type: "relation",
						relation: [
							{ id: "1", name: "Kafka" },
							{ id: "2", title: "Design: Patterns" },
							{ id: "3" },
						],
					},
				},
			},
		]);
		expect([...tags]).toEqual(["Kafka", "Design: Patterns"]);
	});

	it("ignores pages without taxonomy properties", () => {
		const taxonomy = collectTaxonomyFromPages([{ properties: {} }, {}]);

		expect(taxonomy.tags.size).toBe(0);
		expect(taxonomy.categories.size).toBe(0);
	});
});

describe("planTaxonomyFiles", () => {
	it("plans one file per tag and category for every locale", () => {
		const plan = planTaxonomyFiles({
			tags: ["Kafka"],
			categories: ["Software Development"],
			locales: ["es"],
			existingFiles: [],
		});

		expect(plan).toEqual([
			{
				kind: "tags",
				locale: "es",
				slug: "kafka",
				title: "Kafka",
			},
			{
				kind: "categories",
				locale: "es",
				slug: "software-development",
				title: "Software Development",
			},
		]);
	});

	it("skips files that already exist", () => {
		const plan = planTaxonomyFiles({
			tags: ["Kafka"],
			categories: [],
			locales: ["es", "en"],
			existingFiles: ["tags/es/kafka"],
		});

		expect(plan).toEqual([
			{
				kind: "tags",
				locale: "en",
				slug: "kafka",
				title: "Kafka",
			},
		]);
	});

	it("does not mistake an existing category for a matching tag", () => {
		expect(
			planTaxonomyFiles({
				tags: ["Tools"],
				categories: ["Tools"],
				locales: ["es"],
				existingFiles: ["categories/es/tools"],
			}),
		).toEqual([{ kind: "tags", locale: "es", slug: "tools", title: "Tools" }]);
	});

	it("skips labels without a usable slug", () => {
		const plan = planTaxonomyFiles({
			tags: ["***"],
			categories: [],
			locales: ["es"],
			existingFiles: [],
		});

		expect(plan).toEqual([]);
	});
});

describe("queryNotionDatabasePages", () => {
	it("follows the pagination cursor", async () => {
		const requests = [];
		const fetchImpl = async (url, init) => {
			requests.push({ url, init });

			if (requests.length === 1) {
				return {
					ok: true,
					json: async () => ({
						results: [{ id: "page-1" }],
						has_more: true,
						next_cursor: "cursor-1",
					}),
				};
			}

			return {
				ok: true,
				json: async () => ({
					results: [{ id: "page-2" }],
					has_more: false,
				}),
			};
		};

		const pages = await queryNotionDatabasePages({
			databaseId: "database-id",
			token: "secret",
			fetchImpl,
		});

		expect(pages).toEqual([{ id: "page-1" }, { id: "page-2" }]);
		expect(requests[0].url).toBe(
			"https://api.notion.com/v1/databases/database-id/query",
		);
		expect(requests[0].init.headers["Notion-Version"]).toBe("2022-06-28");
		expect(requests[0].init.body).toBe("{}");
		expect(requests[1].init.body).toBe(
			JSON.stringify({ start_cursor: "cursor-1" }),
		);
	});

	it("fails when Notion rejects the query", async () => {
		const fetchImpl = async () => ({
			ok: false,
			status: 401,
			text: async () => "unauthorized",
		});

		await expect(
			queryNotionDatabasePages({
				databaseId: "database-id",
				token: "secret",
				fetchImpl,
			}),
		).rejects.toThrow("status 401");
	});
});

describe("syncNotionTaxonomy", () => {
	it("creates the missing taxonomy files and keeps the existing ones", async () => {
		const dataRoot = await mkdtemp(path.join(tmpdir(), "notion-taxonomy-"));

		try {
			const pages = [
				{
					properties: {
						Tags: {
							type: "multi_select",
							multi_select: [{ name: "Kafka" }, { name: "Design: Patterns" }],
						},
						Category: {
							type: "select",
							select: { name: "Software Development" },
						},
					},
				},
			];

			const result = await syncNotionTaxonomy({
				pages,
				dataRoot,
				locales: ["es"],
			});

			expect(result).toEqual({
				createdTags: 2,
				createdCategories: 1,
			});

			const tagContent = await readFile(
				path.join(dataRoot, "tags", "es", "kafka.md"),
				"utf-8",
			);
			expect(tagContent).toBe('---\ntitle: "Kafka"\n---\n');

			const punctuationContent = await readFile(
				path.join(dataRoot, "tags", "es", "design-patterns.md"),
				"utf-8",
			);
			expect(punctuationContent).toBe('---\ntitle: "Design: Patterns"\n---\n');

			const categoryContent = await readFile(
				path.join(dataRoot, "categories", "es", "software-development.md"),
				"utf-8",
			);
			expect(categoryContent).toBe('---\ntitle: "Software Development"\n---\n');

			const secondRun = await syncNotionTaxonomy({
				pages,
				dataRoot,
				locales: ["es"],
			});

			expect(secondRun).toEqual({
				createdTags: 0,
				createdCategories: 0,
			});
		} finally {
			await rm(dataRoot, { recursive: true, force: true });
		}
	});
});
