import { describe, expect, it } from "vitest";
import { resolveBlogContentPlan } from "../../../scripts/blog-content-plan.mjs";

const noSourceWarning =
	"[blog:build] No Notion content source available: building the blog without the Notion articles. " +
	"Set NOTION_TOKEN and NOTION_DATABASE_ID, or run the Notion sync to generate .cache/notion-loader.json.";

describe("resolveBlogContentPlan", () => {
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
