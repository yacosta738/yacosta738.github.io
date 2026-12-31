import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AstroIntegrationLogger } from "astro";
import type { DataStore, LoaderContext } from "astro/loaders";
import fse from "fs-extra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notionLoader } from "../src/loader.js";
import { NotionPageRenderer } from "../src/render.js";

const SAMPLE_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

interface StoredEntry {
	id: string;
	digest?: string;
	data: Record<string, unknown>;
	rendered?: {
		html: string;
		metadata?: {
			headings?: Array<{ depth: number; text: string; slug: string }>;
			imagePaths?: string[];
		};
	};
	filePath?: string;
	assetImports?: string[];
}

function createLogger(label = "loader-test"): AstroIntegrationLogger {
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

function createMockStore(initial: StoredEntry[] = []) {
	const entries = new Map<string, StoredEntry>(
		initial.map((entry) => [entry.id, entry]),
	);
	const store = {
		keys: () => entries.keys(),
		get: (id: string) => entries.get(id),
		set: (entry: StoredEntry) => {
			entries.set(entry.id, entry);
			return true;
		},
		delete: (id: string) => entries.delete(id),
	} as unknown as DataStore;
	return { store, entries };
}

function makePage(index: number, lastEdited = "2026-01-02T00:00:00.000Z") {
	const id = `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
	return {
		object: "page",
		id,
		created_time: "2026-01-01T00:00:00.000Z",
		last_edited_time: lastEdited,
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
		properties: {
			Name: {
				id: "title",
				type: "title",
				title: [
					{
						type: "text",
						text: { content: `Page ${index}`, link: null },
						annotations: {
							bold: false,
							italic: false,
							strikethrough: false,
							underline: false,
							code: false,
							color: "default",
						},
						plain_text: `Page ${index}`,
						href: null,
					},
				],
			},
		},
	};
}

function makeHeadingBlock(id: string, text: string) {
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
		type: "heading_1",
		heading_1: {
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

function createNotionFetch(
	pages: ReturnType<typeof makePage>[],
	blocksByPageId: Map<string, unknown[]>,
	blockDelayMs = 0,
	failingPageIds = new Set<string>(),
) {
	return async (input: string | URL | Request): Promise<Response> => {
		const url = typeof input === "string" ? input : input.toString();

		if (url.includes("amazonaws.com")) {
			return new Response(SAMPLE_BYTES, { status: 200 });
		}
		if (url.includes("/databases/")) {
			return new Response(
				JSON.stringify({
					object: "database",
					id: "db-1",
					title: [],
					data_sources: [{ id: "ds-1", name: "Main" }],
				}),
				{ status: 200, headers: { "content-type": "application/json" } },
			);
		}
		if (url.includes("/data_sources/ds-1/query")) {
			return new Response(
				JSON.stringify({
					object: "list",
					results: pages,
					next_cursor: null,
					has_more: false,
				}),
				{ status: 200, headers: { "content-type": "application/json" } },
			);
		}
		if (url.includes("/data_sources/ds-1")) {
			return new Response(
				JSON.stringify({
					object: "data_source",
					id: "ds-1",
					title: [],
					properties: {},
				}),
				{ status: 200, headers: { "content-type": "application/json" } },
			);
		}

		const match = url.match(/\/blocks\/([^/]+)\/children/);
		if (match?.[1]) {
			const pageId = match[1];
			if (blockDelayMs > 0) {
				await new Promise((resolve) => setTimeout(resolve, blockDelayMs));
			}
			if (failingPageIds.has(pageId)) {
				return new Response(
					JSON.stringify({
						object: "error",
						status: 500,
						code: "internal_server_error",
						message: `Simulated failure for ${pageId}`,
					}),
					{ status: 500, headers: { "content-type": "application/json" } },
				);
			}
			return new Response(
				JSON.stringify({
					object: "list",
					results: blocksByPageId.get(pageId) ?? [],
					next_cursor: null,
					has_more: false,
				}),
				{ status: 200, headers: { "content-type": "application/json" } },
			);
		}

		return new Response(JSON.stringify({}), { status: 404 });
	};
}

describe("notionLoader bounded concurrency and isolation", () => {
	let tempDir: string;
	let origCwd: string;
	let origFetch: typeof globalThis.fetch;

	beforeEach(async () => {
		tempDir = await mkdtemp(path.join(os.tmpdir(), "notion-loader-test-"));
		origCwd = process.cwd();
		origFetch = globalThis.fetch;
		process.chdir(tempDir);
	});

	afterEach(async () => {
		globalThis.fetch = origFetch;
		process.chdir(origCwd);
		vi.restoreAllMocks();
		await rm(tempDir, { recursive: true, force: true });
	});

	it("caps peak active renderer.render calls across 20 mocked pages", async () => {
		const pages = Array.from({ length: 20 }, (_, i) => makePage(i));
		const blocksByPageId = new Map(
			pages.map((p, i) => [p.id, [makeHeadingBlock(`h-${i}`, `Title ${i}`)]]),
		);

		const concurrency = 3;
		let active = 0;
		let peakActive = 0;

		const originalRender = NotionPageRenderer.prototype.render;
		vi.spyOn(NotionPageRenderer.prototype, "render").mockImplementation(
			async function (this: NotionPageRenderer, process) {
				active++;
				if (active > peakActive) {
					peakActive = active;
				}
				try {
					await new Promise((resolve) => setTimeout(resolve, 10));
					return await originalRender.call(this, process);
				} finally {
					active--;
				}
			},
		);

		const mockFetch = createNotionFetch(pages, blocksByPageId);
		globalThis.fetch = mockFetch as typeof globalThis.fetch;

		const { store, entries } = createMockStore();
		const loader = notionLoader({
			auth: "secret_test",
			database_id: "db-1",
			data_source_id: "ds-1",
			concurrency,
			fetch: mockFetch,
		});

		await loader.load({
			store,
			logger: createLogger(),
			parseData: async ({ data }) => data,
		} as unknown as LoaderContext);

		expect(entries.size).toBe(20);
		expect(peakActive).toBeLessThanOrEqual(concurrency);
		expect(peakActive).toBeGreaterThan(1);
	});

	it("defaults concurrency to 4 when not specified", async () => {
		const pages = Array.from({ length: 12 }, (_, i) => makePage(i));
		const blocksByPageId = new Map(
			pages.map((p, i) => [p.id, [makeHeadingBlock(`h-${i}`, `Default ${i}`)]]),
		);

		let active = 0;
		let peakActive = 0;

		const originalRender = NotionPageRenderer.prototype.render;
		vi.spyOn(NotionPageRenderer.prototype, "render").mockImplementation(
			async function (this: NotionPageRenderer, process) {
				active++;
				if (active > peakActive) {
					peakActive = active;
				}
				try {
					await new Promise((resolve) => setTimeout(resolve, 10));
					return await originalRender.call(this, process);
				} finally {
					active--;
				}
			},
		);

		const mockFetch = createNotionFetch(pages, blocksByPageId);
		globalThis.fetch = mockFetch as typeof globalThis.fetch;

		const { store, entries } = createMockStore();
		const loader = notionLoader({
			auth: "secret_test",
			database_id: "db-1",
			data_source_id: "ds-1",
			fetch: mockFetch,
		});

		await loader.load({
			store,
			logger: createLogger(),
			parseData: async ({ data }) => data,
		} as unknown as LoaderContext);

		expect(entries.size).toBe(12);
		expect(peakActive).toBeLessThanOrEqual(4);
		expect(peakActive).toBeGreaterThan(1);
	});

	it("stores exact per-page headings for 10 pages rendered concurrently", async () => {
		const pages = Array.from({ length: 10 }, (_, i) => makePage(i));
		const blocksByPageId = new Map(
			pages.map((p, i) => [
				p.id,
				[makeHeadingBlock(`h-${i}`, `Unique Heading ${i}`)],
			]),
		);

		const mockFetch = createNotionFetch(pages, blocksByPageId, 5);
		globalThis.fetch = mockFetch as typeof globalThis.fetch;

		const { store, entries } = createMockStore();
		const loader = notionLoader({
			auth: "secret_test",
			database_id: "db-1",
			data_source_id: "ds-1",
			concurrency: 5,
			fetch: mockFetch,
		});

		await loader.load({
			store,
			logger: createLogger(),
			parseData: async ({ data }) => data,
		} as unknown as LoaderContext);

		expect(entries.size).toBe(10);
		for (let i = 0; i < pages.length; i++) {
			const page = pages[i];
			expect(page).toBeDefined();
			if (!page) continue;
			const stored = entries.get(page.id);
			expect(stored?.rendered?.metadata?.headings).toEqual([
				{
					depth: 1,
					text: `Unique Heading ${i}`,
					slug: `unique-heading-${i}`,
				},
			]);
		}
	});

	it("isolates per-page render errors without aborting remaining pages", async () => {
		const pages = Array.from({ length: 6 }, (_, i) => makePage(i));
		const failingPage = pages[2];
		expect(failingPage).toBeDefined();
		if (!failingPage) return;

		const blocksByPageId = new Map(
			pages.map((p, i) => [p.id, [makeHeadingBlock(`h-${i}`, `Post ${i}`)]]),
		);

		const mockFetch = createNotionFetch(
			pages,
			blocksByPageId,
			0,
			new Set([failingPage.id]),
		);
		globalThis.fetch = mockFetch as typeof globalThis.fetch;

		const { store, entries } = createMockStore();
		const loader = notionLoader({
			auth: "secret_test",
			database_id: "db-1",
			data_source_id: "ds-1",
			concurrency: 2,
			fetch: mockFetch,
		});

		await loader.load({
			store,
			logger: createLogger(),
			parseData: async ({ data }) => data,
		} as unknown as LoaderContext);

		expect(entries.has(failingPage.id)).toBe(false);
		expect(entries.size).toBe(5);
	});

	it("initializes imageSavePath once per load with zero sync fs calls and skips unchanged pages", async () => {
		const existsSyncSpy = vi.spyOn(fse, "existsSync");
		const ensureDirSyncSpy = vi.spyOn(fse, "ensureDirSync");
		const ensureDirSpy = vi.spyOn(fse, "ensureDir");

		const pages = Array.from({ length: 4 }, (_, i) => makePage(i));
		const cachedPage = pages[0];
		expect(cachedPage).toBeDefined();
		if (!cachedPage) return;

		const blocksByPageId = new Map(
			pages.map((p, i) => [p.id, [makeHeadingBlock(`h-${i}`, `Page ${i}`)]]),
		);

		const mockFetch = createNotionFetch(pages, blocksByPageId);
		globalThis.fetch = mockFetch as typeof globalThis.fetch;

		const { store, entries } = createMockStore([
			{
				id: cachedPage.id,
				digest: cachedPage.last_edited_time,
				data: { cached: true },
			},
			{
				id: "deleted-page-id",
				digest: "2026-01-01T00:00:00.000Z",
				data: {},
			},
		]);

		const loader = notionLoader({
			auth: "secret_test",
			database_id: "db-1",
			data_source_id: "ds-1",
			concurrency: 2,
			fetch: mockFetch,
		});

		await loader.load({
			store,
			logger: createLogger(),
			parseData: async ({ data }) => data,
		} as unknown as LoaderContext);

		expect(entries.has("deleted-page-id")).toBe(false);
		expect(entries.get(cachedPage.id)?.data).toEqual({ cached: true });
		expect(entries.size).toBe(4);

		const expectedSavePath = path.resolve(
			process.cwd(),
			"src",
			"assets/images/notion",
		);
		const rootDirEnsures = ensureDirSpy.mock.calls.filter(
			([dirArg]) => dirArg === expectedSavePath,
		);
		expect(rootDirEnsures).toHaveLength(1);
		expect(existsSyncSpy).not.toHaveBeenCalled();
		expect(ensureDirSyncSpy).not.toHaveBeenCalled();
	});
});
