import { describe, expect, it } from "vitest";
import { findVersionMismatches } from "./check-toolchain-versions.mjs";

describe("toolchain version rules", () => {
	it("reports pnpm pins that differ from the workspace version", () => {
		const mismatches = findVersionMismatches("12.26.0", [
			{ source: "package.json", version: "12.26.0" },
			{ source: ".github/workflows/ci.yml", version: "12.21.0" },
		]);

		expect(mismatches).toEqual([
			{ source: ".github/workflows/ci.yml", version: "12.21.0" },
		]);
	});

	it("accepts matching pnpm and Biome pins", () => {
		expect(
			findVersionMismatches("12.26.0", [
				{ source: "package.json", version: "12.26.0" },
				{ source: ".github/workflows/ci.yml", version: "12.26.0" },
			]),
		).toEqual([]);
		expect(
			findVersionMismatches("2.6.11", [
				{ source: "pnpm-workspace.yaml", version: "2.6.11" },
				{ source: "biome.json", version: "2.6.11" },
			]),
		).toEqual([]);
	});

	it("reports Biome configuration that differs from the catalog", () => {
		const mismatches = findVersionMismatches("2.6.11", [
			{ source: "biome.json", version: "2.6.10" },
		]);

		expect(mismatches).toEqual([{ source: "biome.json", version: "2.6.10" }]);
	});
});
