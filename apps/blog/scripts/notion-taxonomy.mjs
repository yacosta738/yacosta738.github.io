/**
 * Notion taxonomy synchronisation for the blog content collections.
 *
 * The blog publishes Notion articles that reference tags and categories. Astro
 * resolves those references against the local collections in
 * `packages/shared/src/data`, so every label used by Notion needs a local file.
 * This module creates the missing files from the Notion taxonomy database.
 */

import { promises as fs } from "node:fs";
import path from "node:path";

export const DEFAULT_TAXONOMY_PROPERTIES = {
	tags: "Tags",
	category: "Category",
};

export const NOTION_VERSION = "2022-06-28";

export const slugifyTaxonomyValue = (value) =>
	value
		.normalize("NFKD")
		.replace(/[^\w\s-]/g, "")
		.trim()
		.toLowerCase()
		.replace(/[\s_-]+/g, "-")
		.replace(/^-+|-+$/g, "");

const readSelect = (property) => {
	if (!property || typeof property !== "object") {
		return undefined;
	}

	if (property.type === "select") {
		return property.select?.name?.trim();
	}

	return undefined;
};

const readMultiSelect = (property) => {
	if (!property || typeof property !== "object") {
		return [];
	}

	if (property.type === "multi_select") {
		return property.multi_select
			.map((item) => item.name?.trim())
			.filter(Boolean);
	}

	return [];
};

/**
 * Extracts the taxonomy labels used by a list of Notion pages.
 *
 * @param {Array<Record<string, unknown>>} pages Notion pages.
 * @param {{ tags: string, category: string }} [properties] Notion property names.
 * @returns {{ tags: Set<string>, categories: Set<string> }}
 */
export const collectTaxonomyFromPages = (
	pages,
	properties = DEFAULT_TAXONOMY_PROPERTIES,
) => {
	const tags = new Set();
	const categories = new Set();

	for (const page of pages ?? []) {
		const pageProperties = page?.properties ?? {};

		for (const tag of readMultiSelect(pageProperties[properties.tags])) {
			tags.add(tag);
		}

		const category = readSelect(pageProperties[properties.category]);
		if (category) {
			categories.add(category);
		}
	}

	return { tags, categories };
};

/**
 * Plans the taxonomy files that must be created.
 *
 * Existing files are never rewritten: the local files own the translated titles.
 *
 * @param {object} params
 * @param {Iterable<string>} params.tags Tag labels.
 * @param {Iterable<string>} params.categories Category labels.
 * @param {string[]} params.locales Locales to materialise.
 * @param {string[]} params.existingFiles Existing `<locale>/<slug>` entries.
 * @returns {Array<{ kind: string, locale: string, slug: string, title: string }>}
 */
export const planTaxonomyFiles = ({
	tags = [],
	categories = [],
	locales = [],
	existingFiles = [],
}) => {
	const existing = new Set(existingFiles);
	const plan = [];

	for (const [kind, values] of [
		["tags", tags],
		["categories", categories],
	]) {
		for (const value of values) {
			const slug = slugifyTaxonomyValue(value);
			if (!slug) {
				continue;
			}

			for (const locale of locales) {
				if (existing.has(`${locale}/${slug}`)) {
					continue;
				}

				plan.push({ kind, locale, slug, title: value });
			}
		}
	}

	return plan;
};

const listExistingTaxonomyFiles = async (dataRoot) => {
	const existing = [];

	for (const kind of ["tags", "categories"]) {
		const kindDir = path.join(dataRoot, kind);

		let locales = [];
		try {
			locales = await fs.readdir(kindDir, { withFileTypes: true });
		} catch {
			continue;
		}

		for (const localeEntry of locales) {
			if (!localeEntry.isDirectory()) {
				continue;
			}

			const locale = localeEntry.name;
			const files = await fs.readdir(path.join(kindDir, locale));

			for (const file of files) {
				if (!file.endsWith(".md")) {
					continue;
				}

				existing.push(`${locale}/${file.replace(/\.md$/, "")}`);
			}
		}
	}

	return existing;
};

