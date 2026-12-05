import PostTag from "@blog/components/atoms/PostTag.astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";

const mockTag = {
	id: "en/tags/astro",
	slug: "astro",
	title: "Astro",
};

test("PostTag renders with default props", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(PostTag, {
		props: {
			tag: mockTag,
			currentLocale: "en",
		},
	});

	expect(result).toContain("Astro");
	expect(result).toContain('href="/tag/astro/"');
	expect(result).not.toContain("post.aria.tag");
});

test("PostTag uses the canonical route without a locale prefix", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(PostTag, {
		props: {
			tag: mockTag,
			currentLocale: "es",
		},
	});

	expect(result).toContain("Astro");
	expect(result).toContain('href="/tag/astro/"');
	expect(result).not.toContain("post.aria.tag");
});
