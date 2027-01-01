import { access } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import sharp from "sharp";

export interface ImageSize {
	width: number;
	height: number;
}

const MAX_ROOT_DEPTH = 4;

const publicRootsCache = new Map<string, string[]>();
const imageSizeCache = new Map<string, Promise<ImageSize | null>>();
const publicImageSizeCache = new Map<string, Promise<ImageSize | null>>();

export const clearPublicImageSizeCache = (): void => {
	publicRootsCache.clear();
	imageSizeCache.clear();
	publicImageSizeCache.clear();
};

export const getPublicRoots = (cwd: string = process.cwd()): string[] => {
	const normalizedCwd = resolve(cwd);
	const cached = publicRootsCache.get(normalizedCwd);
	if (cached) {
		return cached;
	}

	const roots: string[] = [];
	let current = normalizedCwd;

	for (let depth = 0; depth < MAX_ROOT_DEPTH; depth++) {
		roots.push(join(current, "public"));
		const parent = dirname(current);
		if (parent === current) break;
		current = parent;
	}

	publicRootsCache.set(normalizedCwd, roots);
	return roots;
};

const SAME_ORIGIN_HOSTS = new Set(["blog.yunielacosta.com"]);

const extractPublicPathname = (src: string): string | null => {
	if (!src || src.includes("\0")) {
		return null;
	}

	if (src.startsWith("/")) {
		if (src.startsWith("//")) {
			return null;
		}
		return src.split(/[?#]/, 1)[0];
	}

	if (/^https?:\/\//i.test(src)) {
		try {
			const parsed = new URL(src);
			if (
				parsed.protocol !== "https:" ||
				!SAME_ORIGIN_HOSTS.has(parsed.hostname.toLowerCase())
			) {
				return null;
			}
			return parsed.pathname;
		} catch {
			return null;
		}
	}

	return null;
};

const normalizePublicAssetPath = (src: string): string | null => {
	const pathname = extractPublicPathname(src);
	if (!pathname) {
		return null;
	}

	let relativePath: string;
	try {
		relativePath = decodeURIComponent(pathname).replace(/^\/+/, "");
	} catch {
		return null;
	}

	return relativePath || null;
};

const resolveNormalizedPublicAssetPath = async (
	relativePath: string,
	resolvedRoots: string[],
): Promise<string | null> => {
	for (const resolvedRoot of resolvedRoots) {
		const candidate = resolve(join(resolvedRoot, relativePath));
		const pathFromRoot = relative(resolvedRoot, candidate);
		if (pathFromRoot.startsWith("..") || isAbsolute(pathFromRoot)) continue;
		try {
			await access(candidate);
			return candidate;
		} catch {
			// Candidate does not exist or is not accessible; try next root.
		}
	}

	return null;
};

export const resolvePublicAssetPath = async (
	src: string,
	roots: string[],
): Promise<string | null> => {
	const relativePath = normalizePublicAssetPath(src);
	if (!relativePath) {
		return null;
	}

	const resolvedRoots = roots.map((root) => resolve(root));
	return resolveNormalizedPublicAssetPath(relativePath, resolvedRoots);
};

export const readImageSize = (filePath: string): Promise<ImageSize | null> => {
	const resolvedPath = resolve(filePath);
	const cached = imageSizeCache.get(resolvedPath);
	if (cached) {
		return cached;
	}

	const pending = (async (): Promise<ImageSize | null> => {
		try {
			const metadata = await sharp(resolvedPath).metadata();
			if (!metadata.width || !metadata.height) return null;
			return { width: metadata.width, height: metadata.height };
		} catch {
			return null;
		}
	})();

	imageSizeCache.set(resolvedPath, pending);
	return pending;
};

export const getPublicImageSize = (
	src: string,
	roots: string[] = getPublicRoots(),
): Promise<ImageSize | null> => {
	const normalizedPath = normalizePublicAssetPath(src);
	if (!normalizedPath) {
		return Promise.resolve(null);
	}

	const resolvedRoots = roots.map((root) => resolve(root));
	const cacheKey = `${normalizedPath}\0${resolvedRoots.join("\0")}`;
	const cached = publicImageSizeCache.get(cacheKey);
	if (cached) {
		return cached;
	}

	const pending = (async (): Promise<ImageSize | null> => {
		const filePath = await resolveNormalizedPublicAssetPath(
			normalizedPath,
			resolvedRoots,
		);
		return filePath ? readImageSize(filePath) : null;
	})();

	publicImageSizeCache.set(cacheKey, pending);
	return pending;
};
