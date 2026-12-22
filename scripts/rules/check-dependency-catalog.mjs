import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getWorkspaceManifestPaths } from "./workspace-manifests.mjs";

const rootDirectory = fileURLToPath(new URL("../../", import.meta.url));
const dependencySections = [
	"dependencies",
	"devDependencies",
	"optionalDependencies",
	"peerDependencies",
];
const allowedSpecifier =
	/^(?:catalog:(?:[A-Za-z0-9][A-Za-z0-9._-]*)?|workspace:.+)$/;

export function findDependencyCatalogViolations(manifest, filePath) {
	const violations = [];

	for (const section of dependencySections) {
		const dependencies = manifest?.[section];
		if (!dependencies || typeof dependencies !== "object") continue;

		for (const [name, specifier] of Object.entries(dependencies)) {
			if (typeof specifier === "string" && allowedSpecifier.test(specifier)) {
				continue;
			}

			violations.push({ filePath, section, name, specifier });
		}
	}

	return violations;
}

export function checkDependencyCatalogs(root = rootDirectory) {
	const violations = [];
	const manifestPaths = getWorkspaceManifestPaths(root);

	for (const manifestPath of manifestPaths) {
		const relativePath = path.relative(root, manifestPath);
		try {
			const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
			violations.push(
				...findDependencyCatalogViolations(manifest, relativePath),
			);
		} catch (error) {
			violations.push({
				filePath: relativePath,
				message: error instanceof Error ? error.message : String(error),
			});
		}
	}

	return { manifestCount: manifestPaths.length, violations };
}

function main() {
	const { manifestCount, violations } = checkDependencyCatalogs();
	if (violations.length > 0) {
		for (const violation of violations) {
			if (violation.message) {
				console.error(`${violation.filePath}: ${violation.message}`);
				continue;
			}

			console.error(
				`${violation.filePath}: ${violation.section}.${violation.name} uses ${JSON.stringify(violation.specifier)}. Use a pnpm catalog for registry dependencies or the workspace protocol for local packages. Convention: .agents/AGENTS.md`,
			);
		}
		process.exitCode = 1;
		return;
	}

	console.log(
		`Checked ${manifestCount} workspace manifests; dependency versions use pnpm catalogs or workspace links.`,
	);
}

if (
	process.argv[1] &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	main();
}
