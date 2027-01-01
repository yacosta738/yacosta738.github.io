/**
 * Service layer for managing ExternalArticle-related operations
 * @module ExternalArticleService
 */

import { getCollection } from "astro:content";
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
import type { ExternalArticleCriteria } from "./external-article.criteria";
import { toExternalArticles } from "./external-article.mapper";
import type ExternalArticle from "./external-article.model";

let cachedExternalArticlesPromise: Promise<ExternalArticle[]> | null = null;

/**
 * Resets memoized external article service state (and reference maps cache)
 * so unit tests can isolate state cleanly between test cases.
 */
export function resetExternalArticleServiceCache(): void {
	cachedExternalArticlesPromise = null;
	resetContentReferenceCache();
}

const toFilterableExternalEntry = (
	article: ExternalArticle,
): FilterableContentEntry => {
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
		},
	};
};

const toBaseCriteria = (
	criteria: ExternalArticleCriteria | undefined,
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

const createExternalArticleFilter = (
	criteria: ExternalArticleCriteria | undefined,
) => {
	return createContentEntryFilter(toBaseCriteria(criteria), {
		applyFeaturedFilter: false,
	});
};

const getCachedExternalArticles = (): Promise<ExternalArticle[]> => {
	if (!cachedExternalArticlesPromise) {
		cachedExternalArticlesPromise = getCollection("externalArticles")
			.then(toExternalArticles)
			.catch((error) => {
				cachedExternalArticlesPromise = null;
				throw error;
			});
	}
	return cachedExternalArticlesPromise;
};

/**
 * Retrieves external articles from the content collection with filtering options
 * @async
 * @param {ExternalArticleCriteria} criteria - Criteria for filtering external articles
 * @returns {Promise<ExternalArticle[]>} A promise that resolves to an array of filtered ExternalArticle objects
 */
export async function getExternalArticles(
	criteria?: ExternalArticleCriteria,
): Promise<ExternalArticle[]> {
	const filter = createExternalArticleFilter(criteria);

	if (isBuildCacheEnabled()) {
		const cached = await getCachedExternalArticles();
		return cached.filter((article) =>
			filter(toFilterableExternalEntry(article)),
		);
	}

	const externalArticles = await getCollection("externalArticles", filter);

	return toExternalArticles(externalArticles);
}

/**
 * Retrieves a specific external article by its ID
 * @async
 * @param {string} id - The unique identifier of the external article to retrieve
 * @returns {Promise<ExternalArticle | undefined>} A promise that resolves to either an ExternalArticle object if found, or undefined if not found
 */
export async function getExternalArticleById(
	id: string,
): Promise<ExternalArticle | undefined> {
	const externalArticles = await getExternalArticles();
	return externalArticles.find((externalArticle) => externalArticle.id === id);
}

/**
 * Checks if external articles exist based on given criteria
 * @async
 * @param {ExternalArticleCriteria} criteria - Criteria for filtering external articles
 * @returns {Promise<boolean>} A promise that resolves to true if external articles exist, false otherwise
 */
export async function hasExternalArticles(
	criteria?: ExternalArticleCriteria,
): Promise<boolean> {
	const externalArticles = await getExternalArticles(criteria);
	return externalArticles.length > 0;
}
