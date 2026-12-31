import * as os from "node:os";
import * as path from "node:path";
import type {
	BlockObjectResponse,
	Client,
	DataSourceObjectResponse,
	PageObjectResponse,
} from "@notionhq/client";
import type { AstroIntegrationLogger } from "astro";
import type { LoaderContext } from "astro/loaders";
import * as fse from "fs-extra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { propertiesSchemaForDatabase } from "../src/database-properties.js";
import { saveImageFromAWS, transformImagePathForCover } from "../src/image.js";
import { notionLoader } from "../src/loader.js";
import { buildProcessor } from "../src/render.js";

const mockClientInstances: MockNotionClient[] = [];

interface MockNotionClient {
	databases: {
		retrieve: ReturnType<typeof vi.fn>;
	};
	dataSources: {
		retrieve: ReturnType<typeof vi.fn>;
		query: ReturnType<typeof vi.fn>;
	};
	blocks: {
		children: {
			list: ReturnType<typeof vi.fn>;
		};
	};
}

let activeMockFactory: () => MockNotionClient;

vi.mock("@notionhq/client", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@notionhq/client")>();
	return {
		...actual,
		Client: vi.fn(function MockClient() {
			const instance = activeMockFactory();
			mockClientInstances.push(instance);
			return instance;
		}),
	};
});

const delay = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

function createMockLogger(
	label = "notion-loader",
	errors: string[] = [],
): AstroIntegrationLogger {
	const logger = {
		label,
		options: { dest: { write: () => true }, level: "silent" as const },
		fork: (nextLabel: string) => createMockLogger(nextLabel, errors),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn((message: string) => {
			errors.push(message);
		}),
		debug: vi.fn(),
	};
	return logger as unknown as AstroIntegrationLogger;
}

interface StoredEntry {
	id: string;
	digest?: string;
	data: Record<string, unknown>;
	rendered?: {
		html: string;
		metadata: {
			headings: Array<{ depth: number; text: string; slug: string }>;
			imagePaths: string[];
		};
	};
	filePath?: string;
	assetImports?: string[];
}

function createMockLoaderContext(errors: string[] = []) {
	const entries = new Map<string, StoredEntry>();
	const store = {
		keys: () => entries.keys(),
		get: (id: string) => entries.get(id),
		set: (entry: StoredEntry) => {
			entries.set(entry.id, entry);
			return true;
		},
		delete: (id: string) => {
			entries.delete(id);
		},
	};
	const ctx = {
		store,
		logger: createMockLogger("notion-loader", errors),
		parseData: async ({
			data,
		}: {
			id: string;
			data: Record<string, unknown>;
		}) => data,
	} as unknown as LoaderContext;

	return { ctx, entries };
}

function makeRichText(content: string) {
	return [
		{
			type: "text" as const,
			text: { content, link: null },
			annotations: {
				bold: false,
				italic: false,
				strikethrough: false,
				underline: false,
				code: false,
				color: "default" as const,
			},
			plain_text: content,
			href: null,
		},
	];
}

function makeBaseBlock(id: string, hasChildren = false) {
	return {
		object: "block" as const,
		id,
		parent: { type: "page_id" as const, page_id: "page-parent" },
		created_time: "2026-01-01T00:00:00.000Z",
		last_edited_time: "2026-01-01T00:00:00.000Z",
		created_by: { object: "user" as const, id: "user-1" },
		last_edited_by: { object: "user" as const, id: "user-1" },
		has_children: hasChildren,
		archived: false,
		in_trash: false,
	};
}

function makeHeadingBlock(id: string, text: string, level: 1 | 2 | 3 = 2) {
	const type = `heading_${level}` as const;
	return {
		...makeBaseBlock(id, false),
		type,
		[type]: {
			rich_text: makeRichText(text),
			is_toggleable: false,
			color: "default" as const,
		},
	} as unknown as BlockObjectResponse;
}

function makeParagraphBlock(id: string, text: string, hasChildren = false) {
	return {
		...makeBaseBlock(id, hasChildren),
		type: "paragraph" as const,
		paragraph: {
			rich_text: makeRichText(text),
			color: "default" as const,
		},
	} as unknown as BlockObjectResponse;
}

