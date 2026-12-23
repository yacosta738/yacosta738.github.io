import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const components = ["portfolio", "blog", "api"];
const sharedFiles = new Set([
	"package.json",
	"pnpm-lock.yaml",
	"pnpm-workspace.yaml",
	".npmrc",
	".node-version",
	".nvmrc",
	"tsconfig.json",
	"scripts/verify-workspace-lockfiles.mjs",
	"biome.json",
	"lighthouserc.cjs",
	".github/workflows/deploy-production.yml",
]);

export function affectedComponents(paths) {
	const selected = new Set();
	for (const file of paths) {
		if (
			sharedFiles.has(file) ||
			file.startsWith("packages/shared/") ||
			file.startsWith(".github/actions/") ||
			file.startsWith("scripts/deploy/")
		) {
			return [...components];
		}
		if (file.startsWith("packages/notion-astro-loader/")) selected.add("blog");
		for (const component of components) {
			if (file.startsWith(`apps/${component}/`)) selected.add(component);
		}
	}
	return components.filter((component) => selected.has(component));
}

export function selectComponents({
	mode,
	target,
	paths = [],
	baselineAvailable = true,
}) {
	if (mode === "manual") {
		if (target === "all") return [...components];
		if (!components.includes(target))
			throw new Error("Invalid production target");
		return [target];
	}
	if (mode !== "push") throw new Error("Invalid production trigger");
	return baselineAvailable ? affectedComponents(paths) : [...components];
}

function run() {
	const [mode, target, baseline, head] = process.argv.slice(2);
	let paths = [];
	let baselineAvailable = false;
	if (mode === "push" && baseline) {
		if (
			!/^[a-f0-9]{40}$/.test(baseline) ||
			!/^[a-f0-9]{40}$/.test(head ?? "")
		) {
			throw new Error("Invalid deployment revision");
		}
		try {
			execFileSync("git", ["merge-base", "--is-ancestor", baseline, head], {
				stdio: "ignore",
			});
			// Reconcile every main transition, even when later commits undo a
			// partially published change. Merge diffs compare against prior main.
			paths = execFileSync(
				"git",
				[
					"log",
					"--first-parent",
					"--diff-merges=first-parent",
					"--format=",
					"--no-renames",
					"--name-only",
					"-z",
					`${baseline}..${head}`,
				],
				{
					encoding: "utf8",
					maxBuffer: 32 * 1024 * 1024,
				},
			)
				.split("\0")
				.filter(Boolean);
			baselineAvailable = true;
		} catch (error) {
			// A missing/non-ancestor baseline cannot safely prove what was skipped.
			if (error.status !== 1 && error.status !== 128) throw error;
		}
	}
	const selected = selectComponents({ mode, target, paths, baselineAvailable });
	const lines = [
		...components.map(
			(component) => `${component}=${selected.includes(component)}`,
		),
		`any=${selected.length > 0}`,
		`targets=${selected.join(",")}`,
	];
	process.stdout.write(`${lines.join("\n")}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	run();
