import type {
	HtmlElementNode,
	ListNode,
	TextNode,
} from "@jsdevtools/rehype-toc";
import { toc as rehypeToc } from "@jsdevtools/rehype-toc";
import {
	type BlockObjectResponse,
	type Client,
	isFullBlock,
} from "@notionhq/client";
import type { AstroIntegrationLogger, MarkdownHeading } from "astro";
import type { ParseDataOptions } from "astro/loaders";
// #region Processor
import * as fse from "fs-extra";
import { dim } from "kleur/colors";
import notionRehype from "notion-rehype-k";
import rehypeKatex from "rehype-katex";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import { type Plugin, unified } from "unified";
import type { VFile } from "vfile";

import {
	type ConcurrencyLimiter,
	createConcurrencyLimiter,
	DEFAULT_IMAGE_CONCURRENCY,
	DEFAULT_NOTION_CONCURRENCY,
} from "./concurrency.js";
import { fileToUrl } from "./format.js";
import { saveImageFromAWS, transformImagePathForCover } from "./image.js";
import { rehypeImages } from "./rehype/rehype-images.js";
import type {
	FileObject,
	NotionPageData,
	PageObjectResponse,
} from "./types.js";

const baseProcessor = unified()
	.use(notionRehype, {}) // Parse Notion blocks to rehype AST
	.use(rehypeSlug)
	.use(rehypeKatex) // Then you can use any rehype plugins to enrich the AST
	.use(rehypeStringify); // Turn AST to HTML string

export type RehypePlugin = Plugin<unknown[]>;

export function buildProcessor(
	rehypePlugins: Promise<ReadonlyArray<readonly [RehypePlugin, unknown]>>,
) {
	return async function process(blocks: unknown[], imagePaths: string[]) {
		let headings: MarkdownHeading[] = [];
		const plugins = await rehypePlugins;

		let processor = baseProcessor().use(rehypeToc, {
			customizeTOC(toc) {
				headings = extractTocHeadings(toc);
				return false;
			},
		});
		for (const [plugin, options] of plugins) {
			processor = processor.use(plugin, options);
		}
		processor = processor.use(rehypeImages(), { imagePaths });

		const vFile = (await processor.process({ data: blocks } as Record<
			string,
			unknown
		>)) as VFile;
		return { vFile, headings };
	};
}

// #endregion

interface FetchedImageResult {
	url: string;
	localPath?: string;
}

interface BlockTreeResult {
	blocks: unknown[];
	imagePaths: string[];
}

export interface RenderConcurrencyPools {
	notionPool: ConcurrencyLimiter;
	imagePool: ConcurrencyLimiter;
}

async function listDirectChildBlocks(
	client: Client,
	blockId: string,
	notionPool: ConcurrencyLimiter,
): Promise<BlockObjectResponse[]> {
	const blocks: BlockObjectResponse[] = [];
	let startCursor: string | undefined;

	do {
		const response = await notionPool(() =>
			client.blocks.children.list({
				block_id: blockId,
				start_cursor: startCursor,
			}),
		);
		for (const block of response.results) {
			if (isFullBlock(block)) {
				blocks.push(block);
			}
		}
		startCursor =
			response.has_more && response.next_cursor
				? response.next_cursor
				: undefined;
	} while (startCursor);

	return blocks;
}

/**
 * Recursively fetches all blocks in a Notion page using bounded concurrency
 * while preserving exact block order and deterministic document-order imagePaths.
 */
async function fetchBlockTree(
	client: Client,
	blockId: string,
	fetchImage: (file: FileObject) => Promise<FetchedImageResult>,
	notionPool: ConcurrencyLimiter,
): Promise<BlockTreeResult> {
	const directBlocks = await listDirectChildBlocks(client, blockId, notionPool);

	const resolvedBlocks = await Promise.all(
		directBlocks.map(async (block) => {
			const childTreePromise = block.has_children
				? fetchBlockTree(client, block.id, fetchImage, notionPool)
				: undefined;
			const imagePromise =
				block.type === "image" ? fetchImage(block.image) : undefined;

			const [childTree, imageResult] = await Promise.all([
				childTreePromise,
				imagePromise,
			]);

			if (childTree) {
				// @ts-expect-error -- block type narrowing not supported for dynamic property access
				block[block.type].children = childTree.blocks;
			}

			const imagePaths: string[] = [];
			if (childTree) {
				imagePaths.push(...childTree.imagePaths);
			}

			if (block.type === "image" && imageResult) {
				if (imageResult.localPath) {
					imagePaths.push(imageResult.localPath);
				}
				// notion-rehype-k incorrectly expects "file" to be a string instead of an object
				return {
					block: {
						...block,
						image: {
							type: block.image.type,
							[block.image.type]: imageResult.url,
							caption: block.image.caption,
						},
					},
					imagePaths,
				};
			}

			return { block, imagePaths };
		}),
	);

	return {
		blocks: resolvedBlocks.map((entry) => entry.block),
		imagePaths: resolvedBlocks.flatMap((entry) => entry.imagePaths),
	};
}

function extractTocHeadings(toc: HtmlElementNode): MarkdownHeading[] {
	if (toc.tagName !== "nav") {
		throw new Error(`Expected nav, got ${toc.tagName}`);
	}

	function listElementToTree(ol: ListNode, depth: number): MarkdownHeading[] {
		if (!ol.children || ol.children.length === 0) {
			return [];
		}
		return ol.children.flatMap((li) => {
			const [_link, subList] = li.children ?? [];
			const link = _link as HtmlElementNode | undefined;

			const currentHeading: MarkdownHeading = {
				depth,
				text: (link?.children?.[0] as TextNode)?.value ?? "",
				slug: link?.properties?.href?.slice(1) ?? "",
			};

			let headings = [currentHeading];
			if (subList) {
				headings = headings.concat(
					listElementToTree(subList as ListNode, depth + 1),
				);
			}
			return headings;
		});
	}

	return listElementToTree(toc.children?.[0] as ListNode, 1);
}