function makeToggleBlock(id: string, text: string) {
	return {
		...makeBaseBlock(id, true),
		type: "toggle" as const,
		toggle: {
			rich_text: makeRichText(text),
			color: "default" as const,
		},
	} as unknown as BlockObjectResponse;
}

function makeImageBlock(
	id: string,
	url: string,
	kind: "file" | "external" = "file",
	caption = "",
) {
	return {
		...makeBaseBlock(id, false),
		type: "image" as const,
		image:
			kind === "file"
				? {
						type: "file" as const,
						file: {
							url,
							expiry_time: "2026-12-31T00:00:00.000Z",
						},
						caption: caption ? makeRichText(caption) : [],
					}
				: {
						type: "external" as const,
						external: { url },
						caption: caption ? makeRichText(caption) : [],
					},
	} as unknown as BlockObjectResponse;
}

function makeS3ImageUrl(parentId: string, objId: string, fileName: string) {
	return `https://prod-files-secure.s3.us-west-2.amazonaws.com/${parentId}/${objId}/${fileName}?X-Amz-Expires=3600`;
}

function makePage(
	id: string,
	title: string,
	coverUrl?: string,
): PageObjectResponse {
	return {
		object: "page",
		id,
		created_time: "2026-01-01T00:00:00.000Z",
		last_edited_time: "2026-01-02T00:00:00.000Z",
		created_by: { object: "user", id: "user-1" },
		last_edited_by: { object: "user", id: "user-1" },
		cover: coverUrl
			? {
					type: "file",
					file: {
						url: coverUrl,
						expiry_time: "2026-12-31T00:00:00.000Z",
					},
				}
			: null,
		icon: null,
		parent: { type: "data_source_id", data_source_id: "ds-1" },
		archived: false,
		in_trash: false,
		url: `https://www.notion.so/${id}`,
		public_url: null,
		properties: {
			Name: {
				id: "title",
				type: "title",
				title: makeRichText(title),
			},
		},
	} as unknown as PageObjectResponse;
}

function makeDatabaseResponse(databaseId = "db-1", dataSourceId = "ds-1") {
	return {
		object: "database" as const,
		id: databaseId,
		data_sources: [{ id: dataSourceId, name: "Default" }],
		title: makeRichText("Blog"),
		description: [],
		icon: null,
		cover: null,
		created_time: "2026-01-01T00:00:00.000Z",
		last_edited_time: "2026-01-01T00:00:00.000Z",
		created_by: { object: "user" as const, id: "user-1" },
		last_edited_by: { object: "user" as const, id: "user-1" },
		url: `https://www.notion.so/${databaseId}`,
		public_url: null,
		archived: false,
		in_trash: false,
		is_inline: false,
		parent: { type: "workspace" as const, workspace: true },
	};
}

function makeDataSourceResponse(
	dataSourceId = "ds-1",
	databaseId = "db-1",
): DataSourceObjectResponse {
	return {
		object: "data_source",
		id: dataSourceId,
		title: makeRichText("Blog"),
		description: [],
		icon: null,
		cover: null,
		created_time: "2026-01-01T00:00:00.000Z",
		last_edited_time: "2026-01-01T00:00:00.000Z",
		created_by: { object: "user", id: "user-1" },
		last_edited_by: { object: "user", id: "user-1" },
		url: `https://www.notion.so/${dataSourceId}`,
		public_url: null,
		archived: false,
		in_trash: false,
		is_inline: false,
		parent: { type: "database_id", database_id: databaseId },
		database_parent: { type: "workspace", workspace: true },
		properties: {
			Name: {
				id: "title",
				name: "Name",
				description: null,
				type: "title",
				title: {},
			},
		},
	} as unknown as DataSourceObjectResponse;
}

/**
 * Reference sequential runner mirroring the pre-optimization loader behavior
 * (sequential data source lookup in createSchema and load, sequential cover fetch
 * during pagination, and sequential recursive listBlocks).
 */
