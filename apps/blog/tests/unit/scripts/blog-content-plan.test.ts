import { describe, expect, it } from "vitest";
import {
	BLOG_CONTENT_SOURCE,
	isBlogContentSource,
	resolveBlogContentPlan,
	resolvePostSyncPlan,
} from "../../../scripts/blog-content-plan.mjs";

const noSourceWarning =
	"[blog:build] No Notion content source available: building the blog without the Notion articles. " +
	"Set NOTION_TOKEN and NOTION_DATABASE_ID, or run the Notion sync to generate .cache/notion-loader.json.";
const noSourceRequired =
	"[blog:build] BLOG_REQUIRE_NOTION=1 but no Notion content source is available: " +
	"the snapshot (.cache/notion-loader.json) is missing and NOTION_TOKEN/NOTION_DATABASE_ID are not set. " +
	"Configure the Notion secrets or unset BLOG_REQUIRE_NOTION.";
const emptySnapshotWarning =
	"[blog:build] The Notion snapshot contains 0 entries; building the blog without the Notion articles.";
const emptySnapshotRequired =
	"[blog:build] The Notion snapshot contains 0 entries; the blog would be published without the Notion articles.";
const syncFailedWarning =
	"[blog:build] The Notion sync failed; building the blog without the Notion articles.";
const syncFailedRequired =
	"[blog:build] The Notion sync failed and no usable snapshot was produced. " +
	"Configure the Notion secrets (NOTION_TOKEN, NOTION_DATABASE_ID) and retry.";
const validationFailedWarning =
	"[blog:build] The Notion snapshot validation failed. Review the notion:validate output above for invalid snapshot structure, remote Notion images, or missing local image files.";
const validationFailedRequired =
	"[blog:build] The Notion snapshot validation failed; required content cannot be published. " +
	"Review the notion:validate output above for invalid snapshot structure, remote Notion images, or missing local image files.";

