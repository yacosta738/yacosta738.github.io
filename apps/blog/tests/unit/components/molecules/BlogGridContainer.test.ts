import BlogGridContainer from "@blog/components/molecules/BlogGridContainer.astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import type Article from "@/core/article/article.model";

const makeArticle = (index: number): Article => ({
	id: `en/post-${index}`,
	title: `Post ${index}`,
	description: `Description ${index}`,
	author: { name: "Test Author", email: "" } as Article["author"],
	cover: `https://example.com/post-${index}.jpg`,
	tags: [],
	draft: false,
	body: "<p>Content</p>",
	date: new Date(`2026-01-${String(index + 1).padStart(2, "0")}`),
	category: { name: "General", slug: "general" } as Article["category"],
	featured: false,
});

const renderImages = async (props: Record<string, unknown> = {}) => {
	const container = await AstroContainer.create();
	const html = await container.renderToString(BlogGridContainer, {
		props: {
			posts: Array.from({ length: 7 }, (_, index) => makeArticle(index)),
			...props,
		},
	});
	return Array.from(html.matchAll(/<img\b[^>]*>/g), ([image]) => image);
};

test("eager-loads only the first article image by default", async () => {
	const imageTags = await renderImages();

	expect(imageTags).toHaveLength(7);
	expect(imageTags[0]).toContain('loading="eager"');
	expect(
		imageTags.slice(1).every((image) => image.includes('loading="lazy"')),
	).toBe(true);
});

test("lazy-loads all grid images when the first image is not eager", async () => {
	const imageTags = await renderImages({ eagerFirstImage: false });

	expect(imageTags.every((image) => image.includes('loading="lazy"'))).toBe(
		true,
	);
});

test("keeps the prioritized image eager when the first image is not eager", async () => {
	const imageTags = await renderImages({
		eagerFirstImage: false,
		prioritizeFirstImage: true,
	});

	expect(imageTags[0]).toContain('loading="eager"');
	expect(imageTags[0]).toContain('fetchpriority="high"');
	expect(
		imageTags.slice(1).every((image) => image.includes('loading="lazy"')),
	).toBe(true);
});

test("keeps all featured articles when there are fewer large positions", async () => {
	const posts = Array.from({ length: 7 }, (_, index) => ({
		...makeArticle(index),
		featured: true,
	}));
	const imageTags = await renderImages({ posts });

	expect(imageTags).toHaveLength(posts.length);
	for (const post of posts) {
		expect(imageTags.some((tag) => tag.includes(String(post.cover)))).toBe(
			true,
		);
	}
});
