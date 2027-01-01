import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import fse from "fs-extra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	ensureDirOnce,
	saveImageFromAWS,
	VIRTUAL_CONTENT_ROOT,
} from "../src/image.js";

const SAMPLE_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

describe("saveImageFromAWS", () => {
	let tempDir: string;
	let origFetch: typeof globalThis.fetch;

	beforeEach(async () => {
		tempDir = await mkdtemp(path.join(os.tmpdir(), "notion-loader-img-"));
		origFetch = globalThis.fetch;
	});

	afterEach(async () => {
		globalThis.fetch = origFetch;
		vi.restoreAllMocks();
		await rm(tempDir, { recursive: true, force: true });
	});

	it("performs zero synchronous fs-extra calls during download and cache hit", async () => {
		const existsSyncSpy = vi.spyOn(fse, "existsSync");
		const ensureDirSyncSpy = vi.spyOn(fse, "ensureDirSync");
		const mkdirSyncSpy = vi.spyOn(fse, "mkdirSync");
		const writeFileSyncSpy = vi.spyOn(fse, "writeFileSync");

		globalThis.fetch = vi
			.fn()
			.mockResolvedValue(new Response(SAMPLE_BYTES, { status: 200 }));

		const url =
			"https://prod-files-secure.s3.us-west-2.amazonaws.com/parent-abc/obj-123/photo.png?sig=1";
		const tags: Array<"download" | "cached"> = [];

		const firstRelPath = await saveImageFromAWS(url, tempDir, {
			tag: (t) => tags.push(t),
		});
		const secondRelPath = await saveImageFromAWS(url, tempDir, {
			tag: (t) => tags.push(t),
		});

		const expectedFilePath = path.resolve(tempDir, "parent-abc", "obj-123.png");
		const expectedRelPath = path.relative(
			path.resolve(process.cwd(), VIRTUAL_CONTENT_ROOT),
			expectedFilePath,
		);

		expect(firstRelPath).toBe(expectedRelPath);
		expect(secondRelPath).toBe(expectedRelPath);
		expect(tags).toEqual(["download", "cached"]);
		expect(await fse.pathExists(expectedFilePath)).toBe(true);

		expect(existsSyncSpy).not.toHaveBeenCalled();
		expect(ensureDirSyncSpy).not.toHaveBeenCalled();
		expect(mkdirSyncSpy).not.toHaveBeenCalled();
		expect(writeFileSyncSpy).not.toHaveBeenCalled();
	});

	it("caches ensured parentId directories across concurrent and repeated calls", async () => {
		const ensureDirSpy = vi.spyOn(fse, "ensureDir");
		const pathExistsSpy = vi.spyOn(fse, "pathExists");

		globalThis.fetch = vi
			.fn()
			.mockImplementation(
				async () => new Response(SAMPLE_BYTES, { status: 200 }),
			);

		const ensuredDirs = new Map<string, Promise<void>>();
		await ensureDirOnce(tempDir, ensuredDirs);

		const urls = [
			"https://prod-files-secure.s3.us-west-2.amazonaws.com/shared-parent/obj-1/a.png",
			"https://prod-files-secure.s3.us-west-2.amazonaws.com/shared-parent/obj-2/b.png",
			"https://prod-files-secure.s3.us-west-2.amazonaws.com/shared-parent/obj-3/c.png",
		];

		await Promise.all(
			urls.map((url) => saveImageFromAWS(url, tempDir, { ensuredDirs })),
		);

		const parentDirCalls = ensureDirSpy.mock.calls.filter(
			([dirArg]) => dirArg === path.resolve(tempDir, "shared-parent"),
		);
		expect(parentDirCalls).toHaveLength(1);

		const baseDirPathExistsCalls = pathExistsSpy.mock.calls.filter(
			([dirArg]) => dirArg === tempDir,
		);
		expect(baseDirPathExistsCalls).toHaveLength(0);
	});

	it("throws asynchronously when target directory does not exist", async () => {
		const existsSyncSpy = vi.spyOn(fse, "existsSync");
		const missingDir = path.join(tempDir, "does-not-exist");

		await expect(
			saveImageFromAWS(
				"https://prod-files-secure.s3.us-west-2.amazonaws.com/parent-1/obj-1/a.png",
				missingDir,
			),
		).rejects.toThrow(`Directory ${missingDir} does not exist`);

		expect(existsSyncSpy).not.toHaveBeenCalled();
	});
});
