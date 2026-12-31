import { type CollectionEntry, getCollection } from "astro:content";

export interface ContentReferenceMaps {
	authors: Map<string, CollectionEntry<"authors">>;
	categories: Map<string, CollectionEntry<"categories">>;
	tags: Map<string, CollectionEntry<"tags">>;
}

let buildCacheOverride: boolean | undefined;
let cachedReferenceMapsPromise: Promise<ContentReferenceMaps> | null = null;

/**
 * Determines whether build-scoped memoization is enabled.
 * Enabled during production static builds (`import.meta.env.PROD` and not dev/test),
 * unless explicitly overridden in unit tests.
 */
export const isBuildCacheEnabled = (): boolean => {
	if (buildCacheOverride !== undefined) {
		return buildCacheOverride;
	}
	return (
		Boolean(import.meta.env.PROD) &&
		!import.meta.env.DEV &&
		import.meta.env.MODE !== "test"
	);
};

/**
 * Allows unit tests to explicitly enable or disable build-scoped caching.
 * Pass `undefined` to restore default environment-based detection.
 */
export const setBuildCacheEnabledForTest = (
	enabled: boolean | undefined,
): void => {
	buildCacheOverride = enabled;
};

/**
 * Resets the cached reference lookup maps.
 */
export const resetContentReferenceCache = (): void => {
	cachedReferenceMapsPromise = null;
};

export const isStringReference = (value: unknown): value is string =>
	typeof value === "string" && value.trim().length > 0;

export const isObjectReference = (
	value: unknown,
): value is { collection: string; id: string } =>
	typeof value === "object" &&
	value !== null &&
	"collection" in value &&
	"id" in value &&
	typeof (value as { collection?: unknown }).collection === "string" &&
	(value as { collection: string }).collection.trim().length > 0 &&
	typeof (value as { id?: unknown }).id === "string" &&
	(value as { id: string }).id.trim().length > 0;

export const isValidReference = (
	value: unknown,
): value is string | { collection: string; id: string } =>
	isStringReference(value) || isObjectReference(value);

export const extractReferenceId = (
	value: unknown,
	expectedCollection?: string,
): string | undefined => {
	if (isStringReference(value)) {
		return value;
	}
	if (isObjectReference(value)) {
		if (expectedCollection && value.collection !== expectedCollection) {
			return undefined;
		}
		return value.id;
	}
	return undefined;
};

const fetchContentReferenceMaps = async (): Promise<ContentReferenceMaps> => {
	const [authorEntries, categoryEntries, tagEntries] = await Promise.all([
		getCollection("authors"),
		getCollection("categories"),
		getCollection("tags"),
	]);

	return {
		authors: new Map(authorEntries.map((entry) => [entry.id, entry])),
		categories: new Map(categoryEntries.map((entry) => [entry.id, entry])),
		tags: new Map(tagEntries.map((entry) => [entry.id, entry])),
	};
};

/**
 * Loads `authors`, `categories`, and `tags` collections in parallel and indexes
 * them in `Map` instances keyed by entry ID. Memoized during production builds.
 */
export const loadContentReferenceMaps = (): Promise<ContentReferenceMaps> => {
	if (!isBuildCacheEnabled()) {
		return fetchContentReferenceMaps();
	}

	if (!cachedReferenceMapsPromise) {
		cachedReferenceMapsPromise = fetchContentReferenceMaps().catch((error) => {
			cachedReferenceMapsPromise = null;
			throw error;
		});
	}

	return cachedReferenceMapsPromise;
};
