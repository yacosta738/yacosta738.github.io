import * as path from "node:path";
import { Client, isFullPage, iteratePaginatedAPI } from "@notionhq/client";
import type { Loader } from "astro/loaders";
import { dim } from "kleur/colors";

import { resolveDataSourceForDatabase } from "./data-source.js";
import { propertiesSchemaForDatabase } from "./database-properties.js";
import { ensureDirOnce, VIRTUAL_CONTENT_ROOT } from "./image.js";
import {
	buildProcessor,
	NotionPageRenderer,
	type RehypePlugin,
} from "./render.js";
import { notionPageSchema } from "./schemas/page.js";
import * as transformedPropertySchema from "./schemas/transformed-properties.js";
import type { ClientOptions, QueryDatabaseParameters } from "./types.js";

export interface NotionLoaderOptions
	extends Pick<
			ClientOptions,
			"auth" | "timeoutMs" | "baseUrl" | "notionVersion" | "fetch" | "agent"
		>,
		Pick<
			QueryDatabaseParameters,
			"data_source_id" | "filter_properties" | "sorts" | "filter" | "in_trash"
		> {
	database_id: string;
	/**
	 * Pass rehype plugins to customize how the Notion output HTML is processed.
	 * You can import and apply the plugin function (recommended), or pass the plugin name as a string.
	 */
	rehypePlugins?: Array<
		RehypePlugin | string | readonly [RehypePlugin | string, unknown]
	>;
	/**
	 * The name of the collection, only used for logging and debugging purposes.
	 * Useful for multiple loaders to differentiate their logs.
	 */
	collectionName?: string;
	/**
	 * The path to save the images.
	 * Defaults to 'public'.
	 */
	publicPath?: string;
	/**
	 * MUST STORED IN `src` TO BE PROCESSED PROPERLY
	 * The path to save the images relative to `src`.
	 * Defaults to 'assets/images/notion'.
	 */
	imageSavePath?: string;
	/**
	 * Whether to cache images in the data.
	 * Defaults to `false`.
	 */
	experimentalCacheImageInData?: boolean;
	/**
	 * The root alias for the images.
	 * Defaults to `src`.
	 */
	experimentalRootSourceAlias?: string;
	/**
	 * Maximum number of Notion pages to render concurrently.
	 * Defaults to `4`.
	 */
	concurrency?: number;
}

const DEFAULT_IMAGE_SAVE_PATH = "assets/images/notion";
const DEFAULT_CONCURRENCY = 4;

async function runWithConcurrency(
	tasks: ReadonlyArray<() => Promise<void>>,
	concurrency: number,
): Promise<void> {
	if (tasks.length === 0) {
		return;
	}

	let nextIndex = 0;
	const workerCount = Math.min(concurrency, tasks.length);
	const workers = Array.from({ length: workerCount }, async () => {
		while (nextIndex < tasks.length) {
			const task = tasks[nextIndex++];
			if (task) {
				await task();
			}
		}
	});

	await Promise.all(workers);
}

type RehypePluginConfig = NonNullable<
	NotionLoaderOptions["rehypePlugins"]
>[number];

function isRehypePluginTuple(
	config: RehypePluginConfig,
): config is readonly [RehypePlugin | string, unknown] {
	return Array.isArray(config);
}

/**
 * Notion loader for the Astro Content Layer API.
 *
 * It allows you to load pages from a Notion database then render them as pages in a collection.
 *
 * @param options Takes in same options as `notionClient.databases.query` and `Client` constructor.
 *
 * @example
 * // src/content/config.ts
 * import { defineCollection } from "astro:content";
 * import { notionLoader } from "notion-astro-loader";
 *
 * const database = defineCollection({
 *   loader: notionLoader({
 *     auth: import.meta.env.NOTION_TOKEN,
 *     database_id: import.meta.env.NOTION_DATABASE_ID,
 *     filter: {
 *       property: "Hidden",
 *       checkbox: { equals: false },
 *     }
 *   }),
 * });
 */
