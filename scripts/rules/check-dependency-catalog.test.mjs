import { describe, expect, it } from "vitest";
import { findDependencyCatalogViolations } from "./check-dependency-catalog.mjs";

describe("dependency catalog rule", () => {
	it("reports registry dependencies with direct version ranges", () => {
		const violations = findDependencyCatalogViolations(
			{
				dependencies: { "new-library": "^1.2.3" },
			},
			"apps/example/package.json",
		);

		expect(violations).toEqual([
			{
				filePath: "apps/example/package.json",
				section: "dependencies",
				name: "new-library",
				specifier: "^1.2.3",
			},
		]);
	});

	it("accepts default and named catalogs plus workspace links", () => {
		const violations = findDependencyCatalogViolations(
			{
				dependencies: {
					astro: "catalog:peer",
					"@portfolio/shared": "workspace:*",
				},
				devDependencies: { vitest: "catalog:" },
				optionalDependencies: { optional: "catalog:optional" },
				peerDependencies: { typescript: "catalog:types" },
			},
			"packages/example/package.json",
		);

		expect(violations).toEqual([]);
	});

	it("ignores non-dependency version fields", () => {
		const violations = findDependencyCatalogViolations(
			{
				packageManager: "pnpm@12.26.0",
				engines: { node: ">=26.14.0" },
				scripts: { test: "vitest run" },
			},
			"package.json",
		);

		expect(violations).toEqual([]);
	});
});
