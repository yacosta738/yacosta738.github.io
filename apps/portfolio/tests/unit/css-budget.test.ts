import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const portfolioDistDir = path.join(repoRoot, "apps/portfolio/dist");
const portfolioDistIndex = path.join(portfolioDistDir, "index.html");
const blogDistAstroDir = path.join(repoRoot, "apps/blog/dist/_astro");

const readRepoFile = (relPath: string) =>
	readFileSync(path.join(repoRoot, relPath), "utf8");

const getLinkedStylesheets = (html: string): string[] =>
	[...html.matchAll(/<link\b[^>]*>/gi)]
		.map((match) => match[0])
		.filter((tag) => /rel=["']?stylesheet["']?/i.test(tag))
		.map((tag) => tag.match(/href=["']([^"']+)["']/i)?.[1])
		.filter((href): href is string => Boolean(href));

describe("CSS layer split and font emission guardrails", () => {
	it("keeps shared base.css free of @source, typography plugin, fonts.css, and duplicate dark media queries", () => {
		const baseCss = readRepoFile("packages/shared/src/styles/base.css");

		expect(baseCss).not.toContain("@source");
		expect(baseCss).not.toContain("@tailwindcss/typography");
		expect(baseCss).not.toContain("./fonts.css");
		expect(baseCss).not.toMatch(/prefers-color-scheme\s*:\s*dark/i);
		expect(baseCss).toContain(
			"@custom-variant dark (&:where(.dark, .dark *));",
		);
	});

	it("removes unused Alkatra @font-face rules from shared fonts.css", () => {
		const fontsCss = readRepoFile("packages/shared/src/styles/fonts.css");

		expect(fontsCss).not.toMatch(/@font-face\s*\{/i);
		expect(fontsCss).not.toMatch(/alkatra-v3-latin-regular/i);
	});

	it("isolates Tailwind @source scanning per app", () => {
		const portfolioCss = readRepoFile("apps/portfolio/src/styles/global.css");
		const blogCss = readRepoFile("apps/blog/src/styles/global.css");

		expect(portfolioCss).toContain('@import "tailwindcss" source(none);');
		expect(portfolioCss).not.toContain("apps/blog");
		expect(blogCss).toContain('@import "tailwindcss" source(none);');
		expect(blogCss).not.toContain("apps/portfolio");
	});

	it("keeps #site-feedback markup and global styles out of shared Layout.astro", () => {
		const sharedLayout = readRepoFile(
			"packages/shared/src/layouts/Layout.astro",
		);

		expect(sharedLayout).not.toContain("#site-feedback");
		expect(sharedLayout).not.toContain("margindrop");
	});

	it("loads typography.css only in Page.astro and blog Article.astro", () => {
		const typographyCss = readRepoFile(
			"packages/shared/src/styles/typography.css",
		);
		const pageLayout = readRepoFile("packages/shared/src/layouts/Page.astro");
		const blogArticleLayout = readRepoFile(
			"apps/blog/src/layouts/Article.astro",
		);

		expect(typographyCss).toContain('@plugin "@tailwindcss/typography";');
		expect(pageLayout).toContain("@/styles/typography.css");
		expect(blogArticleLayout).toContain("@/styles/typography.css");
	});
});

describe.runIf(existsSync(portfolioDistIndex))(
	"portfolio built CSS budget and asset emissions",
	() => {
		it("emits zero Alkatra font files into dist/_astro/", () => {
			const portfolioAstroFiles = readdirSync(
				path.join(portfolioDistDir, "_astro"),
			);
			expect(
				portfolioAstroFiles.filter((file) =>
					file.toLowerCase().includes("alkatra"),
				),
			).toEqual([]);

			if (existsSync(blogDistAstroDir)) {
				const blogAstroFiles = readdirSync(blogDistAstroDir);
				expect(
					blogAstroFiles.filter((file) =>
						file.toLowerCase().includes("alkatra"),
					),
				).toEqual([]);
			}
		});

		it("excludes .prose, #site-feedback, and prefers-color-scheme: dark from portfolio homepage CSS and enforces gzip budget", () => {
			const html = readFileSync(portfolioDistIndex, "utf8");
			const hrefs = getLinkedStylesheets(html);
			expect(hrefs.length).toBeGreaterThan(0);

			let totalGzipBytes = 0;
			let combinedCss = "";

			for (const href of hrefs) {
				const cssPath = path.join(portfolioDistDir, href.replace(/^\//, ""));
				const buf = readFileSync(cssPath);
				totalGzipBytes += gzipSync(buf).length;
				combinedCss += `${buf.toString("utf8")}\n`;
			}

			// Enforce significant reduction from 29,435 B gzipped baseline.
			expect(totalGzipBytes).toBeLessThanOrEqual(22000);
			expect(combinedCss).not.toMatch(/(?<![a-zA-Z0-9_-])\.prose\b/);
			expect(combinedCss).not.toContain("#site-feedback");
			expect(combinedCss).not.toMatch(/prefers-color-scheme\s*:\s*dark/i);
		});
	},
);
