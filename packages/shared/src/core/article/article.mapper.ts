import { type CollectionEntry, getEntries, getEntry } from "astro:content";
import { toAuthor } from "../author";
import { toCategory } from "../category";
import {
	type ContentReferenceMaps,
	extractReferenceId,
	isValidReference,
	loadContentReferenceMaps,
} from "../content-references";
import { toTag } from "../tag";
import type Article from "./article.model";

export type NotionCoverResolver = (
	cover: string | undefined,
) => ImageMetadata | string | undefined;

let notionCoverResolver: NotionCoverResolver | undefined;

export function registerNotionCoverResolver(
	resolver: NotionCoverResolver | undefined,
): void {
	notionCoverResolver = resolver;
}

type EntryWithId = { id?: string };

const mapEntriesSafe = async <T extends EntryWithId, U>(
	entries: T[],
	mapper: (entry: T) => Promise<U>,
	context: string,
): Promise<U[]> => {
	const results = await Promise.allSettled(entries.map(mapper));
	return results.flatMap((result, index) => {
		if (result.status === "fulfilled") {
			return [result.value];
		}
		const id = entries[index]?.id ?? "unknown";
		const message =
			result.reason instanceof Error
				? result.reason.message
				: String(result.reason);
		console.warn(`Skipping ${context} entry ${id}: ${message}`);
		return [];
	});
};

const resolveTagEntriesFromMaps = (
	rawTags: unknown[] | undefined,
	tagsMap: Map<string, CollectionEntry<"tags">>,
): CollectionEntry<"tags">[] => {
	const tagEntries: CollectionEntry<"tags">[] = [];
	for (const ref of rawTags ?? []) {
		const tagId = extractReferenceId(ref, "tags");
		if (!tagId) {
			continue;
		}
		const tagEntry = tagsMap.get(tagId);
		if (tagEntry) {
			tagEntries.push(tagEntry);
		}
	}
	return tagEntries;
};

const buildArticle = (
	articleData: CollectionEntry<"articles">,
	author: CollectionEntry<"authors">,
	category: CollectionEntry<"categories">,
	tagEntries: CollectionEntry<"tags">[],
): Article => ({
	id: articleData.id,
	title: articleData.data.title,
	description: articleData.data.description,
	author: toAuthor(author),
	cover: articleData.data.cover,
	tags: tagEntries.map(toTag),
	category: toCategory(category),
	featured: articleData.data.featured,
	draft: articleData.data.draft,
	body: articleData.body ?? "",
	date: new Date(articleData.data.date),
	lastModified: articleData.data.lastModified
		? new Date(articleData.data.lastModified)
		: undefined,
	entry: articleData,
});

const mapArticleWithMaps = (
	articleData: CollectionEntry<"articles">,
	refs: ContentReferenceMaps,
): Article => {
	const authorId = extractReferenceId(articleData.data.author, "authors");
	const categoryId = extractReferenceId(
		articleData.data.category,
		"categories",
	);
	const author = authorId ? refs.authors.get(authorId) : undefined;
	const category = categoryId ? refs.categories.get(categoryId) : undefined;
	const tagEntries = resolveTagEntriesFromMaps(
		articleData.data.tags,
		refs.tags,
	);

	if (!author) {
		throw new Error(`Author not found for article: ${articleData.id}`);
	}
	if (!category) {
		throw new Error(`Category not found for article: ${articleData.id}`);
	}

	return buildArticle(articleData, author, category, tagEntries);
};

const buildExternalArticle = (
	articleData: CollectionEntry<"externalArticles">,
	author: CollectionEntry<"authors">,
	category: CollectionEntry<"categories">,
	tagEntries: CollectionEntry<"tags">[],
): Article => ({
	id: articleData.id,
	title: articleData.data.title,
	description: articleData.data.description,
	author: toAuthor(author),
	cover: articleData.data.cover,
	tags: tagEntries.map(toTag),
	category: toCategory(category),
	featured: false, // externalArticles don't have featured field
	draft: articleData.data.draft ?? false,
	body: articleData.body ?? "",
	date: new Date(articleData.data.date),
	lastModified: articleData.data.lastModified
		? new Date(articleData.data.lastModified)
		: undefined,
	entry: articleData,
});

