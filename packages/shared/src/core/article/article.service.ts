/**
 * Service layer for managing Article-related operations
 * @module ArticleService
 */

import { getCollection } from "astro:content";
import type { Lang } from "@/i18n";
import {
	type BaseContentCriteria,
	createContentEntryFilter,
	type FilterableContentData,
	type FilterableContentEntry,
} from "../content-filter";
import {
	isBuildCacheEnabled,
	resetContentReferenceCache,
} from "../content-references";
import type { ArticleCriteria } from "./article.criteria";
import {
	toArticles,
	toExternalArticles,
	toNotionArticles,
} from "./article.mapper";
import type Article from "./article.model";

let cachedRegularArticlesPromise: Promise<Article[]> | null = null;
let cachedNotionArticlesPromise: Promise<Article[]> | null = null;
let cachedExternalAsArticlesPromise: Promise<Article[]> | null = null;
let cachedPublishedArticlesPromise: Promise<Article[]> | null = null;
let cachedAllArticlesWithDraftsPromise: Promise<Article[]> | null = null;
let cachedPublishedIncludingExternalPromise: Promise<Article[]> | null = null;
let cachedAllIncludingExternalWithDraftsPromise: Promise<Article[]> | null =
	null;

const cacheResetListeners = new Set<() => void>();

export const registerArticleCacheResetListener = (
	listener: () => void,
): void => {
	cacheResetListeners.add(listener);
};

/**
 * Resets all memoized article service caches (and reference/sidebar caches)
 * so unit tests can isolate state cleanly between test cases.
 */
export function resetArticleServiceCache(): void {
	cachedRegularArticlesPromise = null;
	cachedNotionArticlesPromise = null;
	cachedExternalAsArticlesPromise = null;
	cachedPublishedArticlesPromise = null;
	cachedAllArticlesWithDraftsPromise = null;
	cachedPublishedIncludingExternalPromise = null;
	cachedAllIncludingExternalWithDraftsPromise = null;
	resetContentReferenceCache();
	for (const listener of cacheResetListeners) {
		listener();
	}
}

const toFilterableEntry = (article: Article): FilterableContentEntry => {
	if (article.entry) {
		return {
			id: article.entry.id,
			data: article.entry.data as FilterableContentData,
		};
	}

	return {
		id: article.id,
		data: {
			draft: article.draft,
			author: article.author,
			tags: article.tags,
			category: article.category,
			featured: article.featured,
		},
	};
};

const toBaseCriteria = (
	criteria: ArticleCriteria | undefined,
): BaseContentCriteria | undefined => {
	if (criteria === undefined) {
		return undefined;
	}

	return {
		lang: criteria.lang,
		includeDrafts: criteria.includeDrafts,
		author: criteria.author,
		tags: criteria.tags,
		category: criteria.category,
	};
};

const createArticleFilter = (
	criteria: ArticleCriteria | undefined,
	options: { includeFeatured: boolean },
) => {
	return createContentEntryFilter(toBaseCriteria(criteria), {
		applyFeaturedFilter: options.includeFeatured,
		featured: criteria?.featured,
	});
};

const getSortDate = (article: Article): Date => {
	if (article.date) {
		return article.date;
	}

	if (article.lastModified) {
		return article.lastModified;
	}

	return new Date(0);
};

const sortArticles = (articles: Article[]): Article[] => {
	return articles.toSorted(
		(a, b) => getSortDate(b).valueOf() - getSortDate(a).valueOf(),
	);
};

const mergeArticles = (
	primary: Article[],
	secondary: Article[],
	context: string,
): Article[] => {
	const seen = new Set(primary.map((article) => article.id));
	const merged = [...primary];

	for (const article of secondary) {
		if (seen.has(article.id)) {
			console.warn(
				`Duplicate article id detected (${context}): ${article.id}. Keeping primary entry.`,
			);
			continue;
		}
		seen.add(article.id);
		merged.push(article);
	}

	return merged;
};

const deduplicateArticles = (articles: Article[]): Article[] => {
	const seen = new Set<string>();
	return articles.filter((article) => {
		if (seen.has(article.id)) {
			return false;
		}
		seen.add(article.id);
		return true;
	});
};

