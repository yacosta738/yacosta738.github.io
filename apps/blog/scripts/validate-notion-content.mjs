import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NOTION_VALIDATION_EXIT } from "./blog-content-plan.mjs";
import { findMissingReferences } from "./notion-content-validation.mjs";

const appRoot = resolve(process.cwd());
const snapshotPath = resolve(appRoot, ".cache", "notion-loader.json");
const dataRoot = resolve(appRoot, "../../packages/shared/src/data");

const REMOTE_NOTION_IMAGE_PATTERNS = [
	/prod-files-secure\.s3\.[a-z0-9-]+\.amazonaws\.com/i,
	/secure\.notion-static\.com/i,
];

const LOCAL_NOTION_IMAGE_PATTERN = /\/images\/notion\/[^"'\s)]+/g;
const LOCAL_NOTION_ASSET_PREFIX = "src/assets/images/notion/";

const getRenderedHtml = (entry) => {
	if (entry.rendered && typeof entry.rendered === "object") {
		const html = entry.rendered.html;
		if (typeof html === "string") {
			return html;
		}
	}

	return entry.body ?? "";
};

const readSnapshot = (filePath) => {
	const parsed = JSON.parse(readFileSync(filePath, "utf8"));

	if (!parsed || typeof parsed !== "object") {
		throw new Error(`Invalid Notion snapshot at ${filePath}: expected object`);
	}

	if (parsed.version !== 1) {
		throw new Error(
			`Invalid Notion snapshot at ${filePath}: expected version 1`,
		);
	}

	if (!Array.isArray(parsed.entries)) {
		throw new Error(
			`Invalid Notion snapshot at ${filePath}: expected entries array`,
		);
	}

	return parsed;
};

const assertNoRemoteNotionImages = (entries) => {
	for (const entry of entries) {
		if (
			typeof entry?.data?.cover === "string" &&
			REMOTE_NOTION_IMAGE_PATTERNS.some((pattern) =>
				pattern.test(entry.data.cover),
			)
		) {
			throw new Error(
				`Remote Notion image URL detected in cover for article ${entry.id}`,
			);
		}

		const html = getRenderedHtml(entry);
		if (REMOTE_NOTION_IMAGE_PATTERNS.some((pattern) => pattern.test(html))) {
			throw new Error(
				`Remote Notion image URL detected in rendered content for article ${entry.id}`,
			);
		}
	}
};

const collectLocalNotionAssetPaths = (entries) => {
	const assetPaths = new Set();

	for (const entry of entries) {
		if (
			typeof entry?.data?.cover === "string" &&
			(entry.data.cover.startsWith("/images/notion/") ||
				entry.data.cover.startsWith(LOCAL_NOTION_ASSET_PREFIX))
		) {
			assetPaths.add(entry.data.cover);
		}

		for (const match of getRenderedHtml(entry).matchAll(
			LOCAL_NOTION_IMAGE_PATTERN,
		)) {
			assetPaths.add(match[0]);
		}
	}

	return [...assetPaths];
};

const COLLECTIONS = [
	{ collection: "tags", extension: ".md" },
	{ collection: "categories", extension: ".md" },
	{ collection: "authors", extension: ".json" },
];

const listCollectionIds = () => {
	const ids = new Set();

	for (const { collection, extension } of COLLECTIONS) {
		const collectionDir = resolve(dataRoot, collection);

		let locales = [];
		try {
			locales = readdirSync(collectionDir, { withFileTypes: true });
		} catch {
			continue;
		}

		for (const locale of locales) {
			if (!locale.isDirectory()) {
				continue;
			}

			for (const file of readdirSync(resolve(collectionDir, locale.name))) {
				if (!file.endsWith(extension)) {
					continue;
				}

				ids.add(
					`${collection}/${locale.name}/${file.slice(0, -extension.length)}`,
				);
			}
		}
	}

	return ids;
};

const assertReferencesResolve = (entries) => {
	const missing = findMissingReferences(entries, listCollectionIds());

	if (missing.length === 0) {
		return;
	}

	const details = missing
		.slice(0, 20)
		.map(
			(reference) =>
				`${reference.collection}/${reference.id} (referenced by ${reference.entryId})`,
		)
		.join(", ");

	const advice = [];
	if (missing.some(({ collection }) => collection !== "authors")) {
		advice.push(
			'Run "pnpm --filter=blog notion:sync-taxonomy" for missing tags and categories.',
		);
	}
	if (missing.some(({ collection }) => collection === "authors")) {
		advice.push(
			"Restore the missing author JSON file or correct the author reference in Notion.",
		);
	}

	throw new Error(
		`Missing local collection entries for ${missing.length} Notion reference(s): ${details}. ` +
			advice.join(" "),
	);
};

const run = async () => {
	if (!existsSync(snapshotPath)) {
		console.log(
			"[notion:validate] no cache file found (may be rate limited or first build) — skipping validation",
		);
		return;
	}

	const snapshot = readSnapshot(snapshotPath);
	assertNoRemoteNotionImages(snapshot.entries);

	for (const assetPath of collectLocalNotionAssetPaths(snapshot.entries)) {
		const absolutePath = assetPath.startsWith(LOCAL_NOTION_ASSET_PREFIX)
			? resolve(appRoot, assetPath)
			: resolve(appRoot, "public", `.${assetPath}`);
		if (!existsSync(absolutePath)) {
			throw new Error(`Missing local Notion asset: ${assetPath}`);
		}
	}

	try {
		assertReferencesResolve(snapshot.entries);
	} catch (error) {
		console.error("[notion:validate] failed", error);
		process.exitCode = NOTION_VALIDATION_EXIT.REFERENCES;
		return;
	}

	console.log(
		`[notion:validate] validated ${snapshot.entries.length} entries from ${snapshotPath}`,
	);
};

try {
	await run();
} catch (error) {
	console.error("[notion:validate] failed", error);
	process.exitCode = NOTION_VALIDATION_EXIT.INTEGRITY;
}