const mapExternalArticleWithMaps = (
	articleData: CollectionEntry<"externalArticles">,
	refs: ContentReferenceMaps,
): Article => {
	const authorId = extractReferenceId(articleData.data.author, "authors");
	const categoryId = extractReferenceId(
		articleData.data.category,
		"categories",
	);
	const author = authorId ? refs.authors.get(authorId) : undefined;
	const category = categoryId ? refs.categories.get(categoryId) : undefined;
	const tagEntries = resolveTagEntriesFromMaps(
		articleData.data.tags,
		refs.tags,
	);

	if (!author) {
		throw new Error(`Author not found for external article: ${articleData.id}`);
	}
	if (!category) {
		throw new Error(
			`Category not found for external article: ${articleData.id}`,
		);
	}

	return buildExternalArticle(articleData, author, category, tagEntries);
};

const buildNotionArticle = (
	articleData: CollectionEntry<"notionArticles">,
	author: CollectionEntry<"authors">,
	category: CollectionEntry<"categories">,
	tagEntries: CollectionEntry<"tags">[],
): Article => ({
	id: articleData.id,
	title: articleData.data.title,
	description: articleData.data.description,
	author: toAuthor(author),
	cover: notionCoverResolver
		? notionCoverResolver(articleData.data.cover)
		: articleData.data.cover,
	tags: tagEntries.map(toTag),
	category: toCategory(category),
	featured: articleData.data.featured ?? false,
	draft: articleData.data.draft ?? false,
	body: articleData.body ?? "",
	date: new Date(articleData.data.date),
	lastModified: articleData.data.lastModified
		? new Date(articleData.data.lastModified)
		: undefined,
	entry: articleData,
});

const mapNotionArticleWithMaps = (
	articleData: CollectionEntry<"notionArticles">,
	refs: ContentReferenceMaps,
): Article => {
	const fallbackAuthorId = articleData.id.startsWith("es/")
		? "es/yuniel-acosta-perez"
		: "en/yuniel-acosta-perez";
	const authorId = extractReferenceId(articleData.data.author, "authors");
	const primaryAuthor = authorId ? refs.authors.get(authorId) : undefined;
	const author = primaryAuthor ?? refs.authors.get(fallbackAuthorId);

	const categoryId = extractReferenceId(
		articleData.data.category,
		"categories",
	);
	const primaryCategory = categoryId
		? refs.categories.get(categoryId)
		: undefined;
	const fallbackCategoryId = articleData.id.startsWith("es/")
		? "es/software-development"
		: "en/software-development";
	const category = primaryCategory ?? refs.categories.get(fallbackCategoryId);
	const tagEntries = resolveTagEntriesFromMaps(
		articleData.data.tags,
		refs.tags,
	);

	if (!author) {
		throw new Error(`Author not found for notion article: ${articleData.id}`);
	}
	if (!category) {
		throw new Error(`Category not found for notion article: ${articleData.id}`);
	}

	return buildNotionArticle(articleData, author, category, tagEntries);
};

/**
 * Maps a collection entry of type "articles" to an Article object.
 *
 * @param articleData - The collection entry containing article data
 * @throws {Error} If the author is not found for the article
 * @throws {Error} If the category is not found for the article
 * @returns Promise containing the mapped Article object
 */
export async function toArticle(
	articleData: CollectionEntry<"articles">,
): Promise<Article> {
	const authorRef = articleData.data.author;
	const categoryRef = articleData.data.category;
	const author = isValidReference(authorRef)
		? await getEntry(authorRef)
		: undefined;
	const category = isValidReference(categoryRef)
		? await getEntry(categoryRef)
		: undefined;
	const tagRefs = (articleData.data.tags ?? []).filter(isValidReference);
	const tags = await getEntries(tagRefs);
	const tagEntries = tags.filter((tag): tag is CollectionEntry<"tags"> =>
		Boolean(tag),
	);

	if (!author) {
		throw new Error(`Author not found for article: ${articleData.id}`);
	}
	if (!category) {
		throw new Error(`Category not found for article: ${articleData.id}`);
	}

	return buildArticle(articleData, author, category, tagEntries);
}

/**
 * Converts an array of article collection entries to an array of Article objects.
 *
 * @param articles - Array of collection entries of type "articles"
 * @returns Promise containing an array of mapped Article objects
 */
