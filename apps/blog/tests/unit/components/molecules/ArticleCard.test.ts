import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import ArticleCard from "@/components/molecules/ArticleCard.astro";

test("external article card announces external destination in its accessible name", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(ArticleCard, {
		props: {
			title: "Why use Linux in software development?",
			description: "External article",
			url: "https://binarycoffee.dev/post/linux-in-software-development",
			"data-external": "true",
		},
	});

	expect(result).toContain("External site");
});

test("local ImageMetadata cover emits responsive widths, sizes, and intrinsic dimensions", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(ArticleCard, {
		props: {
			title: "Local optimized cover",
			description: "Article with ImageMetadata cover",
			url: "/2026/12/05/local-cover/",
			loading: "eager",
			fetchpriority: "high",
			image: {
				src: "/_astro/cover.png",
				width: 1200,
				height: 675,
				format: "png",
			},
		},
	});

	expect(result).toContain('width="1200"');
	expect(result).toContain('height="675"');
	expect(result).toContain(
		'srcset="/_astro/cover.png 360w, /_astro/cover.png 640w, /_astro/cover.png 960w"',
	);
	expect(result).toContain(
		'sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw"',
	);
	expect(result).toContain('loading="eager"');
	expect(result).toContain('fetchpriority="high"');
});

test("string cover resolves intrinsic width and height for public and same-origin URLs", async () => {
	const container = await AstroContainer.create();
	const sameOriginUrl =
		"https://blog.yunielacosta.com/images/notion/4cc6f8ea-7093-4b89-9325-0b59f9f6173d/f0703ebe-642b-4e80-959c-e86b1571eecb.gif";
	const result = await container.renderToString(ArticleCard, {
		props: {
			title: "Animated Notion GIF cover",
			description: "Article with public GIF cover",
			url: "/2026/12/05/gif-cover/",
			image: sameOriginUrl,
		},
	});

	expect(result).toContain(`src="${sameOriginUrl}"`);
	expect(result).toMatch(/width="\d+"/);
	expect(result).toMatch(/height="\d+"/);
});

test("empty string cover does not render an img element", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(ArticleCard, {
		props: {
			title: "Empty cover",
			description: "Article with empty string cover",
			url: "/2026/12/05/empty-cover/",
			image: "",
		},
	});

	expect(result).not.toContain("<img");
});
