import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Matches Notion S3 file URLs (covers, inline images). */
const NOTION_S3_HOST_RE =
	/^prod-files-secure\.s3\.[a-z0-9-]+\.amazonaws\.com$/i;

/** Matches S3 URLs in HTML attributes (handles &#x26; and &amp; encoded ampersands). */
const S3_URL_IN_HTML_SOURCE = String.raw`https:\/\/prod-files-secure\.s3\.[^"'\s)]+`;

export const createS3UrlRegex = (): RegExp => new RegExp(S3_URL_IN_HTML_SOURCE);

export const containsS3Url = (html: string): boolean =>
	createS3UrlRegex().test(html);

const PUBLIC_SUBDIR = "images/notion";
const COVER_ASSET_SUBDIR = "src/assets/images/notion";
const NON_OPTIMIZED_EXTENSIONS = new Set([".gif", ".svg"]);
const DOWNLOAD_TIMEOUT_MS = 30_000;

export interface DownloadNotionImageOptions {
	pathPrefix?: string;
}

export interface NotionCoverDirs {
	assetDir: string;
	publicDir: string;
}

/** Strip query string and fragment from a URL for safe logging. */
const redactUrl = (url: string): string => url.split("?")[0].split("#")[0];

export const isNotionS3Url = (url: string): boolean => {
	try {
		const parsed = new URL(decodeHtmlEntities(url));
		return (
			parsed.protocol === "https:" && NOTION_S3_HOST_RE.test(parsed.hostname)
		);
	} catch {
		return false;
	}
};

/**
 * Decode HTML entities that appear in URLs within rendered HTML.
 * Notion S3 URLs contain query parameters joined by `&` which rehype encodes.
 */
