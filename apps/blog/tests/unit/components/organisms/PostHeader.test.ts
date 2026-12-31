import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import PostHeader from "@/components/organisms/PostHeader.astro";
import type Article from "@/core/article/article.model";

const post: Article = {
	id: "en/articles/cors",
	title: "Understanding CORS in Web Development",
	description: "This article explains CORS.",
	author: {
		id: "en/authors/yuniel-acosta-perez",
		slug: "yuniel-acosta-perez",
		name: "Yuniel Acosta Pérez",
		email: "yuniel@example.com",
		avatar: "/images/authors/yuniel.webp",
		bio: "Software Engineer",
		location: "Spain",
		socials: [],
	},
	tags: [{ id: "en/tags/cors", slug: "cors", title: "CORS" }],
	draft: false,
	body: "Article body content.",
	date: new Date("2023-04-03T00:00:00.000Z"),
	category: {
		id: "en/categories/web",
		slug: "web",
		title: "Web Development",
	},
	featured: false,
};

test("post header renders h1 with article title and without aria-label", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(PostHeader, {
		props: {
			post,
			readingTime: "5 min read",
		},
	});

	const headingMatch = result.match(/<h1([^>]*)>([\s\S]*?)<\/h1>/);
	expect(headingMatch).not.toBeNull();

	const [, headingAttrs, headingText] = headingMatch ?? [];
	expect(headingText?.trim()).toBe("Understanding CORS in Web Development");
	expect(headingAttrs).not.toContain("aria-label");
	expect(result).not.toContain("post.aria.title");
	expect(result).toContain("Yuniel Acosta Pérez");
	expect(result).toContain("5 min read");
});
