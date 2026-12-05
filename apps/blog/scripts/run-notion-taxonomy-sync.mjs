/**
 * Creates the local tag and category files used by the Notion entries.
 *
 * Astro resolves the tag, category and author references of the Notion articles
 * against the local collections in `packages/shared/src/data`. This script
 * materialises the missing files from the Notion taxonomy database.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { runTaxonomySync } from "./notion-taxonomy.mjs";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(appDir, "..", "..");
const dataRoot = path.resolve(repoRoot, "packages/shared/src/data");

const locales = (process.env.NOTION_TAXONOMY_LOCALES ?? "es")
	.split(",")
	.map((value) => value.trim())
	.filter(Boolean);

const { createdTags, createdCategories } = await runTaxonomySync({
	dataRoot,
	locales,
	databaseId:
		process.env.NOTION_TAXONOMY_DATABASE_ID ?? process.env.NOTION_DATABASE_ID,
	token: process.env.NOTION_TOKEN,
	properties: {
		tags: process.env.NOTION_TAXONOMY_TAGS_PROPERTY ?? "Tags",
		category: process.env.NOTION_TAXONOMY_CATEGORIES_PROPERTY ?? "Category",
	},
});

console.log(
	`[notion:taxonomy] created ${createdTags} tags and ${createdCategories} categories for locales: ${locales.join(", ")}`,
);
