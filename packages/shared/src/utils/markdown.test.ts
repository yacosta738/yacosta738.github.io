import type { Element, Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import { describe, expect, it } from "vitest";
import {
	lazyImagesRehypePlugin,
	readingTimeRemarkPlugin,
	responsiveTablesRehypePlugin,
	sanitizeHtmlRehypePlugin,
} from "./markdown";

describe("readingTimeRemarkPlugin", () => {
	const plugin = readingTimeRemarkPlugin();

	it("should calculate reading time and set frontmatter fields", () => {
		const tree: MdastRoot = {
			type: "root",
			children: [{ type: "text", value: "word ".repeat(200) }],
		};
		const file = { data: { astro: { frontmatter: {} } } };

		plugin(tree, file as never);

		const fm = file.data.astro.frontmatter as Record<string, unknown>;
		expect(fm.readingTime).toBeDefined();
		expect(typeof fm.readingTime).toBe("number");
		expect(fm.readingTime).toBeGreaterThanOrEqual(1);
		expect(fm.readingTimeText).toBeDefined();
		expect(typeof fm.readingTimeText).toBe("string");
		expect(fm.minutesRead).toBeDefined();
		// minutesRead should not end with " read"
		expect((fm.minutesRead as string).endsWith(" read")).toBe(false);
	});

	it("should set readingTime to 1 for very short content", () => {
		const tree: MdastRoot = {
			type: "root",
			children: [{ type: "text", value: "hello" }],
		};
		const file = { data: { astro: { frontmatter: {} } } };

		plugin(tree, file as never);

		const fm = file.data.astro.frontmatter as Record<string, unknown>;
		expect(fm.readingTime).toBe(1);
	});

	it("should not throw when frontmatter is missing (no astro property)", () => {
		const tree: MdastRoot = { type: "root", children: [] };
		const file = { data: {} };

		expect(() => plugin(tree, file as never)).not.toThrow();
	});

	it("should not throw when astro.frontmatter is undefined", () => {
		const tree: MdastRoot = { type: "root", children: [] };
		const file = { data: { astro: {} } };

		expect(() => plugin(tree, file as never)).not.toThrow();
	});

	it("should handle empty tree", () => {
		const tree: MdastRoot = { type: "root", children: [] };
		const file = { data: { astro: { frontmatter: {} } } };

		plugin(tree, file as never);

		const fm = file.data.astro.frontmatter as Record<string, unknown>;
		// Math.ceil(0) = 0 for empty content
		expect(fm.readingTime).toBe(0);
	});
});

describe("responsiveTablesRehypePlugin", () => {
	const plugin = responsiveTablesRehypePlugin();

	it("should wrap table elements in a scrollable div", () => {
		const table: Element = {
			type: "element",
			tagName: "table",
			properties: {},
			children: [],
		};
		const tree: HastRoot = { type: "root", children: [table] };

		plugin(tree);

		const wrapper = tree.children[0] as Element;
		expect(wrapper.tagName).toBe("div");
		expect(wrapper.properties?.style).toBe("overflow:auto");
		expect(wrapper.children).toHaveLength(1);
		expect((wrapper.children[0] as Element).tagName).toBe("table");
	});

	it("should not wrap non-table elements", () => {
		const paragraph: Element = {
			type: "element",
			tagName: "p",
			properties: {},
			children: [],
		};
		const tree: HastRoot = { type: "root", children: [paragraph] };

		plugin(tree);

		expect((tree.children[0] as Element).tagName).toBe("p");
	});

	it("should handle mixed children with multiple tables", () => {
		const p: Element = {
			type: "element",
			tagName: "p",
			properties: {},
			children: [],
		};
		const table1: Element = {
			type: "element",
			tagName: "table",
			properties: {},
			children: [],
		};
		const table2: Element = {
			type: "element",
			tagName: "table",
			properties: {},
			children: [],
		};
		const tree: HastRoot = { type: "root", children: [p, table1, table2] };

		plugin(tree);

		// p stays as-is
		expect((tree.children[0] as Element).tagName).toBe("p");
		// table1 wrapped in div
		expect((tree.children[1] as Element).tagName).toBe("div");
		// table2 also wrapped in div
		expect((tree.children[2] as Element).tagName).toBe("div");
		expect(tree.children.length).toBe(3);
	});

	it("should handle tree with no children", () => {
		const tree = { type: "root", children: undefined } as unknown as HastRoot;
		expect(() => plugin(tree)).not.toThrow();
	});

	it("should skip non-element children (text nodes)", () => {
		const tree: HastRoot = {
			type: "root",
			children: [{ type: "text", value: "hello" }],
		};

		plugin(tree);

		expect(tree.children[0].type).toBe("text");
	});
});

describe("lazyImagesRehypePlugin", () => {
	const plugin = lazyImagesRehypePlugin();

	it("should add loading=lazy and decoding=async to img elements", () => {
		const img: Element = {
			type: "element",
			tagName: "img",
			properties: { src: "test.png" },
			children: [],
		};
		const tree: HastRoot = { type: "root", children: [img] };

		plugin(tree);

		expect(img.properties?.loading).toBe("lazy");
		expect(img.properties?.decoding).toBe("async");
	});

	it("should initialize properties if they are undefined", () => {
		const img: Element = {
			type: "element",
			tagName: "img",
			properties: undefined as never,
			children: [],
		};
		const tree: HastRoot = {
			type: "root",
			children: [
				{
					type: "element",
					tagName: "div",
					properties: {},
					children: [img],
				},
			],
		};

		plugin(tree);

		expect(img.properties).toBeDefined();
		expect(img.properties?.loading).toBe("lazy");
	});

	it("should not modify non-img elements", () => {
		const div: Element = {
			type: "element",
			tagName: "div",
			properties: {},
			children: [],
		};
		const tree: HastRoot = { type: "root", children: [div] };

		plugin(tree);

		expect(div.properties?.loading).toBeUndefined();
	});

	it("should handle deeply nested img elements", () => {
		const img: Element = {
			type: "element",
			tagName: "img",
			properties: { src: "deep.png" },
			children: [],
		};
		const tree: HastRoot = {
			type: "root",
			children: [
				{
					type: "element",
					tagName: "div",
					properties: {},
					children: [
						{
							type: "element",
							tagName: "p",
							properties: {},
							children: [img],
						},
					],
				},
			],
		};

		plugin(tree);

		expect(img.properties?.loading).toBe("lazy");
		expect(img.properties?.decoding).toBe("async");
	});

	it("should handle tree with no children", () => {
		const tree = { type: "root", children: undefined } as unknown as HastRoot;
		expect(() => plugin(tree)).not.toThrow();
	});
});

describe("sanitizeHtmlRehypePlugin", () => {
	const plugin = sanitizeHtmlRehypePlugin();

	it("removes event handlers and preserves safe URL attributes", () => {
		const anchor: Element = {
			type: "element",
			tagName: "a",
			properties: {
				onerror: "alert(1)",
				onClick: "alert(2)",
				href: "https://example.com/article",
			},
			children: [],
		};
		const tree: HastRoot = { type: "root", children: [anchor] };

		plugin(tree);

		const sanitized = tree.children[0] as Element;
		expect(sanitized.properties).not.toHaveProperty("onerror");
		expect(sanitized.properties).not.toHaveProperty("onClick");
		expect(sanitized.properties?.href).toBe("https://example.com/article");
	});

	it("handles elements without properties", () => {
		const element: Element = {
			type: "element",
			tagName: "a",
			properties: undefined as never,
			children: [],
		};
		const tree: HastRoot = { type: "root", children: [element] };

		expect(() => plugin(tree)).not.toThrow();
		const sanitized = tree.children[0] as Element;
		expect(sanitized.tagName).toBe("a");
	});

	it.each([
		["href", "javascript:alert(1)"],
		["href", "java\tscript:void(0)"],
		["href", " \n\rjavascript:void(0)"],
		["href", "\x00\x0bjavascript:alert(1)"],
		["href", "java\x7fscript:alert(1)"],
		["href", "data:text/html,<script>alert(1)</script>"],
		["href", "vbscript:alert(1)"],
		["src", "data:image/svg+xml,<svg></svg>"],
		["action", "vbscript:alert(1)"],
		["xLinkHref", "javascript:alert(1)"],
	])("removes dangerous %s URLs (%s)", (attribute, value) => {
		const element: Element = {
			type: "element",
			tagName: "a",
			properties: { [attribute]: value } as Element["properties"],
			children: [],
		};
		const tree: HastRoot = { type: "root", children: [element] };

		plugin(tree);

		const sanitized = tree.children[0] as Element;
		expect(sanitized.properties).not.toHaveProperty(attribute);
	});

	it("preserves safe http, https, mailto, and relative URLs", () => {
		const tree: HastRoot = {
			type: "root",
			children: [
				{
					type: "element",
					tagName: "a",
					properties: {
						href: "mailto:hello@example.com",
						rel: ["noopener", "noreferrer"],
						target: "_blank",
					},
					children: [],
				},
				{
					type: "element",
					tagName: "img",
					properties: {
						src: "/images/post.png",
						alt: "Post",
						loading: "lazy",
						decoding: "async",
					},
					children: [],
				},
			],
		};

		plugin(tree);

		const link = tree.children[0] as Element;
		const image = tree.children[1] as Element;
		expect(link.properties?.href).toBe("mailto:hello@example.com");
		expect(link.properties?.target).toBe("_blank");
		expect(image.properties?.src).toBe("/images/post.png");
		expect(image.properties?.loading).toBe("lazy");
		expect(image.properties?.decoding).toBe("async");
	});

	it("strips dangerous elements completely", () => {
		const tree: HastRoot = {
			type: "root",
			children: [
				{
					type: "element",
					tagName: "script",
					properties: {},
					children: [{ type: "text", value: "alert(1)" }],
				},
				{
					type: "element",
					tagName: "object",
					properties: { data: "data:text/html,inert-marker" },
					children: [],
				},
				{
					type: "element",
					tagName: "embed",
					properties: { src: "https://example.com/plugin.swf" },
					children: [],
				},
				{
					type: "element",
					tagName: "base",
					properties: { href: "https://evil.example/" },
					children: [],
				},
				{
					type: "element",
					tagName: "meta",
					properties: {
						httpEquiv: "refresh",
						content: "0;url=javascript:alert(1)",
					},
					children: [],
				},
				{
					type: "element",
					tagName: "form",
					properties: { action: "https://evil.example/" },
					children: [],
				},
				{
					type: "element",
					tagName: "style",
					properties: {},
					children: [{ type: "text", value: "body { display: none; }" }],
				},
				{
					type: "element",
					tagName: "p",
					properties: {},
					children: [{ type: "text", value: "Safe paragraph" }],
				},
			],
		};

		plugin(tree);

		expect(tree.children).toHaveLength(1);
		expect((tree.children[0] as Element).tagName).toBe("p");
	});

	it("strips srcdoc on iframe while keeping explicit safe iframe attributes", () => {
		const tree: HastRoot = {
			type: "root",
			children: [
				{
					type: "element",
					tagName: "iframe",
					properties: {
						src: "https://www.youtube.com/embed/abc123",
						srcdoc: "<script>inert-marker</script>",
						title: "Demo video",
						width: "560",
						height: "315",
						allow: "accelerometer; autoplay",
						allowFullScreen: true,
						loading: "lazy",
						onload: "alert(1)",
					},
					children: [],
				},
			],
		};

		plugin(tree);

		const iframe = tree.children[0] as Element;
		expect(iframe.tagName).toBe("iframe");
		expect(iframe.properties?.src).toBe("https://www.youtube.com/embed/abc123");
		expect(iframe.properties?.title).toBe("Demo video");
		expect(iframe.properties?.width).toBe("560");
		expect(iframe.properties?.height).toBe("315");
		expect(iframe.properties?.allow).toBe("accelerometer; autoplay");
		expect(iframe.properties?.allowFullScreen).toBe(true);
		expect(iframe.properties?.loading).toBe("lazy");
		expect(iframe.properties).not.toHaveProperty("srcdoc");
		expect(iframe.properties).not.toHaveProperty("onload");
	});

	it("strips formaction, data, and poster attributes", () => {
		const tree: HastRoot = {
			type: "root",
			children: [
				{
					type: "element",
					tagName: "button",
					properties: { formaction: "javascript:void(0)" },
					children: [{ type: "text", value: "Click" }],
				},
				{
					type: "element",
					tagName: "video",
					properties: {
						src: "https://cdn.example.com/clip.mp4",
						controls: true,
						poster: "javascript:alert(1)",
					},
					children: [],
				},
			],
		};

		plugin(tree);

		const serialized = JSON.stringify(tree);
		expect(serialized).not.toContain("formaction");
		expect(serialized).not.toContain("poster");
		const video = tree.children.find(
			(node): node is Element =>
				node.type === "element" && node.tagName === "video",
		);
		expect(video?.properties?.src).toBe("https://cdn.example.com/clip.mp4");
		expect(video?.properties?.controls).toBe(true);
	});

	it("preserves KaTeX math markup, code syntax classes, callout classes, and heading ids", () => {
		const tree: HastRoot = {
			type: "root",
			children: [
				{
					type: "element",
					tagName: "h2",
					properties: { id: "intro-heading" },
					children: [{ type: "text", value: "Intro" }],
				},
				{
					type: "element",
					tagName: "aside",
					properties: { className: ["notion-callout", "callout"] },
					children: [],
				},
				{
					type: "element",
					tagName: "pre",
					properties: {},
					children: [
						{
							type: "element",
							tagName: "code",
							properties: { className: ["language-ts"] },
							children: [{ type: "text", value: "const x = 1;" }],
						},
					],
				},
				{
					type: "element",
					tagName: "span",
					properties: { className: ["katex"] },
					children: [
						{
							type: "element",
							tagName: "span",
							properties: { className: ["katex-mathml"] },
							children: [
								{
									type: "element",
									tagName: "math",
									properties: {
										xmlns: "http://www.w3.org/1998/Math/MathML",
									},
									children: [
										{
											type: "element",
											tagName: "semantics",
											properties: {},
											children: [
												{
													type: "element",
													tagName: "mrow",
													properties: {},
													children: [
														{
															type: "element",
															tagName: "mi",
															properties: {},
															children: [{ type: "text", value: "E" }],
														},
													],
												},
												{
													type: "element",
													tagName: "annotation",
													properties: { encoding: "application/x-tex" },
													children: [{ type: "text", value: "E=mc^2" }],
												},
											],
										},
									],
								},
							],
						},
						{
							type: "element",
							tagName: "span",
							properties: {
								className: ["katex-html"],
								ariaHidden: "true",
								style: "height:0.6833em;",
							},
							children: [],
						},
					],
				},
			],
		};

		plugin(tree);

		const heading = tree.children[0] as Element;
		const callout = tree.children[1] as Element;
		const pre = tree.children[2] as Element;
		const code = pre.children[0] as Element;
		const katex = tree.children[3] as Element;
		const katexHtml = katex.children[1] as Element;

		expect(heading.properties?.id).toBe("intro-heading");
		expect(callout.properties?.className).toEqual([
			"notion-callout",
			"callout",
		]);
		expect(code.properties?.className).toEqual(["language-ts"]);
		expect(katex.properties?.className).toEqual(["katex"]);
		expect(katexHtml.properties?.ariaHidden).toBe("true");
		expect(katexHtml.properties?.style).toBe("height:0.6833em;");
	});

	it("strips unsafe CSS values in span style attributes", () => {
		const tree: HastRoot = {
			type: "root",
			children: [
				{
					type: "element",
					tagName: "span",
					properties: {
						style: "background:url(javascript:alert(1))",
					},
					children: [],
				},
			],
		};

		plugin(tree);

		const span = tree.children[0] as Element;
		expect(span.properties).not.toHaveProperty("style");
	});
});
