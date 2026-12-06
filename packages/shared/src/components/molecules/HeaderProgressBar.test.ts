import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import HeaderProgressBar from "./HeaderProgressBar.astro";

test("renders a native determinate progress bar in the existing toolbar track", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(HeaderProgressBar, {
		props: {
			title: "Reading progress test",
			description: "",
			url: "https://example.test/article/",
			tags: [],
			minutesRead: "3 min",
		},
	});

	expect(result).toMatch(/<progress\b[^>]*id="progress-indicator"/);
	expect(result).toContain('max="100"');
	expect(result).toContain('value="0"');
	expect(result).toContain('class="absolute left-0 bottom-0 w-full h-1"');
});
