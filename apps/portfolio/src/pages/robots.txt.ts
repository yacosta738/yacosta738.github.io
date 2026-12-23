/**
 * This is an Astro API route that dynamically generates the `robots.txt` file
 * for the site. It allows all user agents to crawl the site and includes a
 * dynamic link to the sitemap index.
 */
import type { APIRoute } from "astro";
import { DEFAULT_LOCALE_SETTING, LOCALES_SETTING } from "@/i18n/locales";

const getRobotsTxt = (sitemapURL: URL) => {
	const disallowRules = Object.keys(LOCALES_SETTING)
		.map((lang) => {
			const prefix = lang === DEFAULT_LOCALE_SETTING ? "" : `/${lang}`;
			return `
Disallow: ${prefix}/category/
Disallow: ${prefix}/tag/`;
		})
		.join("");

	return `User-agent: *
Content-Signal: ai-train=no, search=yes, ai-input=no
Allow: /
${disallowRules}

Sitemap: ${sitemapURL.href}
`;
};

export const GET: APIRoute = ({ site }) => {
	const sitemapURL = new URL("sitemap-index.xml", site);
	return new Response(getRobotsTxt(sitemapURL), {
		headers: { "Content-Type": "text/plain; charset=utf-8" },
	});
};