// Notion loader is enabled by default. Set NOTION_LOADER=0 to disable.
const shouldLoadNotion = (): boolean => import.meta.env.NOTION_LOADER !== "0";

const getNotionArticlesCollection = async (
	filter?: ReturnType<typeof createArticleFilter>,
) => {
	if (!shouldLoadNotion()) {
		return [];
	}

	try {
		return filter
			? await getCollection("notionArticles", filter)
			: await getCollection("notionArticles");
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		if (
			/collection "notionArticles" does not exist or is empty/i.test(message)
		) {
			return [];
		}
		throw error;
	}
};

const getCachedRegularArticles = (): Promise<Article[]> => {
	if (!cachedRegularArticlesPromise) {
		cachedRegularArticlesPromise = getCollection("articles")
			.then(toArticles)
			.catch((error) => {
				cachedRegularArticlesPromise = null;
				throw error;
			});
	}
	return cachedRegularArticlesPromise;
};

const getCachedNotionArticles = (): Promise<Article[]> => {
	if (!cachedNotionArticlesPromise) {
		cachedNotionArticlesPromise = getNotionArticlesCollection()
			.then(toNotionArticles)
			.catch((error) => {
				cachedNotionArticlesPromise = null;
				throw error;
			});
	}
	return cachedNotionArticlesPromise;
};

const getCachedExternalAsArticles = (): Promise<Article[]> => {
	if (!cachedExternalAsArticlesPromise) {
		cachedExternalAsArticlesPromise = getCollection("externalArticles")
			.then(toExternalArticles)
			.catch((error) => {
				cachedExternalAsArticlesPromise = null;
				throw error;
			});
	}
	return cachedExternalAsArticlesPromise;
};

const isPublishedEntry = (article: Article): boolean =>
	!toFilterableEntry(article).data.draft;

const getCachedMergedArticles = (
	includeDrafts: boolean,
): Promise<Article[]> => {
	if (includeDrafts) {
		if (!cachedAllArticlesWithDraftsPromise) {
			cachedAllArticlesWithDraftsPromise = Promise.all([
				getCachedRegularArticles(),
				getCachedNotionArticles(),
			])
				.then(([regular, notion]) =>
					sortArticles(
						mergeArticles(regular, notion, "articles/notionArticles"),
					),
				)
				.catch((error) => {
					cachedAllArticlesWithDraftsPromise = null;
					throw error;
				});
		}
		return cachedAllArticlesWithDraftsPromise;
	}

	if (!cachedPublishedArticlesPromise) {
		cachedPublishedArticlesPromise = Promise.all([
			getCachedRegularArticles(),
			getCachedNotionArticles(),
		])
			.then(([regular, notion]) =>
				sortArticles(
					mergeArticles(
						regular.filter(isPublishedEntry),
						notion.filter(isPublishedEntry),
						"articles/notionArticles",
					),
				),
			)
			.catch((error) => {
				cachedPublishedArticlesPromise = null;
				throw error;
			});
	}
	return cachedPublishedArticlesPromise;
};

const getCachedAllIncludingExternal = (
	includeDrafts: boolean,
): Promise<Article[]> => {
	if (includeDrafts) {
		if (!cachedAllIncludingExternalWithDraftsPromise) {
			cachedAllIncludingExternalWithDraftsPromise = Promise.all([
				getCachedMergedArticles(true),
				getCachedExternalAsArticles(),
			])
				.then(([merged, external]) =>
					sortArticles(deduplicateArticles([...merged, ...external])),
				)
				.catch((error) => {
					cachedAllIncludingExternalWithDraftsPromise = null;
					throw error;
				});
		}
		return cachedAllIncludingExternalWithDraftsPromise;
	}

	if (!cachedPublishedIncludingExternalPromise) {
		cachedPublishedIncludingExternalPromise = Promise.all([
			getCachedMergedArticles(false),
			getCachedExternalAsArticles(),
		])
			.then(([merged, external]) =>
				sortArticles(
					deduplicateArticles([
						...merged,
						...external.filter(isPublishedEntry),
					]),
				),
			)
			.catch((error) => {
				cachedPublishedIncludingExternalPromise = null;
				throw error;
			});
	}
	return cachedPublishedIncludingExternalPromise;
};

