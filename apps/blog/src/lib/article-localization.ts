import type Article from "@/core/article/article.model";
import type { Lang } from "@/i18n";

export type LocalizedArticlePath = {
	params: { lang: string; id: string };
	props: {
		post: Article;
		usedLangs: Lang[];
	};
};

export const buildLocalizedArticlePaths = (
	posts: Article[],
	routeLocales: readonly Lang[],
): LocalizedArticlePath[] => {
	const paths: LocalizedArticlePath[] = [];

	for (const post of posts) {
		const [articleLocale, ...id] = post.id.split("/");
		const locale = routeLocales.find(
			(routeLocale) => routeLocale === articleLocale,
		);
		const idPath = id.join("/");
		if (!idPath) {
			continue;
		}

		if (!locale) {
			continue;
		}

		paths.push({
			params: { lang: locale, id: idPath },
			props: { post, usedLangs: [locale] },
		});
	}

	return paths;
};
