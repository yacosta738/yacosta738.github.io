import type { Element, Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import { toString as mdastToString } from "mdast-util-to-string";
import getReadingTime from "reading-time";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";
import type { VFile } from "vfile";

export type RemarkPlugin = Plugin<[], MdastRoot>;
export type RehypePlugin = Plugin<[], HastRoot>;

type AstroFrontmatter = Record<string, unknown> & {
	readingTime?: number;
	readingTimeText?: string;
	minutesRead?: string;
};

type AstroVFile = VFile & {
	data: VFile["data"] & {
		astro?: {
			frontmatter?: AstroFrontmatter;
		};
	};
};

export const readingTimeRemarkPlugin: RemarkPlugin = () => {
	return (tree: MdastRoot, file: VFile) => {
		const textOnPage = mdastToString(tree);
		const readingTime = getReadingTime(textOnPage);

		// readingTime.minutes -> numeric minutes (float)
		// readingTime.text -> friendly string like "3 min read"
		const { data } = file as AstroVFile;
		const frontmatter = data.astro?.frontmatter;
		if (frontmatter) {
			// numeric rounded minutes
			frontmatter.readingTime = Math.ceil(readingTime.minutes);
			// friendly text (e.g. "3 min read")
			frontmatter.readingTimeText = readingTime.text;
			// store minutesRead as in the other implementation (without the " read" suffix)
			frontmatter.minutesRead = readingTime.text.replace(/\s?read$/i, "");
		}
	};
};

export const responsiveTablesRehypePlugin: RehypePlugin = () => {
	return (tree: HastRoot) => {
		const { children } = tree;
		if (!children) return;

		for (let i = 0; i < children.length; i++) {
			const child = children[i];
			if (child?.type !== "element" || child.tagName !== "table") {
				continue;
			}

			const tableElement = child;
			const wrapper: Element = {
				type: "element",
				tagName: "div",
				properties: { style: "overflow:auto" },
				children: [tableElement],
			};

			children[i] = wrapper;
		}
	};
};

export const lazyImagesRehypePlugin: RehypePlugin = () => {
	return (tree: HastRoot) => {
		if (!tree.children) {
			return;
		}

		visit(tree, "element", (node: Element) => {
			if (node.tagName === "img") {
				node.properties = node.properties ?? {};
				node.properties.loading = "lazy";
				node.properties.decoding = "async";
			}
		});
	};
};

/**
 * Rehype plugin that sanitizes HTML generated from Notion content.
 * Removes dangerous event handler attributes and javascript: URLs
 * as defense-in-depth against compromised Notion content.
 */
export const sanitizeHtmlRehypePlugin: RehypePlugin = () => {
	return (tree: HastRoot) => {
		visit(tree, "element", (node: Element) => {
			if (!node.properties) return;

			const props = node.properties as Record<string, unknown>;

			// Remove event handler attributes (on*)
			for (const key of Object.keys(props)) {
				if (key.toLowerCase().startsWith("on")) {
					delete props[key];
				}
			}

			// Sanitize dangerous URL attributes
			const dangerousSchemes = ["javascript:", "data:", "vbscript:"];
			const urlAttributes = [
				"href",
				"src",
				"action",
				"xlink:href",
				"xLinkHref",
			];
			for (const attr of urlAttributes) {
				const value = props[attr];
				if (typeof value === "string") {
					const normalized = value.trim().toLowerCase();
					if (
						dangerousSchemes.some((scheme) => normalized.startsWith(scheme))
					) {
						delete props[attr];
					}
				}
			}
		});
	};
};