export function notionLoader({
	database_id,
	data_source_id,
	filter_properties,
	sorts,
	filter,
	in_trash,
	collectionName,
	imageSavePath = DEFAULT_IMAGE_SAVE_PATH,
	rehypePlugins = [],
	experimentalCacheImageInData = false,
	experimentalRootSourceAlias = "src",
	concurrency = DEFAULT_CONCURRENCY,
	...clientOptions
}: NotionLoaderOptions): Loader {
	const maxConcurrency =
		Number.isFinite(concurrency) && concurrency >= 1
			? Math.floor(concurrency)
			: DEFAULT_CONCURRENCY;
	const notionClient = new Client(clientOptions);
	let dataSourcePromise:
		| Promise<Awaited<ReturnType<typeof resolveDataSourceForDatabase>>>
		| undefined;

	const resolveDataSource = async () => {
		dataSourcePromise ??= resolveDataSourceForDatabase(
			notionClient,
			database_id,
			{ dataSourceId: data_source_id },
		);

		return dataSourcePromise;
	};

	const resolvedRehypePlugins = Promise.all(
		rehypePlugins.map(async (config) => {
			let plugin: RehypePlugin | string;
			let options: unknown;
			if (isRehypePluginTuple(config)) {
				[plugin, options] = config;
			} else {
				plugin = config;
			}

			if (typeof plugin === "string") {
				plugin = (await import(/* @vite-ignore */ plugin))
					.default as RehypePlugin;
			}
			return [plugin, options] as const;
		}),
	);
	const processor = buildProcessor(resolvedRehypePlugins);

	return {
		name: collectionName ? `notion-loader/${collectionName}` : "notion-loader",
		createSchema: async () => ({
			schema: notionPageSchema({
				properties: await propertiesSchemaForDatabase(
					notionClient,
					database_id,
					data_source_id,
				),
			}),
			types: "",
		}),
		async load(ctx) {
			const { store, logger: log_db, parseData } = ctx;
			const dataSource = await resolveDataSource();

			const existingPageIds = new Set<string>(store.keys());
			const renderTasks: Array<() => Promise<void>> = [];
			const ensuredDirs = new Map<string, Promise<void>>();
			const realSavePath = path.resolve(process.cwd(), "src", imageSavePath);

			const storeInfo = dim(`found ${existingPageIds.size} pages in store`);
			log_db.info(`Loading database ${storeInfo}`);

			const pages = iteratePaginatedAPI(notionClient.dataSources.query, {
				data_source_id: dataSource.id,
				filter_properties,
				sorts,
				filter,
				in_trash,
				result_type: "page",
			});
			let pageCount = 0;

			for await (const page of pages) {
				if (!isFullPage(page)) {
					continue;
				}

				pageCount++;

				const log_pg = log_db.fork(`${log_db.label}/${page.id.slice(0, 6)}`);

				// Create metadata for logging
				const titleProp = Object.entries(page.properties).find(
					([_, property]) => property.type === "title",
				);
				const pageTitle = transformedPropertySchema.title.safeParse(
					titleProp ? titleProp[1] : {},
				);
				const titleLabel = pageTitle.success
					? `"${pageTitle.data}"`
					: "Untitled";
				const pageMetadata = [
					titleLabel,
					`(last edited ${page.last_edited_time.slice(0, 10)})`,
				].join(" ");

				const isCached = existingPageIds.delete(page.id);
				const existingPage = store.get(page.id);

				if (existingPage?.digest === page.last_edited_time) {
					log_pg.debug(`Skipped page ${dim(pageMetadata)}`);
				} else {
					await ensureDirOnce(realSavePath, ensuredDirs);

					const renderer = new NotionPageRenderer(
						notionClient,
						page,
						realSavePath,
						log_pg,
						ensuredDirs,
					);

					const data = await parseData(
						await renderer.getPageData(
							experimentalCacheImageInData,
							experimentalRootSourceAlias,
						),
					);

					renderTasks.push(async () => {
						try {
							const rendered = await renderer.render(processor);
							store.set({
								id: page.id,
								digest: page.last_edited_time,
								data,
								rendered,
								filePath: `${VIRTUAL_CONTENT_ROOT}/${page.id}.md`, // Not important — just needs to exist.
								assetImports: rendered?.metadata.imagePaths,
							});
						} catch (error) {
							log_pg.error(
								`Render failed for page ${page.id}: ${error instanceof Error ? error.message : String(error)}`,
							);
						}
					});

					log_pg.info(
						`${isCached ? "Updated" : "Created"} page ${dim(pageMetadata)}`,
					);
				}
			}

			// Remove any pages that have been deleted
			for (const deletedPageId of existingPageIds) {
				const log_pg = log_db.fork(
					`${log_db.label}/${deletedPageId.slice(0, 6)}`,
				);

				store.delete(deletedPageId);
				log_pg.info("Deleted page");
			}

			const fetchInfo = dim(`fetched ${pageCount} pages from API`);
			log_db.info(`Loaded database ${fetchInfo}`);

			if (renderTasks.length === 0) {
				return;
			}

			// Wait for rendering to complete within the concurrency limit
			log_db.info(`Rendering ${renderTasks.length} updated pages`);
			await runWithConcurrency(renderTasks, maxConcurrency);
			log_db.info(`Rendered ${renderTasks.length} pages`);
		},
	};
}
