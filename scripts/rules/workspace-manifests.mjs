import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

export function getWorkspaceManifestPaths(rootDirectory) {
	const manifests = [path.join(rootDirectory, "package.json")];

	for (const workspaceDirectory of ["apps", "packages"]) {
		const absoluteWorkspaceDirectory = path.join(
			rootDirectory,
			workspaceDirectory,
		);
		const packages = readdirSync(absoluteWorkspaceDirectory, {
			withFileTypes: true,
		})
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name)
			.sort();

		for (const packageName of packages) {
			manifests.push(
				path.join(absoluteWorkspaceDirectory, packageName, "package.json"),
			);
		}
	}

	return manifests.filter((manifestPath) => existsSync(manifestPath));
}
