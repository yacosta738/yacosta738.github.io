import type { Root } from "hast";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";
import { stripLocalePrefix } from "../../../../packages/shared/src/i18n/path.ts";
import { getLegacyDestination } from "../../functions/_legacy-paths";

interface Options {
	siteUrl?: string;
}

const canonicalizeHref = (href: string, siteOrigin: string): string => {
	if (!href.startsWith("/") && !/^[a-z][a-z\d+.-]*:/i.test(href)) {
		return href;
	}

	let url: URL;
	try {
		url = new URL(href, siteOrigin);
	} catch {
		return href;
	}

	if (url.origin !== siteOrigin) return href;

	const pathname =
		getLegacyDestination(url.pathname) ?? stripLocalePrefix(url.pathname);
	return pathname === url.pathname
		? href
		: `${pathname}${url.search}${url.hash}`;
};

export function canonicalBlogLinksRehypePlugin({
	siteUrl,
}: Options = {}): Plugin<[], Root> {
	const siteOrigin = new URL(siteUrl ?? "https://blog.invalid").origin;

	return () =>
		(tree: Root): void => {
			visit(tree, "element", (node) => {
				if (node.tagName !== "a" || typeof node.properties.href !== "string") {
					return;
				}

				node.properties.href = canonicalizeHref(
					node.properties.href,
					siteOrigin,
				);
			});
		};
}

export function canonicalizeBlogLinksInHtml(
	html: string,
	{ siteUrl }: Options = {},
): string {
	const siteOrigin = new URL(siteUrl ?? "https://blog.invalid").origin;

	return html.replace(/<a\b[^>]*>/gi, (anchor) =>
		anchor.replace(
			/(\s+href\s*=\s*)(["'])(.*?)\2/i,
			(_match, prefix: string, quote: string, href: string) =>
				`${prefix}${quote}${canonicalizeHref(href, siteOrigin)}${quote}`,
		),
	);
}
