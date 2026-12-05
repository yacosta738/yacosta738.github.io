/**
 * Determines the source of truth for blog content loading.
 *
 * The plan resolves which Notion source feeds the blog build. Two sources exist:
 * a local snapshot (`.cache/notion-loader.json`, git-ignored) and a live sync that
 * requires `NOTION_TOKEN` and `NOTION_DATABASE_ID`. When neither is available the
 * blog would be published without the Notion articles, so the plan reports that
 * condition either as a failure (when Notion content is required) or as a warning.
 */

export const BLOG_CONTENT_SOURCE = {
	SNAPSHOT: "snapshot",
	LIVE: "live",
	DISABLED: "disabled",
};

// Both the validation CLI and its runner use this process-level contract.
export const NOTION_VALIDATION_EXIT = { REFERENCES: 1, INTEGRITY: 2 };

const CONTENT_SOURCES = Object.values(BLOG_CONTENT_SOURCE);

export const isBlogContentSource = (value) => CONTENT_SOURCES.includes(value);

const NO_SOURCE_REQUIRED =
	"[blog:build] BLOG_REQUIRE_NOTION=1 but no Notion content source is available: " +
	"the snapshot (.cache/notion-loader.json) is missing and NOTION_TOKEN/NOTION_DATABASE_ID are not set. " +
	"Configure the Notion secrets or unset BLOG_REQUIRE_NOTION.";

const NO_SOURCE_WARNING =
	"[blog:build] No Notion content source available: building the blog without the Notion articles. " +
	"Set NOTION_TOKEN and NOTION_DATABASE_ID, or run the Notion sync to generate .cache/notion-loader.json.";

const EMPTY_SNAPSHOT_WARNING =
	"[blog:build] The Notion snapshot contains 0 entries; building the blog without the Notion articles.";

const EMPTY_SNAPSHOT_REQUIRED =
	"[blog:build] The Notion snapshot contains 0 entries; the blog would be published without the Notion articles.";

const SYNC_FAILED_WARNING =
	"[blog:build] The Notion sync failed; building the blog without the Notion articles.";

const SYNC_FAILED_REQUIRED =
	"[blog:build] The Notion sync failed and no usable snapshot was produced. " +
	"Configure the Notion secrets (NOTION_TOKEN, NOTION_DATABASE_ID) and retry.";

const INVALID_SNAPSHOT =
	"[blog:build] The Notion snapshot failed integrity validation. Regenerate the snapshot and check its image assets.";
const VALIDATION_FAILED_WARNING =
	"[blog:build] The Notion snapshot validation failed. " +
	"Review the notion:validate output above for invalid snapshot structure, remote Notion images, or missing local image files.";

const VALIDATION_FAILED_REQUIRED =
	"[blog:build] The Notion snapshot validation failed; required content cannot be published. " +
	"Review the notion:validate output above for invalid snapshot structure, remote Notion images, or missing local image files.";

/**
 * Resolves the build plan for the Notion content source.
 *
 * An explicit `BLOG_CONTENT_SOURCE` always wins: it is the deliberate choice of the
 * caller. Without it, the plan falls back to the snapshot, then to a live sync, and
 * finally reports the missing source.
 *
 * @param {object} params
 * @param {string} [params.explicitSource] Value of BLOG_CONTENT_SOURCE set by the caller.
 * @param {boolean} params.snapshotExists Whether the Notion snapshot file exists.
 * @param {number} [params.snapshotEntries] Number of entries stored in the Notion snapshot.
 * @param {string} [params.notionToken] Notion token from the environment.
 * @param {string} [params.notionDatabaseId] Notion database id from the environment.
 * @param {boolean} [params.requireNotion] Whether the build must fail without Notion content.
 * @returns {{ astroMode: string, requiresSync: boolean, failure: string | null, warning: string | null }}
 */
