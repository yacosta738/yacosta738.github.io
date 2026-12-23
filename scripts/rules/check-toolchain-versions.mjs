import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getWorkspaceManifestPaths } from "./workspace-manifests.mjs";

const rootDirectory = fileURLToPath(new URL("../../", import.meta.url));

function readText(root, relativePath) {
	return readFileSync(path.join(root, relativePath), "utf8");
}

function captureVersion(text, expression, source) {
	const match = text.match(expression);
	if (!match) throw new Error(`Could not read version pin from ${source}.`);
	return match[1];
}

function getPackageManagerVersion(manifest, source) {
	return captureVersion(
		manifest.packageManager ?? "",
		/^pnpm@(\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?)$/,
		source,
	);
}

export function findVersionMismatches(expectedVersion, pins) {
	return pins.filter((pin) => pin.version !== expectedVersion);
}

export function checkToolchainVersions(root = rootDirectory) {
	const manifestPaths = getWorkspaceManifestPaths(root);
	const manifests = manifestPaths.map((manifestPath) => ({
		path: path.relative(root, manifestPath),
		manifest: JSON.parse(readFileSync(manifestPath, "utf8")),
	}));
	const rootManifest = manifests.find(
		({ path: manifestPath }) => manifestPath === "package.json",
	);
	if (!rootManifest) throw new Error("Could not find root package.json.");

	const expectedPnpm = getPackageManagerVersion(
		rootManifest.manifest,
		rootManifest.path,
	);
	const pnpmPins = manifests
		.filter(({ manifest }) => Object.hasOwn(manifest, "packageManager"))
		.map(({ path: manifestPath, manifest }) => ({
			source: `${manifestPath} packageManager`,
			version: getPackageManagerVersion(manifest, manifestPath),
		}));

	const agentInstructions = readText(root, ".agents/AGENTS.md");
	pnpmPins.push({
		source: ".agents/AGENTS.md",
		version: captureVersion(
			agentInstructions,
			/Package manager: \*\*pnpm (\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?)\*\*/,
			".agents/AGENTS.md",
		),
	});

	const setupAction = readText(root, ".github/actions/setup/action.yml");
	pnpmPins.push(
		{
			source: ".github/actions/setup/action.yml pnpm-version default",
			version: captureVersion(
				setupAction,
				/pnpm-version:\s*\n(?:[ \t]+[^\n]*\n){0,2}[ \t]+default:\s*"([^"]+)"/,
				".github/actions/setup/action.yml pnpm-version default",
			),
		},
		{
			source: ".github/actions/setup/action.yml Corepack fallback",
			version: captureVersion(
				setupAction,
				/corepack prepare "pnpm@\$\{PNPM_VERSION:-([^}]+)\}"/,
				".github/actions/setup/action.yml Corepack fallback",
			),
		},
		{
			source: ".github/workflows/ci.yml",
			version: captureVersion(
				readText(root, ".github/workflows/ci.yml"),
				/^\s*PNPM_VERSION:\s*"([^"]+)"/m,
				".github/workflows/ci.yml",
			),
		},
		{
			source: ".github/workflows/deploy-production.yml",
			version: captureVersion(
				readText(root, ".github/workflows/deploy-production.yml"),
				/^\s*PNPM_VERSION:\s*"([^"]+)"/m,
				".github/workflows/deploy-production.yml",
			),
		},
		{
			source: ".github/workflows/release.yml",
			version: captureVersion(
				readText(root, ".github/workflows/release.yml"),
				/pnpm-version:\s*"([^"]+)"/,
				".github/workflows/release.yml",
			),
		},
	);

	const pnpmMismatches = findVersionMismatches(expectedPnpm, pnpmPins);

	const workspace = readText(root, "pnpm-workspace.yaml");
	const expectedBiome = captureVersion(
		workspace,
		/^ {2}"@biomejs\/biome":\s*([^\s#]+)/m,
		"pnpm-workspace.yaml catalog",
	);
	const biomeConfig = JSON.parse(readText(root, "biome.json"));
	const biomePins = [
		{
			source: "biome.json schema",
			version: captureVersion(
				biomeConfig.$schema ?? "",
				/\/schemas\/(\d+\.\d+\.\d+)\/schema\.json$/,
				"biome.json schema",
			),
		},
		{
			source: ".github/actions/lint/action.yml",
			version: captureVersion(
				readText(root, ".github/actions/lint/action.yml"),
				/^\s+version:\s+(\d+\.\d+\.\d+)\s*$/m,
				".github/actions/lint/action.yml",
			),
		},
	];
	const biomeMismatches = findVersionMismatches(expectedBiome, biomePins);

	return {
		pnpm: { expected: expectedPnpm, mismatches: pnpmMismatches },
		biome: { expected: expectedBiome, mismatches: biomeMismatches },
	};
}

function main() {
	const results = checkToolchainVersions();
	const failures = [
		...results.pnpm.mismatches.map(
			({ source, version }) =>
				`pnpm pin in ${source} is ${version}; use ${results.pnpm.expected}. Convention: .agents/AGENTS.md`,
		),
		...results.biome.mismatches.map(
			({ source, version }) =>
				`Biome pin in ${source} is ${version}; match the workspace catalog version ${results.biome.expected}. Convention: pnpm-workspace.yaml`,
		),
	];

	if (failures.length > 0) {
		for (const failure of failures) console.error(failure);
		process.exitCode = 1;
		return;
	}

	console.log(
		`Toolchain pins agree: pnpm ${results.pnpm.expected}; Biome ${results.biome.expected}.`,
	);
}

if (
	process.argv[1] &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	main();
}