async function runSequentialBaseline(params: {
	client: MockNotionClient;
	databaseId: string;
	imageSavePath: string;
	cacheCover: boolean;
	includeSchema?: boolean;
}) {
	const {
		client,
		databaseId,
		imageSavePath,
		cacheCover,
		includeSchema = false,
	} = params;

	const resolveDataSourceSeq = async () => {
		const db = await client.databases.retrieve({ database_id: databaseId });
		return client.dataSources.retrieve({
			data_source_id: db.data_sources[0].id,
		});
	};

	if (includeSchema) {
		await resolveDataSourceSeq();
	}

	const dataSource = await resolveDataSourceSeq();
	const queryResp = await client.dataSources.query({
		data_source_id: dataSource.id,
		result_type: "page",
	});

	const processor = buildProcessor(Promise.resolve([]));
	const realSavePath = path.resolve(process.cwd(), "src", imageSavePath);
	const results = new Map<string, StoredEntry>();

	for (const page of queryResp.results as PageObjectResponse[]) {
		const imagePaths: string[] = [];
		const fetchImageSeq = async (
			file:
				| { type: "external"; external: { url: string } }
				| { type: "file"; file: { url: string } },
		): Promise<string> => {
			if (file.type === "external") {
				return file.external.url;
			}
			fse.ensureDirSync(realSavePath);
			const saved = await saveImageFromAWS(file.file.url, realSavePath);
			imagePaths.push(saved);
			return saved;
		};

		let cover = page.cover;
		if (cover && cacheCover && cover.type === "file") {
			const transformedUrl = `src/${transformImagePathForCover(await fetchImageSeq(cover))}`;
			cover = {
				...cover,
				file: { ...cover.file, url: transformedUrl },
			};
		}

		const listBlocksSeq = async (blockId: string): Promise<unknown[]> => {
			const resp = await client.blocks.children.list({ block_id: blockId });
			const out: unknown[] = [];
			for (const block of resp.results as BlockObjectResponse[]) {
				const cloned = structuredClone(block);
				if (cloned.has_children) {
					const children = await listBlocksSeq(cloned.id);
					// @ts-expect-error -- dynamic block type property
					cloned[cloned.type].children = children;
				}
				if (cloned.type === "image") {
					const url = await fetchImageSeq(cloned.image);
					out.push({
						...cloned,
						image: {
							type: cloned.image.type,
							[cloned.image.type]: url,
							caption: cloned.image.caption,
						},
					});
				} else {
					out.push(cloned);
				}
			}
			return out;
		};

		const blocks = await listBlocksSeq(page.id);
		const { vFile, headings } = await processor(blocks, imagePaths);
		results.set(page.id, {
			id: page.id,
			digest: page.last_edited_time,
			data: {
				icon: page.icon,
				cover,
				in_trash: page.in_trash,
				url: page.url,
				public_url: page.public_url,
				properties: page.properties,
			},
			rendered: {
				html: vFile.toString(),
				metadata: {
					headings,
					imagePaths,
				},
			},
			filePath: `src/content/notion/${page.id}.md`,
			assetImports: imagePaths,
		});
	}

	return results;
}

