/**
 * Creates the local tag and category files from the Notion taxonomy database.
 *
 * The implementation lives in the blog application because that is where the
 * `@notionhq/client` dependency is declared. This wrapper keeps the root command
 * available for the whole monorepo.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { runTaxonomySync } from "../apps/blog/scripts/notion-taxonomy.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const dataRoot = path.resolve(repoRoot, "packages/shared/src/data");

const locales = (process.env.NOTION_TAXONOMY_LOCALES ?? "en,es")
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
	`Synced taxonomy. New tags: ${createdTags}, new categories: ${createdCategories}.`,
);