const writeFrontmatterFile = async (dir, slug, title) => {
	await fs.mkdir(dir, { recursive: true });
	await fs.writeFile(
		path.join(dir, `${slug}.md`),
		`---\ntitle: ${title}\n---\n\n`,
		"utf-8",
	);
};

/**
 * Queries every page of a Notion database.
 *
 * The request uses the `2022-06-28` Notion version because the blog loader uses
 * the same version. The current `@notionhq/client` release targets the data
 * source API, which does not expose the taxonomy database used by this project.
 *
 * @param {object} params
 * @param {string} params.databaseId Notion database that stores the taxonomy.
 * @param {string} params.token Notion token.
 * @param {typeof fetch} [params.fetchImpl] Fetch implementation.
 * @param {string} [params.notionVersion] Notion API version.
 * @returns {Promise<Array<Record<string, unknown>>>} Notion pages.
 */
export const queryNotionDatabasePages = async ({
	databaseId,
	token,
	fetchImpl = fetch,
	notionVersion = NOTION_VERSION,
}) => {
	const pages = [];
	let cursor;

	while (true) {
		const response = await fetchImpl(
			`https://api.notion.com/v1/databases/${databaseId}/query`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
					"Notion-Version": notionVersion,
				},
				body: JSON.stringify(cursor ? { start_cursor: cursor } : {}),
			},
		);

		if (!response.ok) {
			const body = await response.text();
			throw new Error(
				`Notion taxonomy query failed with status ${response.status}: ${body}`,
			);
		}

		const payload = await response.json();
		pages.push(...(payload.results ?? []));

		if (!payload.has_more) {
			break;
		}

		cursor = payload.next_cursor ?? undefined;
	}

	return pages;
};

/**
 * Creates the missing local files from the taxonomy labels of the Notion pages.
 *
 * @param {object} params
 * @param {Array<Record<string, unknown>>} params.pages Notion pages.
 * @param {string} params.dataRoot Absolute path to `packages/shared/src/data`.
 * @param {string[]} params.locales Locales to materialise.
 * @param {{ tags: string, category: string }} [params.properties] Notion property names.
 * @returns {Promise<{ createdTags: number, createdCategories: number }>}
 */
export const syncNotionTaxonomy = async ({
	pages,
	dataRoot,
	locales,
	properties = DEFAULT_TAXONOMY_PROPERTIES,
}) => {
	const { tags, categories } = collectTaxonomyFromPages(pages, properties);
	const existingFiles = await listExistingTaxonomyFiles(dataRoot);
	const plan = planTaxonomyFiles({
		tags,
		categories,
		locales,
		existingFiles,
	});

	let createdTags = 0;
	let createdCategories = 0;

	for (const file of plan) {
		await writeFrontmatterFile(
			path.join(dataRoot, file.kind, file.locale),
			file.slug,
			file.title,
		);

		if (file.kind === "tags") {
			createdTags += 1;
		} else {
			createdCategories += 1;
		}
	}

	return { createdTags, createdCategories };
};

/**
 * Queries the Notion taxonomy database and creates the missing local files.
 *
 * @param {object} params
 * @param {string} params.dataRoot Absolute path to `packages/shared/src/data`.
 * @param {string[]} params.locales Locales to materialise.
 * @param {string} params.databaseId Notion taxonomy database id.
 * @param {string} params.token Notion token.
 * @param {typeof fetch} [params.fetchImpl] Fetch implementation.
 * @param {{ tags: string, category: string }} [params.properties] Notion property names.
 * @returns {Promise<{ createdTags: number, createdCategories: number }>}
 */
export const runTaxonomySync = async ({
	dataRoot,
	locales,
	databaseId,
	token,
	fetchImpl = fetch,
	properties = DEFAULT_TAXONOMY_PROPERTIES,
}) => {
	if (!databaseId) {
		throw new Error(
			"Missing NOTION_TAXONOMY_DATABASE_ID or NOTION_DATABASE_ID.",
		);
	}

	if (!token) {
		throw new Error("Missing NOTION_TOKEN.");
	}

	const pages = await queryNotionDatabasePages({
		databaseId,
		token,
		fetchImpl,
	});

	return syncNotionTaxonomy({
		pages,
		dataRoot,
		locales,
		properties,
	});
};
