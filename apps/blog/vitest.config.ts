/// <reference types="vitest/config" />

import path from "node:path";
import { getViteConfig } from "astro/config";

export default getViteConfig({
	define: { "import.meta.env.BLOG_SPANISH_EDITION": "true" },
	resolve: {
		alias: [
			{
				find: /^\.\.\/generated\/_csp-hashes\.generated\.js$/,
				replacement: path.resolve("./tests/mocks/csp-hashes.generated.ts"),
			},
			{
				find: "@blog/",
				replacement: `${path.resolve("./src")}/`,
			},
			{ find: "@blog", replacement: path.resolve("./src") },
			{
				find: "@/",
				replacement: `${path.resolve("../../packages/shared/src")}/`,
			},
			{ find: "@", replacement: path.resolve("../../packages/shared/src") },
		],
	},
	test: {
		environment: "node",
		setupFiles: ["./tests/unit/test-setup.ts"],
		include: ["tests/unit/**/*.test.ts"],
		coverage: {
			enabled: true,
			reporter: ["text", "json", "html", "lcov"],
			include: [
				"src/**/*.ts",
				"src/**/*.js",
				"src/**/*.mjs",
				"src/**/*.astro",
				"scripts/blog-content-plan.mjs",
				"scripts/run-astro-command.mjs",
				"scripts/notion-content-validation.mjs",
				"scripts/notion-taxonomy.mjs",
				"scripts/run-notion-taxonomy-sync.mjs",
			],
			exclude: [
				"src/env.d.ts",
				// Exclude all Astro pages - they are hard to unit test
				"src/pages/**/*.astro",
				"src/layouts/**/*.astro",
				// Exclude components that require Astro context
				"src/components/**/*.astro",
				// Exclude i18n components
				"src/i18n/components/**/*.astro",
				// Exclude RSC components
				"rsc/**/*.astro",
				// Exclude test mocks
				"src/utils/test/**/*.ts",
			],
		},
		exclude: ["tests/e2e/**/*.spec.ts"],
	},
});