describe("resolveBlogContentPlan", () => {
	it("recognizes only supported content sources", () => {
		expect(isBlogContentSource(BLOG_CONTENT_SOURCE.SNAPSHOT)).toBe(true);
		expect(isBlogContentSource(BLOG_CONTENT_SOURCE.LIVE)).toBe(true);
		expect(isBlogContentSource(BLOG_CONTENT_SOURCE.DISABLED)).toBe(true);
		expect(isBlogContentSource("unknown")).toBe(false);
	});

	it("rejects an unsupported explicit source", () => {
		expect(
			resolveBlogContentPlan({
				explicitSource: "unknown",
				snapshotExists: false,
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			requiresSync: false,
			failure:
				'[blog:build] Invalid BLOG_CONTENT_SOURCE value "unknown". Use one of: snapshot, live, disabled.',
			warning: null,
		});
	});

	it("respects an explicit disabled source even when credentials exist", () => {
		expect(
			resolveBlogContentPlan({
				explicitSource: BLOG_CONTENT_SOURCE.DISABLED,
				snapshotExists: false,
				notionToken: "token",
				notionDatabaseId: "database",
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			requiresSync: false,
			failure: null,
			warning: null,
		});
	});

	it("gives an explicit disabled source priority over a required usable snapshot", () => {
		expect(
			resolveBlogContentPlan({
				explicitSource: BLOG_CONTENT_SOURCE.DISABLED,
				snapshotExists: true,
				snapshotEntries: 52,
				notionToken: "token",
				notionDatabaseId: "database",
				requireNotion: true,
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			requiresSync: false,
			failure: null,
			warning: null,
		});
	});

	it("uses an explicitly requested snapshot without Notion credentials", () => {
		expect(
			resolveBlogContentPlan({
				explicitSource: BLOG_CONTENT_SOURCE.SNAPSHOT,
				snapshotExists: true,
				snapshotEntries: 52,
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
			requiresSync: false,
			failure: null,
			warning: null,
		});
	});

	it("uses an explicitly requested live source when both credentials exist", () => {
		expect(
			resolveBlogContentPlan({
				explicitSource: BLOG_CONTENT_SOURCE.LIVE,
				snapshotExists: false,
				notionToken: "token",
				notionDatabaseId: "database",
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.LIVE,
			requiresSync: false,
			failure: null,
			warning: null,
		});
	});

	it("rejects an explicitly requested live source without both credentials", () => {
		expect(
			resolveBlogContentPlan({
				explicitSource: BLOG_CONTENT_SOURCE.LIVE,
				snapshotExists: false,
				notionToken: "token",
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.LIVE,
			requiresSync: false,
			failure:
				"[blog:build] BLOG_CONTENT_SOURCE=live requires NOTION_TOKEN and NOTION_DATABASE_ID.",
			warning: null,
		});
	});

	it("requires a non-empty snapshot for an explicitly requested snapshot source", () => {
		const missingSnapshot = resolveBlogContentPlan({
			explicitSource: BLOG_CONTENT_SOURCE.SNAPSHOT,
			snapshotExists: false,
		});
		const emptySnapshot = resolveBlogContentPlan({
			explicitSource: BLOG_CONTENT_SOURCE.SNAPSHOT,
			snapshotExists: true,
			snapshotEntries: 0,
		});

		for (const result of [missingSnapshot, emptySnapshot]) {
			expect(result).toEqual({
				astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
				requiresSync: false,
				failure:
					"[blog:build] BLOG_CONTENT_SOURCE=snapshot requires the Notion snapshot at .cache/notion-loader.json, but it does not exist.",
				warning: null,
			});
		}
	});

	it("uses snapshot mode when a usable snapshot already exists", () => {
		expect(
			resolveBlogContentPlan({
				snapshotExists: true,
				snapshotEntries: 1,
				notionToken: "token",
				notionDatabaseId: "database",
			}),
		).toEqual({
			astroMode: "snapshot",
			requiresSync: false,
			failure: null,
			warning: null,
		});
	});

	it("syncs first when credentials exist but the snapshot is missing", () => {
		expect(
			resolveBlogContentPlan({
				snapshotExists: false,
				notionToken: "token",
				notionDatabaseId: "database",
			}),
		).toEqual({
			astroMode: "snapshot",
			requiresSync: true,
			failure: null,
			warning: null,
		});
	});

	it("disables Notion content when neither snapshot nor credentials are available", () => {
		expect(
			resolveBlogContentPlan({
				snapshotExists: false,
				notionToken: "",
				notionDatabaseId: "",
			}),
		).toEqual({
			astroMode: "disabled",
			requiresSync: false,
			failure: null,
			warning: noSourceWarning,
		});
	});

	it("warns when an empty snapshot is the only potential source", () => {
		expect(
			resolveBlogContentPlan({
				snapshotExists: true,
				snapshotEntries: 0,
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			requiresSync: false,
			failure: null,
			warning: noSourceWarning,
		});
	});

	it("fails when Notion content is required but no source is available", () => {
		expect(
			resolveBlogContentPlan({
				snapshotExists: false,
				requireNotion: true,
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			requiresSync: false,
			failure: noSourceRequired,
			warning: null,
		});
	});

	it("syncs an existing empty snapshot when credentials are available", () => {
		expect(
			resolveBlogContentPlan({
				snapshotExists: true,
				snapshotEntries: 0,
				notionToken: "token",
				notionDatabaseId: "database",
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
			requiresSync: true,
			failure: null,
			warning: null,
		});
	});

	it("disables Notion content when only one credential is present", () => {
		expect(
			resolveBlogContentPlan({
				snapshotExists: false,
				notionToken: "token",
				notionDatabaseId: "",
			}),
		).toEqual({
			astroMode: "disabled",
			requiresSync: false,
			failure: null,
			warning: noSourceWarning,
		});

		expect(
			resolveBlogContentPlan({
				snapshotExists: false,
				notionToken: "",
				notionDatabaseId: "database",
			}),
		).toEqual({
			astroMode: "disabled",
			requiresSync: false,
			failure: null,
			warning: noSourceWarning,
		});
	});
});

describe("resolvePostSyncPlan", () => {
	it("warns and disables content when a sync fails and Notion is optional", () => {
		expect(resolvePostSyncPlan({ syncFailed: true })).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			failure: null,
			warning: syncFailedWarning,
		});
	});

	it("fails when a sync fails and Notion is required", () => {
		expect(
			resolvePostSyncPlan({ syncFailed: true, requireNotion: true }),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			failure: syncFailedRequired,
			warning: null,
		});
	});

	it("warns and disables content when the sync produces an empty snapshot", () => {
		expect(resolvePostSyncPlan({ syncFailed: false })).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			failure: null,
			warning: emptySnapshotWarning,
		});
	});

	it("fails when the sync produces an empty required snapshot", () => {
		expect(
			resolvePostSyncPlan({
				syncFailed: false,
				snapshotEntries: 0,
				requireNotion: true,
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.DISABLED,
			failure: emptySnapshotRequired,
			warning: null,
		});
	});

	it("warns when content validation fails but Notion is optional", () => {
		expect(
			resolvePostSyncPlan({
				syncFailed: false,
				validateFailed: true,
				snapshotEntries: 1,
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
			failure: null,
			warning: validationFailedWarning,
		});
	});

	it("fails when content validation fails and Notion is required", () => {
		expect(
			resolvePostSyncPlan({
				syncFailed: false,
				validateFailed: true,
				snapshotEntries: 1,
				requireNotion: true,
			}),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
			failure: validationFailedRequired,
			warning: null,
		});
	});

	it("keeps a valid non-empty snapshot without warnings", () => {
		expect(
			resolvePostSyncPlan({ syncFailed: false, snapshotEntries: 1 }),
		).toEqual({
			astroMode: BLOG_CONTENT_SOURCE.SNAPSHOT,
			failure: null,
			warning: null,
		});
	});
});
