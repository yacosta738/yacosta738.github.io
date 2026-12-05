import {
	getArticles as getSharedArticles,
	getAllArticlesIncludingExternal as getSharedArticlesIncludingExternal,
} from "../../../../../packages/shared/src/core/article";
import type { ArticleCriteria } from "../../../../../packages/shared/src/core/article/article.criteria";

export * from "../../../../../packages/shared/src/core/article";

const withBlogLocale = (criteria?: ArticleCriteria): ArticleCriteria => ({
	...criteria,
	lang: "es",
});

export const getArticles = (criteria?: ArticleCriteria) =>
	getSharedArticles(withBlogLocale(criteria));

export const getAllArticlesIncludingExternal = (criteria?: ArticleCriteria) =>
	getSharedArticlesIncludingExternal(withBlogLocale(criteria));
