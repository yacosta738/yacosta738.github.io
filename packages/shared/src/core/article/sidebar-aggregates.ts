import type { Lang } from "@/i18n";
import type { BlogPost } from "@/lib/blog-post.utils";
import { getCategorySlug } from "../category";
import { isBuildCacheEnabled } from "../content-references";
import { getExternalArticles } from "../external-article";
import { getTagSlug } from "../tag";
import {
	getArticles,
	registerArticleCacheResetListener,
} from "./article.service";

export interface SidebarCountItem {
	slug: string;
	title: string;
	count: number;
}

export interface SidebarAggregates {
	recentPosts: BlogPost[];
	tagList: SidebarCountItem[];
	categoryList: SidebarCountItem[];
}

const sidebarAggregatesCache = new Map<Lang, Promise<SidebarAggregates>>();

export const resetSidebarAggregatesCache = (): void => {
	sidebarAggregatesCache.clear();
};

registerArticleCacheResetListener(resetSidebarAggregatesCache);

const computeSidebarAggregates = async (
	lang: Lang,
): Promise<SidebarAggregates> => {
	const [articles, externalArticles] = await Promise.all([
		getArticles({ lang }),
		getExternalArticles({ lang }),
	]);

	const allPosts: BlogPost[] = [...articles, ...externalArticles].sort(
		(a, b) => new Date(b.date).valueOf() - new Date(a.date).valueOf(),
	);

	const tags = allPosts.reduce((acc: Map<string, SidebarCountItem>, post) => {
		if (!post.tags || post.tags.length === 0) {
			return acc;
		}
		for (const tag of post.tags) {
			const slug = getTagSlug(tag).trim();
			if (!slug) {
				continue;
			}
			const title = tag.title?.trim() || tag.id?.trim() || slug;
			const existing = acc.get(slug);
			if (existing) {
				existing.count += 1;
				continue;
			}
			acc.set(slug, { slug, title, count: 1 });
		}
		return acc;
	}, new Map<string, SidebarCountItem>());

	const tagList = Array.from(tags.values()).sort((a, b) =>
		a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
	);

	const categories = allPosts.reduce(
		(acc: Map<string, SidebarCountItem>, post) => {
			if (!post.category) {
				return acc;
			}
			const slug = getCategorySlug(post.category).trim();
			if (!slug) {
				return acc;
			}
			const title =
				post.category.title?.trim() || post.category.id?.trim() || slug;
			const existing = acc.get(slug);
			if (existing) {
				existing.count += 1;
				return acc;
			}
			acc.set(slug, { slug, title, count: 1 });
			return acc;
		},
		new Map<string, SidebarCountItem>(),
	);

	const categoryList = Array.from(categories.values());

	return {
		recentPosts: allPosts.slice(0, 5),
		tagList,
		categoryList,
	};
};

/**
 * Returns per-locale sidebar aggregates (`recentPosts`, `tagList`, `categoryList`),
 * memoized per locale during production static builds.
 */
export const getSidebarAggregates = (
	lang: Lang,
): Promise<SidebarAggregates> => {
	if (!isBuildCacheEnabled()) {
		return computeSidebarAggregates(lang);
	}

	const cached = sidebarAggregatesCache.get(lang);
	if (cached) {
		return cached;
	}

	const promise = computeSidebarAggregates(lang).catch((error) => {
		sidebarAggregatesCache.delete(lang);
		throw error;
	});
	sidebarAggregatesCache.set(lang, promise);
	return promise;
};