/**
 * Retrieves articles from the content collection with filtering options
 * @async
 * @param {ArticleCriteria} criteria - Criteria for filtering articles
 * @returns {Promise<Article[]>} A promise that resolves to an array of filtered Article objects
 */
export async function getArticles(
	criteria?: ArticleCriteria,
): Promise<Article[]> {
	const filter = createArticleFilter(criteria, { includeFeatured: true });

	if (isBuildCacheEnabled()) {
		const includeDrafts = criteria?.includeDrafts ?? false;
		const cached = await getCachedMergedArticles(includeDrafts);
		return cached.filter((article) => filter(toFilterableEntry(article)));
	}

	const [articles, notionArticles] = await Promise.all([
		getCollection("articles", filter),
		getNotionArticlesCollection(filter),
	]);

	const [mappedArticles, mappedNotion] = await Promise.all([
		toArticles(articles),
		toNotionArticles(notionArticles),
	]);
	const combined = mergeArticles(
		mappedArticles,
		mappedNotion,
		"articles/notionArticles",
	);

	return sortArticles(combined);
}

/**
 * @deprecated Use getArticles({ lang }) instead
 */
export async function fetchPublishedArticles(lang: Lang): Promise<Article[]> {
	return getArticles({ lang });
}

/**
 * Retrieves a specific article by its ID
 * @async
 * @param {string} id - The unique identifier of the article to retrieve
 * @returns {Promise<Article | undefined>} A promise that resolves to either an Article object if found, or undefined if not found
 */
export async function getArticleById(id: string): Promise<Article | undefined> {
	const articles = await getArticles();
	return articles.find((article) => article.id === id);
}

/**
 * Checks if article exist based on given criteria
 * @async
 * @param {ArticleCriteria} criteria - Criteria for filtering article
 * @returns {Promise<boolean>} A promise that resolves to true if article exist, false otherwise
 */
export async function hasArticles(
	criteria?: ArticleCriteria,
): Promise<boolean> {
	const articles = await getArticles(criteria);
	return articles.length > 0;
}

export async function getArticlesByAuthor(
	authorName: string,
	criteria?: ArticleCriteria,
): Promise<Article[]> {
	const articles = await getArticles(criteria);
	return articles.filter((article) => article.author.name === authorName);
}

/**
 * Retrieves all articles including both regular and external articles
 * @async
 * @param {ArticleCriteria} criteria - Criteria for filtering articles
 * @returns {Promise<Article[]>} A promise that resolves to an array of combined Article objects
 */
export async function getAllArticlesIncludingExternal(
	criteria?: ArticleCriteria,
): Promise<Article[]> {
	const regularFilter = createArticleFilter(criteria, {
		includeFeatured: true,
	});
	const externalFilter = createArticleFilter(criteria, {
		includeFeatured: false,
	});

	if (isBuildCacheEnabled()) {
		const includeDrafts = criteria?.includeDrafts ?? false;
		if (criteria?.featured === undefined) {
			const cached = await getCachedAllIncludingExternal(includeDrafts);
			return cached.filter((article) =>
				regularFilter(toFilterableEntry(article)),
			);
		}

		const [merged, external] = await Promise.all([
			getCachedMergedArticles(includeDrafts),
			getCachedExternalAsArticles(),
		]);
		const filteredMerged = merged.filter((article) =>
			regularFilter(toFilterableEntry(article)),
		);
		const filteredExternal = external.filter((article) =>
			externalFilter(toFilterableEntry(article)),
		);
		return sortArticles(
			deduplicateArticles([...filteredMerged, ...filteredExternal]),
		);
	}

	const [regularArticles, notionArticles, externalArticles] = await Promise.all(
		[
			getCollection("articles", regularFilter),
			getNotionArticlesCollection(regularFilter),
			getCollection("externalArticles", externalFilter),
		],
	);

	// Combine and map both collections
	const [mappedRegular, mappedNotion, mappedExternal] = await Promise.all([
		toArticles(regularArticles),
		toNotionArticles(notionArticles),
		toExternalArticles(externalArticles),
	]);
	const merged = mergeArticles(
		mappedRegular,
		mappedNotion,
		"articles/notionArticles",
	);
	const combined = deduplicateArticles([...merged, ...mappedExternal]);

	return sortArticles(combined);
}
