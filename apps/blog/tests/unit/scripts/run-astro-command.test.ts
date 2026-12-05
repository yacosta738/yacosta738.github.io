import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	existsSync: vi.fn(),
	readFileSync: vi.fn(),
	spawn: vi.fn(),
}));

vi.mock("node:fs", async (importOriginal) => {
	const actual = await importOriginal();
	return {
		...actual,
		existsSync: mocks.existsSync,
		readFileSync: mocks.readFileSync,
	};
});

vi.mock("node:child_process", async (importOriginal) => {
	const actual = await importOriginal();
	return { ...actual, spawn: mocks.spawn };
});

import { prepareBlogContent } from "../../../scripts/run-astro-command.mjs";

const noSourceWarning =
	"[blog:build] No Notion content source available: building the blog without the Notion articles. " +
	"Set NOTION_TOKEN and NOTION_DATABASE_ID, or run the Notion sync to generate .cache/notion-loader.json.";
const validationFailedWarning =
	"[blog:build] The Notion snapshot validation failed. Review the notion:validate output above for invalid snapshot structure, remote Notion images, or missing local image files.";
const validationFailedRequired =
	"[blog:build] The Notion snapshot validation failed; required content cannot be published. " +
	"Review the notion:validate output above for invalid snapshot structure, remote Notion images, or missing local image files.";
const syncFailedRequired =
	"[blog:build] The Notion sync failed and no usable snapshot was produced. " +
	"Configure the Notion secrets (NOTION_TOKEN, NOTION_DATABASE_ID) and retry.";
const emptySnapshotWarning =
	"[blog:build] The Notion snapshot contains 0 entries; building the blog without the Notion articles.";

const environmentKeys = [
	"BLOG_CONTENT_SOURCE",
	"BLOG_REQUIRE_NOTION",
	"NOTION_TOKEN",
	"NOTION_DATABASE_ID",
] as const;
const originalEnvironment = Object.fromEntries(
	environmentKeys.map((key) => [key, process.env[key]]),
);

let snapshotExists = false;
let snapshotEntries = 0;
let createSnapshotAfterSync = false;
let snapshotEntriesAfterValidation: number | null = null;
let failedCommands = new Set<string>();
let integrityValidationFails = false;
let commandExitCodes: number[] = [];

beforeEach(() => {
	for (const key of environmentKeys) {
		delete process.env[key];
	}
	snapshotExists = false;
	snapshotEntries = 0;
	createSnapshotAfterSync = false;
	snapshotEntriesAfterValidation = null;
	failedCommands = new Set();
	commandExitCodes = [];
	integrityValidationFails = false;

	mocks.existsSync.mockReset().mockImplementation((path) => {
		return snapshotExists && String(path).endsWith(".cache/notion-loader.json");
	});
	mocks.readFileSync
		.mockReset()
		.mockImplementation(() =>
			JSON.stringify({ entries: Array(snapshotEntries) }),
		);
	mocks.spawn.mockReset().mockImplementation((_command, args) => {
		const child = new EventEmitter();
		queueMicrotask(() => {
			if (args[0] === "notion:sync" && createSnapshotAfterSync) {
				snapshotExists = true;
			}
			if (
				args[0] === "notion:validate" &&
				snapshotEntriesAfterValidation !== null
			) {
				snapshotEntries = snapshotEntriesAfterValidation;
			}
			const exitCode =
				args[0] === "notion:validate" && integrityValidationFails
					? 2
					: failedCommands.has(args[0])
						? 1
						: 0;
			commandExitCodes.push(exitCode);
			child.emit("exit", exitCode);
		});
		return child;
	});
});

