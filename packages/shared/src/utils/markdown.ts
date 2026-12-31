import type { Element, Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import { toString as mdastToString } from "mdast-util-to-string";
import getReadingTime from "reading-time";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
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

const DISALLOWED_GLOBAL_ATTRIBUTES = new Set([
	"accept",
	"acceptCharset",
	"action",
	"encType",
	"method",
]);

const NOTION_EXTRA_TAG_NAMES = [
	"aside",
	"audio",
	"figcaption",
	"figure",
	"iframe",
	"mark",
	"section",
	"source",
	"u",
	"video",
];

const KATEX_TAG_NAMES = [
	"annotation",
	"line",
	"math",
	"menclose",
	"mfrac",
	"mi",
	"mmultiscripts",
	"mn",
	"mo",
	"mover",
	"mpadded",
	"mprescripts",
	"mroot",
	"mrow",
	"mspace",
	"msqrt",
	"mstyle",
	"msub",
	"msubsup",
	"msup",
	"mtable",
	"mtd",
	"mtext",
	"mtr",
	"munder",
	"munderover",
	"none",
	"path",
	"semantics",
	"svg",
];

const SAFE_KATEX_STYLE_PATTERN = /^[a-z0-9\s:.;,%#+-]+$/i;
const SAFE_GLOBAL_ATTRIBUTES = (defaultSchema.attributes?.["*"] ?? []).filter(
	(attr) => typeof attr !== "string" || !DISALLOWED_GLOBAL_ATTRIBUTES.has(attr),
);

const ALLOWED_URL_PROTOCOLS: Record<string, readonly string[]> = {
	cite: ["http", "https"],
	href: ["http", "https", "mailto"],
	src: ["http", "https"],
};

const URL_SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/i;

const stripControlAndWhitespace = (value: string): string => {
	let result = "";
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code <= 0x20 || code === 0x7f) {
			continue;
		}
		const ch = value[i] ?? "";
		if (/\s/.test(ch)) {
			continue;
		}
		result += ch;
	}
	return result;
};

const isAllowedUrlValue = (
	value: string,
	allowedProtocols: readonly string[],
): boolean => {
	const cleaned = stripControlAndWhitespace(value);
	if (cleaned.length === 0) {
		return true;
	}
	const schemeMatch = URL_SCHEME_PATTERN.exec(cleaned);
	if (!schemeMatch) {
		return true;
	}
	const protocol = schemeMatch[1]?.toLowerCase();
	return protocol !== undefined && allowedProtocols.includes(protocol);
};

export const NOTION_HTML_SANITIZE_SCHEMA: Parameters<typeof rehypeSanitize>[0] =
	{
		...defaultSchema,
		clobber: [],
		clobberPrefix: "",
		strip: [
			...(defaultSchema.strip ?? []),
			"base",
			"embed",
			"meta",
			"object",
			"style",
		],
		tagNames: Array.from(
			new Set([
				...(defaultSchema.tagNames ?? []),
				...NOTION_EXTRA_TAG_NAMES,
				...KATEX_TAG_NAMES,
			]),
		),
		protocols: {
			cite: ["http", "https"],
			href: ["http", "https", "mailto"],
			src: ["http", "https"],
		},
		attributes: {
			...defaultSchema.attributes,
			"*": [...SAFE_GLOBAL_ATTRIBUTES, "ariaHidden", "className"],
			a: [...(defaultSchema.attributes?.a ?? []), "rel", "target", "title"],
			audio: ["controls", "loop", "muted", "preload", "src"],
			iframe: [
				"allow",
				"allowFullScreen",
				"className",
				"height",
				"loading",
				"src",
				"title",
				"width",
			],
			img: [
				...(defaultSchema.attributes?.img ?? []),
				"alt",
				"dataCaption",
				"decoding",
				"height",
				"loading",
				"title",
				"width",
			],
			source: ["src", "type"],
			span: [["style", SAFE_KATEX_STYLE_PATTERN]],
			video: [
				"controls",
				"height",
				"loop",
				"muted",
				"playsInline",
				"preload",
				"src",
				"width",
			],
			annotation: ["encoding"],
			line: ["stroke", "strokeWidth", "x1", "x2", "y1", "y2"],
			math: ["display", "xmlns"],
			menclose: ["notation"],
			mi: ["mathvariant"],
			mn: ["mathvariant"],
			mo: [
				"accent",
				"fence",
				"lspace",
				"mathvariant",
				"rspace",
				"separator",
				"stretchy",
			],
			mpadded: ["depth", "height", "voffset", "width"],
			mspace: ["depth", "height", "width"],
			mstyle: ["displaystyle", "mathvariant", "scriptlevel"],
			mtable: ["columnalign", "columnspacing", "rowspacing"],
			mtd: ["columnalign"],
			path: ["d", "fill", "stroke", "strokeWidth"],
			svg: ["height", "preserveAspectRatio", "viewBox", "width", "xmlns"],
		},
	};

const sanitizeHastTree = rehypeSanitize(NOTION_HTML_SANITIZE_SCHEMA);

/**
 * Rehype plugin that sanitizes HTML generated from Notion content using an
 * explicit allowlist schema via rehype-sanitize.
 */
export const sanitizeHtmlRehypePlugin: RehypePlugin = () => {
	return (tree: HastRoot) => {
		if (!tree.children) {
			return tree;
		}

		// Strip ASCII control characters and whitespace before protocol checks
		// so obfuscated schemes like "java\tscript:" are always removed.
		visit(tree, "element", (node: Element) => {
			if (!node.properties) return;
			const props = node.properties as Record<string, unknown>;
			for (const [attr, allowedProtocols] of Object.entries(
				ALLOWED_URL_PROTOCOLS,
			)) {
				const value = props[attr];
				if (
					typeof value === "string" &&
					!isAllowedUrlValue(value, allowedProtocols)
				) {
					delete props[attr];
				}
			}
		});

		const sanitized = sanitizeHastTree(tree) as HastRoot;
		tree.children = sanitized.children;
		return tree;
	};
};
