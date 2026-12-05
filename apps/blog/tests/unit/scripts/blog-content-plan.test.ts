import { describe, expect, it } from "vitest";
import {
	resolveBlogContentPlan,
	resolvePostSyncPlan,
} from "../../../scripts/blog-content-plan.mjs";

describe("resolveBlogContentPlan", () => {
	it("keeps the snapshot source when the snapshot has entries", () => {
		expect(
			resolveBlogContentPlan({
				snapshotExists: true,
				snapshotEntries: 52,
				notionToken: "",
				notionDatabaseId: "",
				requireNotion: false,
			}),
		).toEqual({
			astroMode: "snapshot",
			requiresSync: false,
			failure: null,
			warning: null,
		});
	});

	it("requires a sync when credentials exist but the snapshot is missing", () => {
		expect(
			resolveBlogContentPlan({
				snapshotExists: false,
				snapshotEntries: 0,
				notionToken: "token",
				notionDatabaseId: "database",
				requireNotion: false,
			}),
		).toEqual({
			astroMode: "snapshot",
			requiresSync: true,
			failure: null,
			warning: null,
		});
	});

	it("fails when Notion content is required but no source is available", () => {
		const plan = resolveBlogContentPlan({
			snapshotExists: false,
			snapshotEntries: 0,
			notionToken: "",
			notionDatabaseId: "",
			requireNotion: true,
		});

		expect(plan.astroMode).toBe("disabled");
		expect(plan.requiresSync).toBe(false);
		expect(plan.warning).toBeNull();
		expect(plan.failure).toContain("NOTION_TOKEN");
	});

	it("warns instead of failing when Notion content is not required", () => {
		const plan = resolveBlogContentPlan({
			snapshotExists: false,
			snapshotEntries: 0,
			notionToken: "",
			notionDatabaseId: "",
			requireNotion: false,
		});

		expect(plan.astroMode).toBe("disabled");
		expect(plan.failure).toBeNull();
		expect(plan.warning).toContain("NOTION_TOKEN");
	});

	it("treats an empty snapshot as a missing source", () => {
		const plan = resolveBlogContentPlan({
			snapshotExists: true,
			snapshotEntries: 0,
			notionToken: "",
			notionDatabaseId: "",
			requireNotion: false,
		});

		expect(plan.astroMode).toBe("disabled");
		expect(plan.failure).toBeNull();
		expect(plan.warning).toContain("NOTION_TOKEN");
	});

	it("respects an explicit disabled source without warnings", () => {
		expect(
			resolveBlogContentPlan({
				explicitSource: "disabled",
				snapshotExists: true,
				snapshotEntries: 52,
				notionToken: "token",
				notionDatabaseId: "database",
				requireNotion: true,
			}),
		).toEqual({
			astroMode: "disabled",
			requiresSync: false,
			failure: null,
			warning: null,
		});
	});

	it("respects an explicit snapshot source when the snapshot exists", () => {
		expect(
			resolveBlogContentPlan({
				explicitSource: "snapshot",
				snapshotExists: true,
				snapshotEntries: 52,
				notionToken: "",
				notionDatabaseId: "",
				requireNotion: false,
			}),
		).toEqual({
			astroMode: "snapshot",
			requiresSync: false,
			failure: null,
			warning: null,
		});
	});

	it("fails when an explicit snapshot source has no snapshot file", () => {
		const plan = resolveBlogContentPlan({
			explicitSource: "snapshot",
			snapshotExists: false,
			snapshotEntries: 0,
			notionToken: "token",
			notionDatabaseId: "database",
			requireNotion: false,
		});

		expect(plan.failure).toContain("snapshot");
		expect(plan.warning).toBeNull();
	});

	it("fails when an explicit live source has no credentials", () => {
		const plan = resolveBlogContentPlan({
			explicitSource: "live",
			snapshotExists: false,
			snapshotEntries: 0,
			notionToken: "",
			notionDatabaseId: "",
			requireNotion: false,
		});

		expect(plan.failure).toContain("NOTION_TOKEN");
	});

	it("fails on an invalid explicit source", () => {
		const plan = resolveBlogContentPlan({
			explicitSource: "bogus",
			snapshotExists: true,
			snapshotEntries: 52,
			notionToken: "token",
			notionDatabaseId: "database",
			requireNotion: false,
		});

		expect(plan.failure).toContain("bogus");
	});
});

describe("resolvePostSyncPlan", () => {
	it("keeps the snapshot when the sync produced entries", () => {
		expect(
			resolvePostSyncPlan({
				syncFailed: false,
				snapshotEntries: 52,
				requireNotion: false,
			}),
		).toEqual({
			astroMode: "snapshot",
			failure: null,
			warning: null,
		});
	});

	it("fails when the sync failed and Notion content is required", () => {
		const plan = resolvePostSyncPlan({
			syncFailed: true,
			snapshotEntries: 0,
			requireNotion: true,
		});

		expect(plan.astroMode).toBe("disabled");
		expect(plan.warning).toBeNull();
		expect(plan.failure).toContain("Notion sync");
	});

	it("warns when the sync failed and Notion content is not required", () => {
		const plan = resolvePostSyncPlan({
			syncFailed: true,
			snapshotEntries: 0,
			requireNotion: false,
		});

		expect(plan.astroMode).toBe("disabled");
		expect(plan.failure).toBeNull();
		expect(plan.warning).toContain("Notion sync");
	});

	it("fails when the sync produced an empty snapshot", () => {
		const plan = resolvePostSyncPlan({
			syncFailed: false,
			snapshotEntries: 0,
			requireNotion: true,
		});

		expect(plan.failure).toContain("0 entries");
	});

	it("warns when the sync produced an empty snapshot and Notion is optional", () => {
		const plan = resolvePostSyncPlan({
			syncFailed: false,
			snapshotEntries: 0,
			requireNotion: false,
		});

		expect(plan.failure).toBeNull();
		expect(plan.warning).toContain("0 entries");
	});

	it("fails when the content validation failed and Notion content is required", () => {
		const plan = resolvePostSyncPlan({
			syncFailed: false,
			validateFailed: true,
			snapshotEntries: 52,
			requireNotion: true,
		});

		expect(plan.astroMode).toBe("snapshot");
		expect(plan.warning).toBeNull();
		expect(plan.failure).toContain("validation");
	});

	it("warns when the content validation failed and Notion is optional", () => {
		const plan = resolvePostSyncPlan({
			syncFailed: false,
			validateFailed: true,
			snapshotEntries: 52,
			requireNotion: false,
		});

		expect(plan.astroMode).toBe("snapshot");
		expect(plan.failure).toBeNull();
		expect(plan.warning).toContain("validation");
	});
});
