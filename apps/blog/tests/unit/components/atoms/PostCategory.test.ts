import PostCategory from "@blog/components/atoms/PostCategory.astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";

const mockCategory = {
	id: "en/categories/technology",
	slug: "technology",
	title: "Technology",
};

test("PostCategory renders with default props", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(PostCategory, {
		props: {
			category: mockCategory,
			currentLocale: "en",
		},
	});

	expect(result).toContain("Technology");
	expect(result).toContain('href="/category/technology/"');
	expect(result).not.toContain("post.aria.category");
});

test("PostCategory uses the canonical route without a locale prefix", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(PostCategory, {
		props: {
			category: mockCategory,
			currentLocale: "es",
		},
	});

	expect(result).toContain("Technology");
	expect(result).toContain('href="/category/technology/"');
	expect(result).not.toContain("post.aria.category");
});
