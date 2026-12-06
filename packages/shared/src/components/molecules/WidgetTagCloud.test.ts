import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import WidgetTagCloud from "./WidgetTagCloud.astro";

test("renders tags alphabetically without reordering the input", async () => {
	const tags = [
		{ slug: "zulu", title: "Zulu", count: 1 },
		{ slug: "alpha", title: "alpha", count: 3 },
		{ slug: "echo", title: "Echo", count: 2 },
	];
	const container = await AstroContainer.create();
	const result = await container.renderToString(WidgetTagCloud, {
		props: { tags },
	});
	const renderedTagLabels = [
		...result.matchAll(/<a\b[^>]*aria-label="([^"]+)"/g),
	].map(([, label]) => label);

	expect(renderedTagLabels).toEqual(["alpha", "Echo", "Zulu"]);
	expect(tags.map((tag) => tag.title)).toEqual(["Zulu", "alpha", "Echo"]);
});
