import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = fileURLToPath(
	new URL("../../../scripts/validate-notion-content.mjs", import.meta.url),
);

function validate(data: Record<string, unknown>) {
	const root = mkdtempSync(join(tmpdir(), "notion-validator-"));
	const app = join(root, "apps", "blog");
	try {
		mkdirSync(join(app, ".cache"), { recursive: true });
		writeFileSync(
			join(app, ".cache", "notion-loader.json"),
			JSON.stringify({ version: 1, entries: [{ id: "es/post", data }] }),
		);
		return spawnSync(process.execPath, [script], {
			cwd: app,
			encoding: "utf8",
		});
	} finally {
		rmSync(root, { force: true, recursive: true });
	}
}

describe("Notion snapshot validator CLI", () => {
	it("gives author-specific recovery steps for a missing author", () => {
		const result = validate({ author: "es/missing-author" });
		expect(result.status).toBe(1);
		expect(result.stderr).toContain("Restore the missing author JSON file");
		expect(result.stderr).not.toContain("notion:sync-taxonomy");
	});

	it("treats a missing image as an integrity failure even with missing metadata", () => {
		const result = validate({
			author: "es/missing-author",
			cover: "/images/notion/missing.webp",
		});
		expect(result.status).toBe(2);
		expect(result.stderr).toContain("Missing local Notion asset");
	});

	it("treats a missing Astro asset cover as an integrity failure", () => {
		const result = validate({
			author: "es/missing-author",
			cover: "src/assets/images/notion/missing.png",
		});
		expect(result.status).toBe(2);
		expect(result.stderr).toContain(
			"Missing local Notion asset: src/assets/images/notion/missing.png",
		);
	});
});
