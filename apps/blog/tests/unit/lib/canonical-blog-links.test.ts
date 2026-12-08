import {
	canonicalBlogLinksRehypePlugin,
	canonicalizeBlogLinksInHtml,
} from "@blog/lib/canonical-blog-links";
import type { Root } from "hast";
import { unified } from "unified";
import { describe, expect, it } from "vitest";

const siteUrl = "https://blog.example.com";

function createTree(href: string): Root {
	return {
		type: "root",
		children: [
			{
				type: "element",
				tagName: "a",
				properties: { href },
				children: [{ type: "text", value: "Artículo" }],
			},
		],
	};
}

function getLinkHref(tree: Root): string | undefined {
	const [link] = tree.children;
	return link?.type === "element" && typeof link.properties.href === "string"
		? link.properties.href
		: undefined;
}

function processTree(href: string): Root {
	const tree = createTree(href);
	const processor = unified().use(canonicalBlogLinksRehypePlugin({ siteUrl }));
	processor.runSync(tree);
	return tree;
}

describe("canonicalBlogLinksRehypePlugin", () => {
	it("normalizes cached HTML links without changing relative or external links", () => {
		const html = [
			'<a href="/es/guide/?source=cache#intro">Root-relative</a>',
			'<a href="https://blog.example.com/en/about/">Absolute</a>',
			'<a href="https://portfolio.example.com/es/about/">External</a>',
			'<a href="es/guide/">Document-relative</a>',
		].join("");

		const normalized = canonicalizeBlogLinksInHtml(html, { siteUrl });

		expect(normalized).toBe(
			[
				'<a href="/guide/?source=cache#intro">Root-relative</a>',
				'<a href="/about/">Absolute</a>',
				'<a href="https://portfolio.example.com/es/about/">External</a>',
				'<a href="es/guide/">Document-relative</a>',
			].join(""),
		);
	});

	it("removes a legacy locale prefix from a root-relative internal link", () => {
		const tree = processTree("/es/2023/02/02/singleton-pattern/");

		expect(getLinkHref(tree)).toBe("/2023/02/02/singleton-pattern/");
	});

	it("updates Spanish article aliases directly to their canonical URL", () => {
		const tree = processTree(
			"/es/blog/2023/02/02/singleton-pattern/?ref=old#example",
		);
		expect(getLinkHref(tree)).toBe(
			"/2023/02/02/singleton-pattern/?ref=old#example",
		);
	});

	it("normalizes same-origin absolute links and preserves query and hash", () => {
		const tree = processTree(
			"https://blog.example.com/en/about/?source=article#contact",
		);

		expect(getLinkHref(tree)).toBe("/about/?source=article#contact");
	});

	it("preserves document-relative links", () => {
		const href = "es/guide/";
		const tree = processTree(href);

		expect(getLinkHref(tree)).toBe(href);
	});

	it("preserves links to other origins", () => {
		const href = "https://portfolio.example.com/es/about/";
		const tree = processTree(href);

		expect(getLinkHref(tree)).toBe(href);
	});

	it("leaves already canonical internal links unchanged", () => {
		const href = "/category/software/";
		const tree = processTree(href);

		expect(getLinkHref(tree)).toBe(href);
	});
});