afterEach(() => {
	vi.restoreAllMocks();
	for (const key of environmentKeys) {
		const value = originalEnvironment[key];
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
});

describe("prepareBlogContent", () => {
	it("warns and skips sync when no source is available and content is optional", async () => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});

		await expect(prepareBlogContent()).resolves.toEqual({
			astroMode: "disabled",
			requiresSync: false,
			failure: null,
			warning: noSourceWarning,
		});

		expect(consoleError).toHaveBeenCalledWith(noSourceWarning);
		expect(mocks.spawn).not.toHaveBeenCalled();
	});

	it("rejects an invalid explicit source without spawning a command", async () => {
		process.env.BLOG_CONTENT_SOURCE = "unknown";

		await expect(prepareBlogContent()).rejects.toThrow(
			'[blog:build] Invalid BLOG_CONTENT_SOURCE value "unknown".',
		);
		expect(mocks.spawn).not.toHaveBeenCalled();
	});

	it("rejects missing content when the required flag is truthy", async () => {
		process.env.BLOG_REQUIRE_NOTION = "  YeS  ";

		await expect(prepareBlogContent()).rejects.toThrow(
			"BLOG_REQUIRE_NOTION=1 but no Notion content source is available",
		);
		expect(mocks.spawn).not.toHaveBeenCalled();
	});

	it("validates and keeps a usable cached snapshot", async () => {
		snapshotExists = true;
		snapshotEntries = 2;

		await expect(prepareBlogContent()).resolves.toEqual({
			astroMode: "snapshot",
			requiresSync: false,
			failure: null,
			warning: null,
		});
		expect(mocks.spawn).toHaveBeenCalledTimes(1);
		expect(mocks.spawn.mock.calls[0][1]).toEqual(["notion:validate"]);
	});

	it("disables optional content when validation sees an emptied snapshot", async () => {
		snapshotExists = true;
		snapshotEntries = 1;
		snapshotEntriesAfterValidation = 0;
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});

		await expect(prepareBlogContent()).resolves.toMatchObject({
			astroMode: "disabled",
			requiresSync: false,
			failure: null,
			warning: null,
		});
		expect(consoleError).toHaveBeenCalledWith(emptySnapshotWarning);
	});

	it("warns but keeps a usable snapshot when optional validation fails", async () => {
		snapshotExists = true;
		snapshotEntries = 1;
		failedCommands.add("notion:validate");
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});

		const plan = await prepareBlogContent();
		expect(commandExitCodes).toEqual([1]);
		expect(plan).toMatchObject({
			astroMode: "snapshot",
			failure: null,
			warning: null,
		});
		expect(consoleError).toHaveBeenCalledWith(validationFailedWarning);
	});

	it("disables optional cached content on an integrity failure", async () => {
		snapshotExists = true;
		snapshotEntries = 1;
		integrityValidationFails = true;
		const warn = vi.spyOn(console, "error").mockImplementation(() => {});
		await expect(prepareBlogContent()).resolves.toMatchObject({
			astroMode: "disabled",
		});
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining("failed integrity validation"),
		);
	});

	it("rejects required cached content on an integrity failure", async () => {
		process.env.BLOG_REQUIRE_NOTION = "1";
		snapshotExists = true;
		snapshotEntries = 1;
		integrityValidationFails = true;
		await expect(prepareBlogContent()).rejects.toThrow(
			"failed integrity validation",
		);
	});

	it("fails when validation fails for required cached content", async () => {
		process.env.BLOG_REQUIRE_NOTION = "1";
		snapshotExists = true;
		snapshotEntries = 1;
		failedCommands.add("notion:validate");

		await expect(prepareBlogContent()).rejects.toThrow(
			validationFailedRequired,
		);
	});

	it("continues after taxonomy sync failure and uses a new snapshot", async () => {
		process.env.NOTION_TOKEN = "token";
		process.env.NOTION_DATABASE_ID = "database";
		snapshotEntries = 3;
		createSnapshotAfterSync = true;
		failedCommands.add("notion:sync-taxonomy");
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});

		await expect(prepareBlogContent()).resolves.toMatchObject({
			astroMode: "snapshot",
			requiresSync: true,
			failure: null,
			warning: null,
		});
		expect(mocks.spawn.mock.calls.map(([, args]) => args)).toEqual([
			["notion:sync-taxonomy"],
			["notion:sync"],
			["notion:validate"],
		]);
		expect(consoleError).toHaveBeenCalledWith(
			"[blog:build] The Notion taxonomy sync failed: Command failed: pnpm notion:sync-taxonomy",
		);
	});

	it("fails when a required sync fails without creating a usable snapshot", async () => {
		process.env.BLOG_REQUIRE_NOTION = "true";
		process.env.NOTION_TOKEN = "token";
		process.env.NOTION_DATABASE_ID = "database";
		failedCommands.add("notion:sync");

		await expect(prepareBlogContent()).rejects.toThrow(syncFailedRequired);
		expect(mocks.spawn.mock.calls.map(([, args]) => args)).toEqual([
			["notion:sync-taxonomy"],
			["notion:sync"],
			["notion:validate"],
		]);
	});

	it("fails when validation fails after a required sync creates a snapshot", async () => {
		process.env.BLOG_REQUIRE_NOTION = "true";
		process.env.NOTION_TOKEN = "token";
		process.env.NOTION_DATABASE_ID = "database";
		snapshotEntries = 2;
		createSnapshotAfterSync = true;
		failedCommands.add("notion:validate");

		await expect(prepareBlogContent()).rejects.toThrow(
			validationFailedRequired,
		);
	});
});