describe("notionLoader concurrency pools and memoized data-source lookup", () => {
	let tempRoot: string;
	let originalCwd: string;

	beforeEach(() => {
		mockClientInstances.length = 0;
		originalCwd = process.cwd();
		tempRoot = fse.mkdtempSync(path.join(os.tmpdir(), "notion-loader-test-"));
		process.chdir(tempRoot);
	});

	afterEach(() => {
		process.chdir(originalCwd);
		fse.removeSync(tempRoot);
		vi.restoreAllMocks();
	});

	it("memoizes databases.retrieve and dataSources.retrieve across createSchema and load, and retries after rejection", async () => {
		let failFirst = true;
		const databasesRetrieve = vi.fn(async () => {
			if (failFirst) {
				failFirst = false;
				throw new Error("Transient Notion error");
			}
			return makeDatabaseResponse();
		});
		const dataSourcesRetrieve = vi.fn(async () => makeDataSourceResponse());
		const dataSourcesQuery = vi.fn(async () => ({
			results: [makePage("page-1", "Hello")],
			has_more: false,
			next_cursor: null,
		}));
		const blocksList = vi.fn(async () => ({
			results: [makeParagraphBlock("b-1", "Body")],
			has_more: false,
			next_cursor: null,
		}));

		activeMockFactory = () => ({
			databases: { retrieve: databasesRetrieve },
			dataSources: { retrieve: dataSourcesRetrieve, query: dataSourcesQuery },
			blocks: { children: { list: blocksList } },
		});

		const loader = notionLoader({
			auth: "test-token",
			database_id: "db-1",
		});

		// First call fails and must clear cached dataSourcePromise
		await expect(loader.createSchema?.()).rejects.toThrow(
			"Transient Notion error",
		);
		expect(databasesRetrieve).toHaveBeenCalledTimes(1);
		expect(dataSourcesRetrieve).toHaveBeenCalledTimes(0);

		// Retry createSchema + load on the same loader instance
		databasesRetrieve.mockClear();
		dataSourcesRetrieve.mockClear();

		await loader.createSchema?.();
		const { ctx, entries } = createMockLoaderContext();
		await loader.load(ctx);

		expect(databasesRetrieve).toHaveBeenCalledTimes(1);
		expect(dataSourcesRetrieve).toHaveBeenCalledTimes(1);
		expect(entries.size).toBe(1);

		// Direct backward-compatible call to propertiesSchemaForDatabase still works
		const directClient = mockClientInstances[0] as unknown as Client;
		const schema = await propertiesSchemaForDatabase(directClient, "db-1");
		expect(schema.shape).toHaveProperty("Name");
		expect(databasesRetrieve).toHaveBeenCalledTimes(2);
		expect(dataSourcesRetrieve).toHaveBeenCalledTimes(2);
	});

	it("enforces notionConcurrency and imageConcurrency caps and deduplicates duplicate S3 image URLs", async () => {
		const notionLimit = 2;
		const imageLimit = 3;

		let activeBlockCalls = 0;
		let maxBlockCalls = 0;
		let activeFetchCalls = 0;
		let maxFetchCalls = 0;
		const fetchedUrls: string[] = [];

		const sharedUrl = makeS3ImageUrl("shared-parent", "shared-obj", "hero.png");
		const pages = Array.from({ length: 4 }, (_, pageIdx) =>
			makePage(
				`page-${pageIdx}`,
				`Page ${pageIdx}`,
				// First two pages share the exact same cover S3 URL
				pageIdx < 2
					? sharedUrl
					: makeS3ImageUrl(`cover-${pageIdx}`, `obj-${pageIdx}`, "cover.png"),
			),
		);

		const blocksByParent = new Map<string, BlockObjectResponse[]>();
		for (let p = 0; p < pages.length; p++) {
			const pageId = `page-${p}`;
			const containerIds = Array.from(
				{ length: 3 },
				(_, c) => `${pageId}-toggle-${c}`,
			);
			blocksByParent.set(
				pageId,
				containerIds.map((cid, c) => makeToggleBlock(cid, `Toggle ${c}`)),
			);
			for (let c = 0; c < containerIds.length; c++) {
				const cid = containerIds[c] as string;
				// Include duplicate sharedUrl across multiple blocks + unique images
				const imgUrl =
					c === 0
						? sharedUrl
						: makeS3ImageUrl(`p-${p}`, `img-${p}-${c}`, `pic-${c}.png`);
				blocksByParent.set(cid, [makeImageBlock(`${cid}-img`, imgUrl)]);
			}
		}

		activeMockFactory = () => ({
			databases: { retrieve: vi.fn(async () => makeDatabaseResponse()) },
			dataSources: {
				retrieve: vi.fn(async () => makeDataSourceResponse()),
				query: vi.fn(async () => ({
					results: pages,
					has_more: false,
					next_cursor: null,
				})),
			},
			blocks: {
				children: {
					list: vi.fn(async ({ block_id }: { block_id: string }) => {
						activeBlockCalls++;
						maxBlockCalls = Math.max(maxBlockCalls, activeBlockCalls);
						await delay(15);
						activeBlockCalls--;
						return {
							results: blocksByParent.get(block_id) ?? [],
							has_more: false,
							next_cursor: null,
						};
					}),
				},
			},
		});

		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: string | URL | Request) => {
				const url = String(input);
				activeFetchCalls++;
				maxFetchCalls = Math.max(maxFetchCalls, activeFetchCalls);
				fetchedUrls.push(url);
				await delay(20);
				activeFetchCalls--;
				return new Response(new Uint8Array([137, 80, 78, 71]), {
					status: 200,
					headers: { "content-type": "image/png" },
				});
			}),
		);

		const loader = notionLoader({
			auth: "test-token",
			database_id: "db-1",
			experimentalCacheImageInData: true,
			notionConcurrency: notionLimit,
			imageConcurrency: imageLimit,
		});

		const { ctx, entries } = createMockLoaderContext();
		await loader.load(ctx);

		expect(entries.size).toBe(pages.length);
		expect(maxBlockCalls).toBeGreaterThan(1);
		expect(maxBlockCalls).toBeLessThanOrEqual(notionLimit);
		expect(maxFetchCalls).toBeGreaterThan(1);
		expect(maxFetchCalls).toBeLessThanOrEqual(imageLimit);

		// Duplicate sharedUrl appeared in 2 covers + 4 inline blocks = 6 times,
		// but must trigger only ONE fetch!
		const sharedFetches = fetchedUrls.filter((u) => u === sharedUrl);
		expect(sharedFetches).toHaveLength(1);
	});

	it("preserves remote URL fallback and per-page error logging", async () => {
		const failingImageUrl = makeS3ImageUrl("fail-p", "fail-obj", "broken.png");
		const pages = [
			makePage("page-ok", "Page OK"),
			makePage("page-err", "Page Error"),
		];

		activeMockFactory = () => ({
			databases: { retrieve: vi.fn(async () => makeDatabaseResponse()) },
			dataSources: {
				retrieve: vi.fn(async () => makeDataSourceResponse()),
				query: vi.fn(async () => ({
					results: pages,
					has_more: false,
					next_cursor: null,
				})),
			},
			blocks: {
				children: {
					list: vi.fn(async ({ block_id }: { block_id: string }) => {
						if (block_id === "page-err") {
							throw new Error("Block API failure");
						}
						return {
							results: [makeImageBlock("img-fail", failingImageUrl, "file")],
							has_more: false,
							next_cursor: null,
						};
					}),
				},
			},
		});

		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("error", { status: 500 })),
		);

		const errors: string[] = [];
		const loader = notionLoader({
			auth: "test-token",
			database_id: "db-1",
		});

		const { ctx, entries } = createMockLoaderContext(errors);
		await loader.load(ctx);

		// page-ok succeeded with remote fallback URL in HTML and empty imagePaths
		const okEntry = entries.get("page-ok");
		expect(okEntry).toBeDefined();
		expect(okEntry?.rendered?.html).toContain(failingImageUrl);
		expect(okEntry?.rendered?.metadata.imagePaths).toEqual([]);

		// page-err was logged and skipped without aborting page-ok
		expect(entries.has("page-err")).toBe(false);
		expect(
			errors.some((msg) =>
				msg.includes("Render failed for page page-err: Block API failure"),
			),
		).toBe(true);
	});

	it("produces byte-for-byte identical HTML, headings, imagePaths, and stored page data compared to the sequential baseline", async () => {
		const pages = [
			makePage(
				"page-a",
				"Article A",
				makeS3ImageUrl("cov-a", "obj-cov-a", "cover-a.png"),
			),
			makePage(
				"page-b",
				"Article B",
				makeS3ImageUrl("cov-b", "obj-cov-b", "cover-b.png"),
			),
		];

		const imgA1 = makeS3ImageUrl("pa", "img-a1", "first.png");
		const imgA2 = makeS3ImageUrl("pa", "img-a2", "nested.png");
		const imgA3 = makeS3ImageUrl("pa", "img-a3", "last.png");
		const imgB1 = makeS3ImageUrl("pb", "img-b1", "only.png");

		const blocksByParent = new Map<string, BlockObjectResponse[]>([
			[
				"page-a",
				[
					makeHeadingBlock("h-a1", "Intro A", 1),
					makeImageBlock("b-img-a1", imgA1, "file", "First caption"),
					makeToggleBlock("t-a1", "Section A"),
					makeImageBlock("b-ext", "https://example.com/ext.png", "external"),
					makeImageBlock("b-img-a3", imgA3, "file", "Last caption"),
				],
			],
			[
				"t-a1",
				[
					makeHeadingBlock("h-a2", "Nested A", 2),
					makeImageBlock("b-img-a2", imgA2, "file", "Nested caption"),
					makeParagraphBlock("p-a1", "Nested paragraph"),
				],
			],
			[
				"page-b",
				[
					makeHeadingBlock("h-b1", "Intro B", 1),
					makeImageBlock("b-img-b1", imgB1, "file", "B caption"),
					makeParagraphBlock("p-b1", "Body B"),
				],
			],
		]);

		// Intentionally invert latencies so later images finish faster than earlier ones,
		// proving deterministic document-order imagePaths even under out-of-order completion.
		const latencyByUrl = new Map<string, number>([
			[imgA1, 35],
			[imgA2, 20],
			[imgA3, 5],
			[imgB1, 10],
		]);

		const createMockClient = (): MockNotionClient => ({
			databases: { retrieve: vi.fn(async () => makeDatabaseResponse()) },
			dataSources: {
				retrieve: vi.fn(async () => makeDataSourceResponse()),
				query: vi.fn(async () => ({
					results: structuredClone(pages),
					has_more: false,
					next_cursor: null,
				})),
			},
			blocks: {
				children: {
					list: vi.fn(async ({ block_id }: { block_id: string }) => {
						await delay(5);
						return {
							results: structuredClone(blocksByParent.get(block_id) ?? []),
							has_more: false,
							next_cursor: null,
						};
					}),
				},
			},
		});

		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: string | URL | Request) => {
				const url = String(input);
				await delay(latencyByUrl.get(url) ?? 15);
				return new Response(new Uint8Array([1, 2, 3, 4]), {
					status: 200,
					headers: { "content-type": "image/png" },
				});
			}),
		);

		// Run sequential baseline into its own clean image dir
		const seqEntries = await runSequentialBaseline({
			client: createMockClient(),
			databaseId: "db-1",
			imageSavePath: "assets/images/seq",
			cacheCover: true,
		});

		// Clean saved images and run bounded-parallel loader into the same relative path
		// so imagePaths and HTML paths are byte-for-byte comparable
		fse.removeSync(path.resolve(tempRoot, "src/assets/images/seq"));

		activeMockFactory = createMockClient;
		const loader = notionLoader({
			auth: "test-token",
			database_id: "db-1",
			imageSavePath: "assets/images/seq",
			experimentalCacheImageInData: true,
			notionConcurrency: 3,
			imageConcurrency: 6,
		});

		const { ctx, entries: parallelEntries } = createMockLoaderContext();
		await loader.load(ctx);

		expect(parallelEntries.size).toBe(seqEntries.size);
		for (const [pageId, baseline] of seqEntries.entries()) {
			const actual = parallelEntries.get(pageId);
			expect(actual).toBeDefined();
			expect(actual?.data).toEqual(baseline.data);
			expect(actual?.rendered?.html).toBe(baseline.rendered?.html);
			expect(actual?.rendered?.metadata.headings).toEqual(
				baseline.rendered?.metadata.headings,
			);
			expect(actual?.rendered?.metadata.imagePaths).toEqual(
				baseline.rendered?.metadata.imagePaths,
			);
			expect(actual?.assetImports).toEqual(baseline.assetImports);
		}
	});

	it("achieves at least 3x wall-clock speedup on benchmark (20ms latency, 6 pages, 6 nested containers/page, 4 images/page)", async () => {
		const LATENCY_MS = 20;
		const PAGE_COUNT = 6;
		const CONTAINERS_PER_PAGE = 6;

		const pages: PageObjectResponse[] = [];
		const blocksByParent = new Map<string, BlockObjectResponse[]>();

		for (let p = 0; p < PAGE_COUNT; p++) {
			const pageId = `bench-page-${p}`;
			// 1 cover image + 3 inline images = 4 images per page
			const coverUrl = makeS3ImageUrl(`bench-p${p}`, `cover-${p}`, "cover.png");
			pages.push(makePage(pageId, `Bench Page ${p}`, coverUrl));

			const topLevelBlocks: BlockObjectResponse[] = [
				makeHeadingBlock(`${pageId}-h1`, `Heading ${p}`, 1),
			];

			for (let c = 0; c < CONTAINERS_PER_PAGE; c++) {
				const containerId = `${pageId}-container-${c}`;
				topLevelBlocks.push(makeToggleBlock(containerId, `Container ${c}`));

				const childBlocks: BlockObjectResponse[] = [
					makeParagraphBlock(`${containerId}-p`, `Text ${p}-${c}`),
				];
				if (c < 3) {
					childBlocks.push(
						makeImageBlock(
							`${containerId}-img`,
							makeS3ImageUrl(`bench-p${p}`, `inline-${p}-${c}`, `img-${c}.png`),
						),
					);
				}
				blocksByParent.set(containerId, childBlocks);
			}

			blocksByParent.set(pageId, topLevelBlocks);
		}

		const createBenchmarkClient = (): MockNotionClient => ({
			databases: {
				retrieve: vi.fn(async () => {
					await delay(LATENCY_MS);
					return makeDatabaseResponse();
				}),
			},
			dataSources: {
				retrieve: vi.fn(async () => {
					await delay(LATENCY_MS);
					return makeDataSourceResponse();
				}),
				query: vi.fn(async () => {
					await delay(LATENCY_MS);
					return {
						results: structuredClone(pages),
						has_more: false,
						next_cursor: null,
					};
				}),
			},
			blocks: {
				children: {
					list: vi.fn(async ({ block_id }: { block_id: string }) => {
						await delay(LATENCY_MS);
						return {
							results: structuredClone(blocksByParent.get(block_id) ?? []),
							has_more: false,
							next_cursor: null,
						};
					}),
				},
			},
		});

		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				await delay(LATENCY_MS);
				return new Response(new Uint8Array([1, 2, 3, 4]), {
					status: 200,
					headers: { "content-type": "image/png" },
				});
			}),
		);

		// 1. Sequential baseline
		const seqStart = performance.now();
		await runSequentialBaseline({
			client: createBenchmarkClient(),
			databaseId: "db-1",
			imageSavePath: "assets/images/bench-seq",
			cacheCover: true,
			includeSchema: true,
		});
		const sequentialMs = performance.now() - seqStart;

		// 2. Post-fix bounded-parallel loader (fresh uncached image directory)
		activeMockFactory = createBenchmarkClient;
		const loader = notionLoader({
			auth: "test-token",
			database_id: "db-1",
			imageSavePath: "assets/images/bench-parallel",
			experimentalCacheImageInData: true,
		});

		const { ctx, entries } = createMockLoaderContext();
		const parallelStart = performance.now();
		await loader.createSchema?.();
		await loader.load(ctx);
		const parallelMs = performance.now() - parallelStart;

		const speedup = sequentialMs / parallelMs;
		console.info(
			`Benchmark (20ms latency, 6 pages, 6 containers/page, 4 images/page): sequential=${sequentialMs.toFixed(1)}ms, bounded-parallel=${parallelMs.toFixed(1)}ms, speedup=${speedup.toFixed(2)}x`,
		);

		expect(entries.size).toBe(PAGE_COUNT);
		expect(speedup).toBeGreaterThanOrEqual(3);
	});
});