export const resolveBlogContentPlan = ({
	explicitSource,
	snapshotExists,
	snapshotEntries = 0,
	notionToken,
	notionDatabaseId,
	requireNotion = false,
}) => {
	if (explicitSource !== undefined) {
		if (!isBlogContentSource(explicitSource)) {
			return {
				astroMode: BLOG_CONTENT_SOURCE.DISABLED,
				requiresSync: false,
				failure: `[blog:build] Invalid BLOG_CONTENT_SOURCE value "${explicitSource}". Use one of: ${CONTENT_SOURCES.join(", ")}.`,
				warning: null,
			};
		}

		if (explicitSource === BLOG_CONTENT_SOURCE.DISABLED) {
			return {
				astroMode: BLOG_CONTENT_SOURCE.DISABLED,
				requiresSync: false,
				failure: null,
				warning: null,
			};
		}

		if (
			explicitSource === BLOG_CONTENT_SOURCE.LIVE &&
			!(notionToken && notionDatabaseId)
		) {
			return {
				astroMode: BLOG_CONTENT_SOURCE.LIVE,
				requiresSync: false,
				failure:
					"[blog:build] BLOG_CONTENT_SOURCE=live requires NOTION_TOKEN and NOTION_DATABASE_ID.",
				warning: null,
			};
		}

		if (
			explicitSource === BLOG_CONTENT_SOURCE.SNAPSHOT &&
			!(snapshotExists && snapshotEntries > 0)
		) {
			return {
				astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
				requiresSync: false,
				failure:
					"[blog:build] BLOG_CONTENT_SOURCE=snapshot requires the Notion snapshot at .cache/notion-loader.json, but it does not exist.",
				warning: null,
			};
		}

		return {
			astroMode: explicitSource,
			requiresSync: false,
			failure: null,
			warning: null,
		};
	}

	const hasUsableSnapshot = snapshotExists && snapshotEntries > 0;
	const hasCredentials = Boolean(notionToken && notionDatabaseId);

	if (hasUsableSnapshot) {
		return {
			astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
			requiresSync: false,
			failure: null,
			warning: null,
		};
	}

	if (hasCredentials) {
		return {
			astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
			requiresSync: true,
			failure: null,
			warning: null,
		};
	}

	return {
		astroMode: BLOG_CONTENT_SOURCE.DISABLED,
		requiresSync: false,
		failure: requireNotion ? NO_SOURCE_REQUIRED : null,
		warning: requireNotion ? null : NO_SOURCE_WARNING,
	};
};

/**
 * Resolves the final plan once the Notion sync step has run.
 *
 * @param {object} params
 * @param {boolean} params.syncFailed Whether the sync step failed.
 * @param {boolean} [params.integrityFailed] Whether the snapshot or its assets failed integrity checks.
 * @param {boolean} [params.validateFailed] Whether the content validation failed.
 * @param {number} [params.snapshotEntries] Number of entries stored in the Notion snapshot.
 * @param {boolean} [params.requireNotion] Whether the build must fail without Notion content.
 * @returns {{ astroMode: string, failure: string | null, warning: string | null }}
 */
export const resolvePostSyncPlan = ({
	syncFailed,
	validateFailed = false,
	integrityFailed = false,
	snapshotEntries = 0,
	requireNotion = false,
}) => {
	if (syncFailed) {
		return {
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			failure: requireNotion ? SYNC_FAILED_REQUIRED : null,
			warning: requireNotion ? null : SYNC_FAILED_WARNING,
		};
	}

	if (snapshotEntries <= 0) {
		return {
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			failure: requireNotion ? EMPTY_SNAPSHOT_REQUIRED : null,
			warning: requireNotion ? null : EMPTY_SNAPSHOT_WARNING,
		};
	}

	if (integrityFailed) {
		return {
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			failure: requireNotion ? INVALID_SNAPSHOT : null,
			warning: requireNotion
				? null
				: `${INVALID_SNAPSHOT} Building without Notion articles.`,
		};
	}

	if (validateFailed) {
		return {
			astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
			failure: requireNotion ? VALIDATION_FAILED_REQUIRED : null,
			warning: requireNotion ? null : VALIDATION_FAILED_WARNING,
		};
	}

	return {
		astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
		failure: null,
		warning: null,
	};
};
