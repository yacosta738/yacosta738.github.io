import type { Root } from "hast";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";
import { stripLocalePrefix } from "../../../../packages/shared/src/i18n/path.ts";

interface Options {
	siteUrl?: string;
}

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

				let url: URL;
				try {
					url = new URL(node.properties.href, siteOrigin);
				} catch {
					return;
				}

				if (url.origin !== siteOrigin) return;

				const pathname = stripLocalePrefix(url.pathname);
				if (pathname === url.pathname) return;

				node.properties.href = `${pathname}${url.search}${url.hash}`;
			});
		};
}
