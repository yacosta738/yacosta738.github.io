import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const rootDirectory = fileURLToPath(new URL("../../", import.meta.url));
const filePath = "scripts/rules/formatter-fixture.ts";
const nonConformingCode =
	"const message = 'hello'\r\nif (message) {\r\n  console.log(message)\r\n}\r\n";
const conformingCode =
	'const message = "hello";\nif (message) {\n\tconsole.log(message);\n}\n';

function format(source) {
	return execFileSync(
		"pnpm",
		["exec", "biome", "format", "--stdin-file-path", filePath],
		{ cwd: rootDirectory, encoding: "utf8", input: source },
	);
}

describe("Biome formatter conventions", () => {
	it("formats tabs, double quotes, semicolons, and LF line endings", () => {
		expect(format(nonConformingCode)).toBe(conformingCode);
	});

	it("leaves code that follows the documented style unchanged", () => {
		expect(format(conformingCode)).toBe(conformingCode);
	});
});
