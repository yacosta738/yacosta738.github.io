import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Client } from "@notionhq/client";
import type { AstroIntegrationLogger } from "astro";
import fse from "fs-extra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildProcessor, NotionPageRenderer } from "../src/render.js";
import type { PageObjectResponse } from "../src/types.js";

const SAMPLE_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function createLogger(label = "test"): AstroIntegrationLogger {
	return {
		label,
		options: { dest: { write: () => true }, level: "silent" },
		fork(newLabel: string) {
			return createLogger(newLabel);
		},
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		debug: vi.fn(),
	};
}

function makeHeadingBlock(id: string, text: string, level: 1 | 2 = 1) {
	const type = level === 1 ? "heading_1" : "heading_2";
	return {
		object: "block",
		id,
		parent: { type: "page_id", page_id: "page-1" },
		created_time: "2026-01-01T00:00:00.000Z",
		last_edited_time: "2026-01-01T00:00:00.000Z",
		created_by: { object: "user", id: "user-1" },
		last_edited_by: { object: "user", id: "user-1" },
		has_children: false,
		archived: false,
		in_trash: false,
		type,
		[type]: {
			rich_text: [
				{
					type: "text",
					text: { content: text, link: null },
					annotations: {
						bold: false,
						italic: false,
						strikethrough: false,
						underline: false,
						code: false,
						color: "default",
					},
					plain_text: text,
					href: null,
				},
			],
			is_toggleable: false,
			color: "default",
		},
	};
}

function makeImageBlock(id: string, url: string) {
	return {
		object: "block",
		id,
		parent: { type: "page_id", page_id: "page-1" },
		created_time: "2026-01-01T00:00:00.000Z",
		last_edited_time: "2026-01-01T00:00:00.000Z",
		created_by: { object: "user", id: "user-1" },
		last_edited_by: { object: "user", id: "user-1" },
		has_children: false,
		archived: false,
		in_trash: false,
		type: "image",
		image: {
			type: "file",
			caption: [],
			file: {
				url,
				expiry_time: "2026-12-31T00:00:00.000Z",
			},
		},
	};
}

function makePage(id: string): PageObjectResponse {
	return {
		object: "page",
		id,
		created_time: "2026-01-01T00:00:00.000Z",
		last_edited_time: "2026-01-02T00:00:00.000Z",
		created_by: { object: "user", id: "user-1" },
		last_edited_by: { object: "user", id: "user-1" },
		cover: null,
		icon: null,
		parent: { type: "database_id", database_id: "db-1" },
		archived: false,
		in_trash: false,
		is_locked: false,
		url: `https://www.notion.so/${id}`,
		public_url: null,
		properties: {},
	};
}

describe("NotionPageRenderer and buildProcessor", () => {
	let tempDir: string;
	let origFetch: typeof globalThis.fetch;

	beforeEach(async () => {
		tempDir = await mkdtemp(path.join(os.tmpdir(), "notion-loader-render-"));
		origFetch = globalThis.fetch;
	});

	afterEach(async () => {
		globalThis.fetch = origFetch;
		vi.restoreAllMocks();
		await rm(tempDir, { recursive: true, force: true });
	});

	it("renders images with zero synchronous fs-extra calls", async () => {
		const existsSyncSpy = vi.spyOn(fse, "existsSync");
		const ensureDirSyncSpy = vi.spyOn(fse, "ensureDirSync");
		const mkdirSyncSpy = vi.spyOn(fse, "mkdirSync");
		const writeFileSyncSpy = vi.spyOn(fse, "writeFileSync");

		globalThis.fetch = vi
			.fn()
			.mockImplementation(
				async () => new Response(SAMPLE_BYTES, { status: 200 }),
			);

		const imageSavePath = path.join(tempDir, "nested", "images");
		const client = {
			blocks: {
				children: {
					list: vi.fn().mockResolvedValue({
						object: "list",
						results: [
							makeHeadingBlock("h1", "Async Images"),
							makeImageBlock(
								"img-1",
								"https://prod-files-secure.s3.us-west-2.amazonaws.com/parent-1/obj-1/one.png",
							),
							makeImageBlock(
								"img-2",
								"https://prod-files-secure.s3.us-west-2.amazonaws.com/parent-1/obj-2/two.png",
							),
						],
						next_cursor: null,
						has_more: false,
					}),
				},
			},
		} as unknown as Client;

		const processor = buildProcessor(Promise.resolve([]));
		const renderer = new NotionPageRenderer(
			client,
			makePage("page-1"),
			imageSavePath,
			createLogger(),
		);

		const rendered = await renderer.render(processor);

		expect(rendered).toBeDefined();
		expect(rendered?.metadata.imagePaths).toHaveLength(2);
		expect(rendered?.metadata.headings).toEqual([
			{ depth: 1, text: "Async Images", slug: "async-images" },
		]);

		expect(existsSyncSpy).not.toHaveBeenCalled();
		expect(ensureDirSyncSpy).not.toHaveBeenCalled();
		expect(mkdirSyncSpy).not.toHaveBeenCalled();
		expect(writeFileSyncSpy).not.toHaveBeenCalled();
	});

	it("falls back to remote URL when an image fetch fails", async () => {
		const remoteUrl =
			"https://prod-files-secure.s3.us-west-2.amazonaws.com/parent-err/obj-err/broken.png";
		globalThis.fetch = vi
			.fn()
			.mockResolvedValue(new Response("Not Found", { status: 404 }));

		const client = {
			blocks: {
				children: {
					list: vi.fn().mockResolvedValue({
						object: "list",
						results: [makeImageBlock("img-broken", remoteUrl)],
						next_cursor: null,
						has_more: false,
					}),
				},
			},
		} as unknown as Client;

		const processor = buildProcessor(Promise.resolve([]));
		const renderer = new NotionPageRenderer(
			client,
			makePage("page-fallback"),
			path.join(tempDir, "fallback-images"),
			createLogger(),
		);

		const rendered = await renderer.render(processor);

		expect(rendered).toBeDefined();
		expect(rendered?.metadata.imagePaths).toEqual([]);
		expect(rendered?.html).toContain(remoteUrl);
	});

	it("isolates headings across 10 concurrent renders sharing one processor", async () => {
		const delayPlugin = () => async () => {
			await new Promise((resolve) =>
				setTimeout(resolve, Math.floor(Math.random() * 15) + 5),
			);
		};
		const processor = buildProcessor(
			Promise.resolve([[delayPlugin, undefined] as const]),
		);

		const pages = Array.from({ length: 10 }, (_, idx) => ({
			idx,
			blocks: [
				makeHeadingBlock(`h1-${idx}`, `Page ${idx} Intro`, 1),
				makeHeadingBlock(`h2-${idx}`, `Page ${idx} Details`, 2),
			],
		}));

		const results = await Promise.all(
			pages.map(async ({ idx, blocks }) => {
				const { headings } = await processor(blocks, []);
				return { idx, headings };
			}),
		);

		for (const { idx, headings } of results) {
			expect(headings).toEqual([
				{
					depth: 1,
					text: `Page ${idx} Intro`,
					slug: `page-${idx}-intro`,
				},
				{
					depth: 2,
					text: `Page ${idx} Details`,
					slug: `page-${idx}-details`,
				},
			]);
		}
	});
});
