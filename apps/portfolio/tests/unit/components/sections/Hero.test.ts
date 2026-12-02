import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import Hero from "@/components/sections/Hero.astro";

const basics = {
	name: "Yuniel Acosta",
	label: "Software Engineer",
	image: "",
	location: {
		address: "",
		postalCode: "",
		city: "Havana",
		countryCode: "CU",
		region: "Cuba",
	},
	profiles: [],
	email: "hello@example.com",
};

test("Hero renders its motto as stable SSR text without typing delay", async () => {
	const container = await AstroContainer.create();
	const html = await container.renderToString(Hero, { props: { basics } });
	const motto =
		"If I cannot do great things, I can do small things in a great way.";
	const mottoIndex = html.indexOf(motto);

	expect(mottoIndex).toBeGreaterThan(-1);

	const paragraphStart = html.lastIndexOf("<p", mottoIndex);
	const paragraphEnd = html.indexOf("</p>", mottoIndex);
	const mottoMarkup = html.slice(paragraphStart, paragraphEnd);

	expect(mottoMarkup).not.toContain("typed-text");
	expect(mottoMarkup).not.toContain("animate-delay");
});

test("Hero exposes stable text for the decorative rotating description", async () => {
	const container = await AstroContainer.create();
	const html = await container.renderToString(Hero, { props: { basics } });

	expect(html).toMatch(
		/<span class="sr-only"[^>]*>Distributed Systems • Domain-Driven Design/,
	);
	expect(html).toMatch(
		/<span[^>]*class="[^"]*hero-typed-text[^"]*"[^>]*aria-hidden="true"/,
	);
});
