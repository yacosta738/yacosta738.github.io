import { type CollectionEntry, getEntries, getEntry } from "astro:content";
import { toAuthor } from "../author";
import { toCategory } from "../category";
import {
	type ContentReferenceMaps,
	extractReferenceId,
	loadContentReferenceMaps,
} from "../content-references";
import { toTag } from "../tag";
import type ExternalArticle from "./external-article.model";

const buildExternalArticle = (
	externalArticleData: CollectionEntry<"externalArticles">,
	author: CollectionEntry<"authors">,
	category: CollectionEntry<"categories">,
	tags: CollectionEntry<"tags">[],
): ExternalArticle => ({
	id: externalArticleData.id,
	title: externalArticleData.data.title,
	description: externalArticleData.data.description,
	author: toAuthor(author),
	cover: externalArticleData.data.cover,
	tags: tags.map(toTag),
	category: toCategory(category),
	draft: externalArticleData.data.draft,
	date: new Date(externalArticleData.data.date),
	lastModified: externalArticleData.data.lastModified
		? new Date(externalArticleData.data.lastModified)
		: undefined,
	isExternal: externalArticleData.data.isExternal,
	link: externalArticleData.data.link,
	entry: externalArticleData,
});

const mapExternalArticleWithMaps = (
	externalArticleData: CollectionEntry<"externalArticles">,
	refs: ContentReferenceMaps,
): ExternalArticle => {
	const authorId = extractReferenceId(
		externalArticleData.data.author,
		"authors",
	);
	const categoryId = extractReferenceId(
		externalArticleData.data.category,
		"categories",
	);
	const author = authorId ? refs.authors.get(authorId) : undefined;
	const category = categoryId ? refs.categories.get(categoryId) : undefined;
	const tags: CollectionEntry<"tags">[] = [];
	for (const ref of externalArticleData.data.tags ?? []) {
		const tagId = extractReferenceId(ref, "tags");
		if (!tagId) {
			continue;
		}
		const tagEntry = refs.tags.get(tagId);
		if (tagEntry) {
			tags.push(tagEntry);
		}
	}

	if (!author) {
		throw new Error(
			`Author not found for external article: ${externalArticleData.id}`,
		);
	}
	if (!category) {
		throw new Error(
			`Category not found for external article: ${externalArticleData.id}`,
		);
	}

	return buildExternalArticle(externalArticleData, author, category, tags);
};

/**
 * Maps a collection entry of type "externalArticles" to an ExternalArticle object.
 *
 * @param externalArticleData - The collection entry containing external article data
 * @throws {Error} If the author is not found for the external article
 * @throws {Error} If the category is not found for the external article
 * @returns Promise containing the mapped ExternalArticle object
 */
export async function toExternalArticle(
	externalArticleData: CollectionEntry<"externalArticles">,
): Promise<ExternalArticle> {
	const author = await getEntry(externalArticleData.data.author);
	const category = await getEntry(externalArticleData.data.category);
	const tags = await getEntries(externalArticleData.data.tags);

	if (!author) {
		throw new Error(
			`Author not found for external article: ${externalArticleData.id}`,
		);
	}
	if (!category) {
		throw new Error(
			`Category not found for external article: ${externalArticleData.id}`,
		);
	}

	return buildExternalArticle(externalArticleData, author, category, tags);
}

/**
 * Converts an array of external article collection entries to an array of ExternalArticle objects.
 *
 * @param externalArticles - Array of collection entries of type "externalArticles"
 * @returns Promise containing an array of mapped ExternalArticle objects
 */
export async function toExternalArticles(
	externalArticles: CollectionEntry<"externalArticles">[],
): Promise<ExternalArticle[]> {
	if (externalArticles.length === 0) {
		return [];
	}
	const refs = await loadContentReferenceMaps();
	return Promise.all(
		externalArticles.map(async (entry) =>
			mapExternalArticleWithMaps(entry, refs),
		),
	);
}