export interface RenderedNotionEntry {
	html: string;
	metadata: {
		imagePaths: string[];
		headings: MarkdownHeading[];
	};
}

export class NotionPageRenderer {
	readonly #imageAnalytics: Record<"download" | "cached", number> = {
		download: 0,
		cached: 0,
	};
	readonly #logger: AstroIntegrationLogger;
	readonly #notionPool: ConcurrencyLimiter;
	readonly #imagePool: ConcurrencyLimiter;
	#coverImagePromise: Promise<FetchedImageResult> | undefined;

	/**
	 * @param client Notion API client.
	 * @param page Notion page object including page ID and properties. Does not include blocks.
	 * @param parentLogger Logger to use for logging messages.
	 */
	constructor(
		private readonly client: Client,
		private readonly page: PageObjectResponse,
		public readonly imageSavePath: string,
		logger: AstroIntegrationLogger,
		pools?: RenderConcurrencyPools,
	) {
		this.#logger = logger.fork(`${logger.label}/render`);
		this.#notionPool =
			pools?.notionPool ?? createConcurrencyLimiter(DEFAULT_NOTION_CONCURRENCY);
		this.#imagePool =
			pools?.imagePool ?? createConcurrencyLimiter(DEFAULT_IMAGE_CONCURRENCY);
	}

	/**
	 * Return page properties for Astro to use.
	 */
	async getPageData(
		transformCoverImage = false,
		rootAlias = "src",
	): Promise<ParseDataOptions<NotionPageData>> {
		const { page } = this;
		let cover = page.cover;
		// transform cover image file
		if (cover && transformCoverImage && cover.type === "file") {
			const coverPromise = this.#fetchImage(cover);
			this.#coverImagePromise = coverPromise;
			const coverResult = await coverPromise;
			const transformedUrl = `${rootAlias}/${transformImagePathForCover(coverResult.url)}`;
			cover = {
				...cover,
				file: {
					...cover.file,
					url: transformedUrl,
				},
			};
		}
		return {
			id: page.id,
			data: {
				icon: page.icon,
				cover,
				in_trash: page.in_trash,
				url: page.url,
				public_url: page.public_url,
				properties: page.properties,
			},
		};
	}

	/**
	 * Return rendered HTML for the page.
	 * @param process Processor function to transform Notion blocks into HTML.
	 * This is created once for all pages then shared.
	 */
	async render(
		process: ReturnType<typeof buildProcessor>,
	): Promise<RenderedNotionEntry | undefined> {
		this.#logger.debug("Rendering page");

		try {
			const { blocks, imagePaths: blockImagePaths } = await fetchBlockTree(
				this.client,
				this.page.id,
				this.#fetchImage,
				this.#notionPool,
			);
			const coverImage = this.#coverImagePromise
				? await this.#coverImagePromise
				: undefined;
			const imagePaths = coverImage?.localPath
				? [coverImage.localPath, ...blockImagePaths]
				: blockImagePaths;

			if (
				this.#imageAnalytics.download > 0 ||
				this.#imageAnalytics.cached > 0
			) {
				this.#logger.info(
					[
						`Found ${this.#imageAnalytics.download} images to download`,
						this.#imageAnalytics.cached > 0 &&
							dim(`${this.#imageAnalytics.cached} already cached`),
					].join(" "),
				);
			}

			const { vFile, headings } = await process(blocks, imagePaths);

			this.#logger.debug("Rendered page");

			return {
				html: vFile.toString(),
				metadata: {
					headings,
					imagePaths,
				},
			};
		} catch (error) {
			this.#logger.error(`Failed to render: ${getErrorMessage(error)}`);
			throw error;
		}
	}

	/**
	 * Helper function to convert remote Notion images into local images in Astro.
	 * @param imageFileObject Notion file object representing an image.
	 * @returns Resolved URL and optional local path when saved locally.
	 */
	readonly #fetchImage: (
		imageFileObject: FileObject,
	) => Promise<FetchedImageResult> = async (imageFileObject) => {
		try {
			// only file type will be processed
			if (imageFileObject.type === "external") {
				return { url: imageFileObject.external.url };
			}

			fse.ensureDirSync(this.imageSavePath);

			// File needs to be downloaded to a specified local directory.
			const imageUrl = await this.#imagePool(() =>
				saveImageFromAWS(imageFileObject.file.url, this.imageSavePath, {
					log: (message) => {
						this.#logger.debug(message);
					},
					tag: (type) => {
						this.#imageAnalytics[type]++;
					},
				}),
			);
			return { url: imageUrl, localPath: imageUrl };
		} catch (error) {
			this.#logger.error(`Failed to fetch image: ${getErrorMessage(error)}`);
			// Fall back to using the remote URL directly.
			const fallbackUrl = fileToUrl(imageFileObject);
			if (!fallbackUrl) {
				throw new Error("Image object does not contain a usable URL");
			}
			return { url: fallbackUrl };
		}
	};
}

function getErrorMessage(error: unknown): string {
	if (error instanceof Error) {
		return error.message;
	}
	if (typeof error === "string") {
		return error;
	}
	return "Unknown error";
}
