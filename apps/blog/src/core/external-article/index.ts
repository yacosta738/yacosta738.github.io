import { getExternalArticles as getSharedExternalArticles } from "../../../../../packages/shared/src/core/external-article";
import type { ExternalArticleCriteria } from "../../../../../packages/shared/src/core/external-article/external-article.criteria";

export * from "../../../../../packages/shared/src/core/external-article";

export const getExternalArticles = (criteria?: ExternalArticleCriteria) =>
	getSharedExternalArticles({ ...criteria, lang: "es" });