export async function toArticles(
	articles: CollectionEntry<"articles">[],
): Promise<Article[]> {
	if (articles.length === 0) {
		return [];
	}
	const refs = await loadContentReferenceMaps();
	return mapEntriesSafe(
		articles,
		async (entry) => mapArticleWithMaps(entry, refs),
		"article",
	);
}

/**
 * Maps a collection entry of type "externalArticles" to an Article object.
 *
 * @param articleData - The collection entry containing external article data
 * @throws {Error} If the author is not found for the article
 * @throws {Error} If the category is not found for the article
 * @returns Promise containing the mapped Article object
 */
export async function toExternalArticle(
	articleData: CollectionEntry<"externalArticles">,
): Promise<Article> {
	const authorRef = articleData.data.author;
	const categoryRef = articleData.data.category;
	const author = isValidReference(authorRef)
		? await getEntry(authorRef)
		: undefined;
	const category = isValidReference(categoryRef)
		? await getEntry(categoryRef)
		: undefined;
	const tagRefs = (articleData.data.tags ?? []).filter(isValidReference);
	const tags = await getEntries(tagRefs);
	const tagEntries = tags.filter((tag): tag is CollectionEntry<"tags"> =>
		Boolean(tag),
	);

	if (!author) {
		throw new Error(`Author not found for external article: ${articleData.id}`);
	}
	if (!category) {
		throw new Error(
			`Category not found for external article: ${articleData.id}`,
		);
	}

	return buildExternalArticle(articleData, author, category, tagEntries);
}

/**
 * Converts an array of external article collection entries to an array of Article objects.
 *
 * @param articles - Array of collection entries of type "externalArticles"
 * @returns Promise containing an array of mapped Article objects
 */
export async function toExternalArticles(
	articles: CollectionEntry<"externalArticles">[],
): Promise<Article[]> {
	if (articles.length === 0) {
		return [];
	}
	const refs = await loadContentReferenceMaps();
	return mapEntriesSafe(
		articles,
		async (entry) => mapExternalArticleWithMaps(entry, refs),
		"external article",
	);
}

/**
 * Maps a collection entry of type "notionArticles" to an Article object.
 *
 * @param articleData - The collection entry containing Notion article data
 * @throws {Error} If the author is not found for the article
 * @throws {Error} If the category is not found for the article
 * @returns Promise containing the mapped Article object
 */
export async function toNotionArticle(
	articleData: CollectionEntry<"notionArticles">,
): Promise<Article> {
	const fallbackAuthorId = articleData.id.startsWith("es/")
		? "es/yuniel-acosta-perez"
		: "en/yuniel-acosta-perez";
	const authorRef = articleData.data.author;
	const categoryRef = articleData.data.category;
	const primaryAuthor = isValidReference(authorRef)
		? await getEntry(authorRef)
		: undefined;
	const author = primaryAuthor ?? (await getEntry("authors", fallbackAuthorId));
	const category = isValidReference(categoryRef)
		? await getEntry(categoryRef)
		: undefined;
	const tagRefs = (articleData.data.tags ?? []).filter(isValidReference);
	const tags = await getEntries(tagRefs);
	const tagEntries = tags.filter((tag): tag is CollectionEntry<"tags"> =>
		Boolean(tag),
	);

	if (!author) {
		throw new Error(`Author not found for notion article: ${articleData.id}`);
	}
	if (!category) {
		const fallbackCategoryId = articleData.id.startsWith("es/")
			? "es/software-development"
			: "en/software-development";
		const fallbackCategory = await getEntry("categories", fallbackCategoryId);
		if (!fallbackCategory) {
			throw new Error(
				`Category not found for notion article: ${articleData.id}`,
			);
		}
		return buildNotionArticle(
			articleData,
			author,
			fallbackCategory,
			tagEntries,
		);
	}

	return buildNotionArticle(articleData, author, category, tagEntries);
}

/**
 * Converts an array of Notion article collection entries to an array of Article objects.
 *
 * @param articles - Array of collection entries of type "notionArticles"
 * @returns Promise containing an array of mapped Article objects
 */
export async function toNotionArticles(
	articles: CollectionEntry<"notionArticles">[],
): Promise<Article[]> {
	if (articles.length === 0) {
		return [];
	}
	const refs = await loadContentReferenceMaps();
	return mapEntriesSafe(
		articles,
		async (entry) => mapNotionArticleWithMaps(entry, refs),
		"notion article",
	);
}
