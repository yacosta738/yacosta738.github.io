import rss from "@astrojs/rss";
import { getArticles } from "@blog/core/article";
import { DEFAULT_LOCALE } from "@blog/i18n";
import { getBlogPostUrl } from "@blog/lib/blog-post.utils";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/configs/site.consts";

export async function GET(context) {
	const locale = DEFAULT_LOCALE;
	const localeTitle =
		typeof SITE_TITLE === "string" ? SITE_TITLE : SITE_TITLE[locale];
	const localeDescription =
		typeof SITE_DESCRIPTION === "string"
			? SITE_DESCRIPTION
			: SITE_DESCRIPTION[locale];
	const posts = await getArticles({ lang: locale });

	return rss({
		title: localeTitle,
		description: localeDescription,
		site: context.site,
		items: posts.map((post) => ({
			title: post.title,
			pubDate: post.date,
			description: post.description,
			link: getBlogPostUrl(post, locale),
		})),
		customData: `<language>${locale}</language>`,
		stylesheet: "/rss/styles.xsl",
	});
}
