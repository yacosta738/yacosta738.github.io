import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import HeaderProgressBar from "./HeaderProgressBar.astro";

const baseProps = {
	title: "Reading progress test",
	description: "",
	url: "https://example.test/article/",
	tags: [],
	minutesRead: "3 min",
};

test("renders a native determinate progress bar in the existing toolbar track", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(HeaderProgressBar, {
		props: baseProps,
	});

	expect(result).toMatch(/<progress\b[^>]*id="progress-indicator"/);
	expect(result).toContain('max="100"');
	expect(result).toContain('value="0"');
	expect(result).toContain('class="absolute left-0 bottom-0 w-full h-1"');
});

test("starts collapsed with inert and hidden visibility to prevent off-screen focus", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(HeaderProgressBar, {
		props: baseProps,
	});

	expect(result).toMatch(/<div\b[^>]*id="progress-bar"[^>]*\binert\b/);
	expect(result).toMatch(/<div\b[^>]*id="progress-bar"[^>]*\binvisible\b/);
});

test("uses high-contrast light text classes for title and reading time over the dark toolbar", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(HeaderProgressBar, {
		props: baseProps,
	});

	const titleMatch = result.match(
		/<span\b[^>]*>\s*Reading progress test\s*<\/span>/,
	);
	expect(titleMatch?.[0]).toContain("text-[#f8fafc]");
	expect(titleMatch?.[0]).not.toContain("text-foreground");
	expect(result).toContain("text-[#e2e8f0]");
	expect(result).toContain("dark:text-[#e2e8f0]");
});

test("renders localized data-progress-label and aria-label for English and Spanish locales", async () => {
	const container = await AstroContainer.create();

	const enResult = await container.renderToString(HeaderProgressBar, {
		props: baseProps,
		request: new Request("https://example.test/article/"),
	});

	expect(enResult).toContain('data-progress-label="Reading progress"');
	expect(enResult).toContain('aria-label="Reading progress: 0%"');

	const esResult = await container.renderToString(HeaderProgressBar, {
		props: {
			...baseProps,
			url: "https://example.test/es/article/",
		},
		request: new Request("https://example.test/es/article/"),
	});

	expect(esResult).toContain('data-progress-label="Progreso de lectura"');
	expect(esResult).toContain('aria-label="Progreso de lectura: 0%"');
});