const decodeHtmlEntities = (str: string): string =>
	str.replaceAll(/&#x26;|&#38;|&amp;/g, "&");

const isSafePathSegment = (segment: string): boolean => {
	if (!segment || segment === "." || segment === "..") {
		return false;
	}
	if (/[/\\]/.test(segment)) {
		return false;
	}
	if (/\p{C}/u.test(segment)) {
		return false;
	}
	return true;
};

/**
 * Derive a stable local filename from a Notion S3 URL.
 *
 * URL structure:
 * https://prod-files-secure.s3.{region}.amazonaws.com/{parentId}/{objId}/{filename}?query
 *
 * Local path: {saveDir}/{parentId}/{objId}.{ext}
 * Public path: /{PUBLIC_SUBDIR}/{parentId}/{objId}.{ext}
 */
const deriveImagePaths = (
	url: string,
	saveDir: string,
	pathPrefix = `/${PUBLIC_SUBDIR}`,
): { localPath: string; publicPath: string; ext: string } | null => {
	try {
		const decodedUrl = decodeHtmlEntities(url);
		const parsed = new URL(decodedUrl);
		if (
			parsed.protocol !== "https:" ||
			!NOTION_S3_HOST_RE.test(parsed.hostname)
		) {
			return null;
		}
		const rawPath = decodedUrl
			.replace(/^https:\/\/[^/?#]+/i, "")
			.split(/[?#]/, 1)[0];
		const segments = rawPath.split("/").filter(Boolean);
		const decodedSegments = segments.map(decodeURIComponent);
		if (segments.length < 3) {
			return null;
		}
		if (!decodedSegments.every(isSafePathSegment)) {
			return null;
		}
		const parentId = segments.at(-3);
		const objId = segments.at(-2);
		const fileName = segments.at(-1);
		if (!parentId || !objId || !fileName) {
			return null;
		}
		if (![parentId, objId, fileName].every(isSafePathSegment)) {
			return null;
		}
		const ext = path.extname(fileName) || ".png";

		const resolvedSaveDir = path.resolve(saveDir);
		const localDir = path.resolve(resolvedSaveDir, parentId);
		const localPath = path.resolve(localDir, `${objId}${ext}`);
		if (
			localDir !== resolvedSaveDir &&
			!localDir.startsWith(`${resolvedSaveDir}${path.sep}`)
		) {
			return null;
		}
		if (
			localPath !== resolvedSaveDir &&
			!localPath.startsWith(`${resolvedSaveDir}${path.sep}`)
		) {
			return null;
		}
		const normalizedPrefix = pathPrefix.replace(/\/+$/, "");
		const publicPath = `${normalizedPrefix}/${parentId}/${objId}${ext}`;

		return { localPath, publicPath, ext };
	} catch {
		return null;
	}
};

/**
 * Download a single Notion S3 image to the target directory.
 * Returns the stored path (defaulting to `/images/notion/{parentId}/{objId}.png`).
 * Falls back to the original URL on failure.
 */
export const downloadNotionImage = async (
	url: string,
	saveDir: string,
	logger?: {
		debug: (message: string) => void;
		warn?: (message: string) => void;
	},
	options?: DownloadNotionImageOptions,
): Promise<string> => {
	if (!isNotionS3Url(url)) {
		return url;
	}

	const cleanUrl = decodeHtmlEntities(url);
	const paths = deriveImagePaths(cleanUrl, saveDir, options?.pathPrefix);
	if (!paths) {
		(logger?.warn ?? logger?.debug)?.(
			`notion-image: unable to parse S3 URL: ${redactUrl(cleanUrl)}`,
		);
		return url;
	}

	// Use cached file if it already exists
	if (existsSync(paths.localPath)) {
		logger?.debug(`notion-image: cached ${paths.publicPath}`);
		return paths.publicPath;
	}

	try {
		await mkdir(path.dirname(paths.localPath), { recursive: true });
		const response = await fetch(cleanUrl, {
			signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
		});
		if (!response.ok) {
			(logger?.warn ?? logger?.debug)?.(
				`notion-image: download failed (${response.status}): ${redactUrl(cleanUrl)}`,
			);
			return url;
		}
		const contentType = response.headers.get("content-type") ?? "";
		const mediaType = contentType.split(";")[0].trim().toLowerCase();
		if (
			!mediaType.startsWith("image/") &&
			mediaType !== "application/octet-stream"
		) {
			(logger?.warn ?? logger?.debug)?.(
				`notion-image: unexpected content-type "${contentType}" for ${redactUrl(cleanUrl)}`,
			);
			return url;
		}
		const buffer = new Uint8Array(await response.arrayBuffer());
		await writeFile(paths.localPath, buffer);
		logger?.debug(`notion-image: downloaded ${paths.publicPath}`);
		return paths.publicPath;
	} catch (error) {
		(logger?.warn ?? logger?.debug)?.(
			`notion-image: download error: ${error instanceof Error ? error.message : String(error)}`,
		);
		return url;
	}
};

/**
 * Scan rendered HTML for Notion S3 URLs, download each image,
 * and replace the URLs with local public paths.
 */
export const downloadImagesInHtml = async (
	html: string,
	saveDir: string,
	logger?: {
		debug: (message: string) => void;
		warn?: (message: string) => void;
	},
): Promise<string> => {
	const matches = [
		...new Set(html.match(new RegExp(S3_URL_IN_HTML_SOURCE, "g")) ?? []),
	];
	if (matches.length === 0) {
		return html;
	}

	let result = html;
	for (const htmlEncodedUrl of matches) {
		// Decode HTML entities (&#x26; → &) to get the real URL for downloading.
		// Compare against the decoded `realUrl` because `downloadNotionImage`
		// returns its input URL unchanged on failure. Replace against the
		// original `htmlEncodedUrl` because that's what appears in the HTML.
		const realUrl = decodeHtmlEntities(htmlEncodedUrl);
		const localPath = await downloadNotionImage(realUrl, saveDir, logger);
		if (localPath !== realUrl) {
			result = result.replaceAll(htmlEncodedUrl, localPath);
		}
	}

	return result;
};

/**
 * Download a Notion S3 cover image.
 * Static raster formats are stored under Astro-managed source assets
 * (`src/assets/images/notion/...`) for Sharp optimization, while animated
 * GIFs and SVGs remain in `public/images/notion/...` to preserve motion
 * and vector fidelity.
 */
export const downloadNotionCover = async (
	url: string,
	dirs: NotionCoverDirs,
	logger?: {
		debug: (message: string) => void;
		warn?: (message: string) => void;
	},
): Promise<string> => {
	if (!isNotionS3Url(url)) {
		return url;
	}

	const cleanUrl = decodeHtmlEntities(url);
	const probe = deriveImagePaths(cleanUrl, dirs.assetDir, COVER_ASSET_SUBDIR);
	if (!probe) {
		(logger?.warn ?? logger?.debug)?.(
			`notion-image: unable to parse S3 URL: ${redactUrl(cleanUrl)}`,
		);
		return url;
	}

	if (NON_OPTIMIZED_EXTENSIONS.has(probe.ext.toLowerCase())) {
		return downloadNotionImage(url, dirs.publicDir, logger);
	}

	return downloadNotionImage(url, dirs.assetDir, logger, {
		pathPrefix: COVER_ASSET_SUBDIR,
	});
};

/**
 * Resolve the public images directory from a cache URL reference.
 * Given cache at `apps/blog/.cache/notion-loader.json`,
 * returns `apps/blog/public/images/notion`.
 */
export const resolveImageDir = (cacheUrl: URL): string => {
	const cacheDir = path.dirname(fileURLToPath(cacheUrl));
	return path.join(cacheDir, "..", "public", PUBLIC_SUBDIR);
};

/**
 * Resolve the Astro-managed cover assets directory from a cache URL reference.
 * Given cache at `apps/blog/.cache/notion-loader.json`,
 * returns `apps/blog/src/assets/images/notion`.
 */
export const resolveCoverAssetDir = (cacheUrl: URL): string => {
	const cacheDir = path.dirname(fileURLToPath(cacheUrl));
	return path.join(cacheDir, "..", "src", "assets", "images", "notion");
};
