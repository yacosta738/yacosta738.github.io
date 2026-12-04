import rss from "@astrojs/rss";
import { getArticles } from "@blog/core/article";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/configs/site.consts";
import { localeParams } from "@/i18n";
import { getBlogPostUrl } from "@/lib/blog-post.utils";

export const getStaticPaths = () =>
	localeParams.filter(({ params }) => params.lang === "es");

export async function GET(context) {
	const locale = context.params.lang;

	const localeTitle =
		typeof SITE_TITLE === "string" ? SITE_TITLE : SITE_TITLE[locale];
	const localeDescription =
		typeof SITE_DESCRIPTION === "string"
			? SITE_DESCRIPTION
			: SITE_DESCRIPTION[locale];

	const posts = await getArticles({ lang: locale });
	const items = posts.map((post) => ({
		title: post.title,
		pubDate: post.date,
		description: post.description,
		link: getBlogPostUrl(post, locale),
	}));

	return rss({
		title: localeTitle,
		description: localeDescription,
		site: context.site,
		items,
		customData: `<language>${locale}</language>`,
		stylesheet: "/rss/styles.xsl",
	});
}
