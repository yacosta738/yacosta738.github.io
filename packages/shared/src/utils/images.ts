import type { ImageMetadata } from "astro";
import type { OpenGraph } from "@/types";
import {
	astroAssetsOptimizer,
	isUnpicCompatible,
	unpicOptimizer,
} from "./images-optimization";

const load = async () => {
	const localImages = import.meta.glob(
		"/src/assets/images/**/*.{avif,jpeg,jpg,png,tiff,webp,gif,svg,AVIF,JPEG,JPG,PNG,TIFF,WEBP,GIF,SVG}",
	);
	const sharedImages = import.meta.glob(
		"/../../packages/shared/src/assets/images/**/*.{avif,jpeg,jpg,png,tiff,webp,gif,svg,AVIF,JPEG,JPG,PNG,TIFF,WEBP,GIF,SVG}",
	);

	return { ...localImages, ...sharedImages };
};

let _images: Record<string, () => Promise<unknown>> | undefined;

/** */
export const fetchLocalImages = async () => {
	_images = _images || (await load());
	return _images;
};

// ============================================
// Helper functions for image resolution
// ============================================

const tryExactMatch = async (
	images: Record<string, () => Promise<unknown>>,
	imagePath: string,
): Promise<ImageMetadata | undefined> => {
	if (typeof images[imagePath] === "function") {
		try {
			const result = await images[imagePath]();
			return (result as { default: ImageMetadata }).default;
		} catch {
			return undefined;
		}
	}
	return undefined;
};

const trySuffixMatch = async (
	images: Record<string, () => Promise<unknown>>,
	keys: string[],
	searchPath: string,
): Promise<ImageMetadata | undefined> => {
	const match = keys.find((k) => k.endsWith(searchPath));
	if (match && typeof images[match] === "function") {
		try {
			const result = await images[match]();
			return (result as { default: ImageMetadata }).default;
		} catch {
			return undefined;
		}
	}
	return undefined;
};

const tryBasenameMatch = async (
	images: Record<string, () => Promise<unknown>>,
	keys: string[],
	basename: string,
): Promise<ImageMetadata | undefined> => {
	const match = keys.find(
		(k) => k.endsWith(`/${basename}`) || k.endsWith(basename),
	);
	if (match && typeof images[match] === "function") {
		try {
			const result = await images[match]();
			return (result as { default: ImageMetadata }).default;
		} catch {
			return undefined;
		}
	}
	return undefined;
};

const tryCandidateVariants = async (
	images: Record<string, () => Promise<unknown>>,
	keys: string[],
	imagePath: string,
	basename: string | undefined,
): Promise<ImageMetadata | undefined> => {
	const candidates = new Set<string>();

	// Build candidate set
	candidates.add(imagePath);
	candidates.add(imagePath.replace(/^\.\/?/, "/"));

	const pathInsideAssets = imagePath.includes("/assets/")
		? imagePath.substring(imagePath.indexOf("/assets/"))
		: imagePath;
	candidates.add(pathInsideAssets);
	candidates.add(`/src${pathInsideAssets}`);
	candidates.add(`./src${pathInsideAssets}`);
	candidates.add(`src${pathInsideAssets}`);
	candidates.add(`.${pathInsideAssets}`);

	// Add normalized keys
	for (const k of keys) {
		const kNorm = k.replace(/^\.\//, "/");
		if (
			kNorm === imagePath.replace(/^\.\/?/, "/") ||
			kNorm.endsWith(pathInsideAssets) ||
			kNorm.endsWith(`/${basename}`) ||
			(basename && kNorm.includes(basename))
		) {
			candidates.add(k);
			candidates.add(kNorm);
		}
	}

	// Try each candidate
	for (const candidate of candidates) {
		if (candidate && typeof images[candidate] === "function") {
			try {
				const mod = await images[candidate]();
				const meta = (mod as { default?: ImageMetadata }).default;
				if (meta) {
					return meta;
				}
			} catch {
				// ignore import failures
			}
		}
	}

	return undefined;
};

const tryFullMetadataScan = async (
	images: Record<string, () => Promise<unknown>>,
	keys: string[],
	imagePath: string,
	basename: string | undefined,
): Promise<ImageMetadata | undefined> => {
	for (const k of keys) {
		try {
			const mod = await images[k]();
			const meta = (mod as { default?: ImageMetadata }).default;
			if (meta) {
				const candidateSrc = String(meta.src || "");
				if (
					candidateSrc === imagePath ||
					candidateSrc.endsWith(`/${basename}`) ||
					(basename && candidateSrc.includes(basename))
				) {
					return meta;
				}
			}
		} catch {
			// ignore
		}
	}
	return undefined;
};

// ============================================
// Main resolution strategies
// ============================================

const resolveSourcePath = async (
	imagePath: string,
	images: Record<string, () => Promise<unknown>>,
): Promise<ImageMetadata | null> => {
	const keys = Object.keys(images);

	// Try exact match first
	const exact = await tryExactMatch(images, imagePath);
	if (exact) return exact;

	// Try suffix match
	const pathInsideAssets = imagePath.includes("/assets/")
		? imagePath.substring(imagePath.indexOf("/assets/"))
		: imagePath;

	const suffix = await trySuffixMatch(images, keys, pathInsideAssets);
	if (suffix) return suffix;

	// Try basename match
	const basename = pathInsideAssets.split("/").pop();
	if (basename) {
		const baseMatch = await tryBasenameMatch(images, keys, basename);
		if (baseMatch) return baseMatch;
	}

	// Try candidate variants
	const candidates = await tryCandidateVariants(
		images,
		keys,
		imagePath,
		basename,
	);
	if (candidates) return candidates;

	// Full metadata scan as last resort
	const scanned = await tryFullMetadataScan(images, keys, imagePath, basename);
	if (scanned) return scanned;

	return null;
};

const resolveRootRelativePath = async (
	imagePath: string,
	images: Record<string, () => Promise<unknown>>,
): Promise<ImageMetadata | null> => {
	const keys = Object.keys(images);

	// Try exact match
	const exact = await tryExactMatch(images, imagePath);
	if (exact) return exact;

	// Try suffix match
	const suffix = await trySuffixMatch(images, keys, imagePath);
	if (suffix) return suffix;

	// Try basename match
	const basename = imagePath.split("/").pop();
	if (basename) {
		const baseMatch = await tryBasenameMatch(images, keys, basename);
		if (baseMatch) return baseMatch;
	}

	// Try candidate variants
	const candidates = await tryCandidateVariants(
		images,
		keys,
		imagePath,
		basename,
	);
	if (candidates) return candidates;

	return null;
};

const logResolutionFailure = (
	imagePath: string,
	keys: string[],
	candidates: Set<string>,
): void => {
	try {
		// eslint-disable-next-line no-console
		console.warn(
			"[findImage] failed to resolve",
			imagePath,
			"candidates:",
			Array.from(candidates).slice(0, 20),
		);
		// eslint-disable-next-line no-console
		console.warn("[findImage] available keys (sample):", keys.slice(0, 30));
	} catch {
		// noop
	}
};

// ============================================
// Main findImage function
// ============================================

/**
 * Check if the path is a remote URL (http or https)
 */
const isRemoteUrl = (path: string): boolean => {
	return path.startsWith("http://") || path.startsWith("https://");
};

/**
 * Check if the path is a source tree path (/src/...)
 */
const isSourceTreePath = (path: string): boolean => {
	return path.startsWith("/src/");
};

/**
 * Check if the path is root-relative (/...)
 */
const isRootRelativePath = (path: string): boolean => {
	return path.startsWith("/") && !path.startsWith("/src/");
};

/**
 * Check if the path is a tilde assets path (~/assets/images)
 * Kept for documentation purposes, logic is inlined in findImage
 */
const _isTildeAssetsPath = (path: string): boolean => {
	return path.startsWith("~/assets/images");
};

/**
 * Try to resolve a source tree path
 */
const tryResolveSourcePath = async (
	imagePath: string,
	images: Record<string, () => Promise<unknown>>,
): Promise<ImageMetadata | null> => {
	const result = await resolveSourcePath(imagePath, images);
	if (result) return result;
	logResolutionFailure(
		imagePath,
		Object.keys(images),
		new Set(Object.keys(images)),
	);
	return null;
};

/**
 * Try to resolve a root-relative path
 */
const tryResolveRootRelativePath = async (
	imagePath: string,
	images: Record<string, () => Promise<unknown>>,
): Promise<ImageMetadata | null> => {
	return resolveRootRelativePath(imagePath, images);
};

/**
 * Try to resolve a tilde assets path
 */
const tryResolveTildePath = async (
	imagePath: string,
	images: Record<string, () => Promise<unknown>>,
): Promise<ImageMetadata | null> => {
	const key = imagePath.replace("~/", "/src/");
	if (typeof images[key] === "function") {
		try {
			const result = await images[key]();
			return (result as { default: ImageMetadata }).default;
		} catch {
			return null;
		}
	}
	return null;
};

/** */
export const findImage = async (
	imagePath?: string | ImageMetadata | null,
): Promise<string | ImageMetadata | undefined | null> => {
	// Not string - return as is
	if (typeof imagePath !== "string") {
		return imagePath;
	}

	// Absolute URLs - return as is
	if (isRemoteUrl(imagePath)) {
		return imagePath;
	}

	const images = await fetchLocalImages();
	if (!images) {
		return imagePath;
	}

	// Try source tree path resolution
	if (isSourceTreePath(imagePath)) {
		const result = await tryResolveSourcePath(imagePath, images);
		if (result) return result;
	}

	// Try root-relative path resolution
	if (isRootRelativePath(imagePath)) {
		const result = await tryResolveRootRelativePath(imagePath, images);
		if (result) return result;
	}

	// Try tilde assets path resolution
	const tildeResult = await tryResolveTildePath(imagePath, images);
	if (tildeResult) return tildeResult;

	// Return original path if no resolution found
	return imagePath;
};

// ============================================
// OpenGraph image adaptation
// ============================================

/**
 * Check if an image is a remote URL
 */
const isRemoteImage = (image: unknown): image is string => {
	return (
		typeof image === "string" &&
		(image.startsWith("http://") || image.startsWith("https://"))
	);
};

/**
 * Try to optimize a remote image using Unpic
 */
const tryUnpicOptimization = async (
	image: string,
	width: number,
	height: number,
	astroSite?: URL,
): Promise<{ url: string; width?: number; height?: number } | null> => {
	if (!isUnpicCompatible(image)) {
		return null;
	}

	try {
		const optimized = await unpicOptimizer(
			image,
			[width],
			width,
			height,
			"jpg",
		);
		const optimizedImage = optimized[0];
		if (
			optimizedImage &&
			"src" in optimizedImage &&
			typeof optimizedImage.src === "string"
		) {
			const urlStr = astroSite
				? String(new URL(optimizedImage.src, astroSite))
				: optimizedImage.src;
			return {
				url: urlStr,
				width:
					"width" in optimizedImage && typeof optimizedImage.width === "number"
						? optimizedImage.width
						: undefined,
				height:
					"height" in optimizedImage &&
					typeof optimizedImage.height === "number"
						? optimizedImage.height
						: undefined,
			};
		}
	} catch {
		// Fall through - will return original URL below
	}
	return null;
};

/**
 * Try to optimize a local image using Astro assets
 */
const tryAstroOptimization = async (
	image: ImageMetadata,
	width: number,
	height: number,
	astroSite?: URL,
): Promise<{ url: string; width?: number; height?: number } | null> => {
	const dimensions =
		image.width <= width ? [image.width, image.height] : [width, height];

	try {
		const optimized = await astroAssetsOptimizer(
			image,
			[dimensions[0]],
			dimensions[0],
			dimensions[1],
			"jpg",
		);
		const optimizedImage = optimized[0];
		if (
			optimizedImage &&
			"src" in optimizedImage &&
			typeof optimizedImage.src === "string"
		) {
			const urlStr = astroSite
				? String(new URL(optimizedImage.src, astroSite))
				: optimizedImage.src;
			return {
				url: urlStr,
				width:
					"width" in optimizedImage && typeof optimizedImage.width === "number"
						? optimizedImage.width
						: undefined,
				height:
					"height" in optimizedImage &&
					typeof optimizedImage.height === "number"
						? optimizedImage.height
						: undefined,
			};
		}
	} catch {
		// Fall through - will return empty
	}
	return null;
};

const adaptSingleImage = async (
	image: { url?: string },
	defaultWidth: number,
	defaultHeight: number,
	astroSite?: URL | undefined,
): Promise<{ url: string; width?: number; height?: number }> => {
	if (!image?.url) {
		return { url: "" };
	}

	const resolvedImage = await findImage(image.url);

	if (!resolvedImage) {
		return { url: "" };
	}

	// Handle remote images with Unpic optimization
	if (isRemoteImage(resolvedImage)) {
		const unpicResult = await tryUnpicOptimization(
			resolvedImage,
			defaultWidth,
			defaultHeight,
			astroSite,
		);
		if (unpicResult) {
			return unpicResult;
		}
		// Remote URL that couldn't be optimized - return as-is
		return { url: resolvedImage };
	}

	// Handle local ImageMetadata objects with Astro optimization
	if (typeof resolvedImage === "object" && "src" in resolvedImage) {
		const astroResult = await tryAstroOptimization(
			resolvedImage,
			defaultWidth,
			defaultHeight,
			astroSite,
		);
		if (astroResult) {
			return astroResult;
		}
		// Fallback: return the original image src
		return { url: resolvedImage.src };
	}

	// Handle non-remote string paths (fallback)
	return { url: resolvedImage };
};

/** */
export const adaptOpenGraphImages = async (
	openGraph: OpenGraph = {},
	astroSite?: URL | undefined,
): Promise<OpenGraph> => {
	if (!openGraph?.images?.length) {
		return openGraph;
	}

	const defaultWidth = 1200;
	const defaultHeight = 626;

	const adaptedImages = await Promise.all(
		openGraph.images.map((image) =>
			adaptSingleImage(image, defaultWidth, defaultHeight, astroSite),
		),
	);

	return { ...openGraph, ...(adaptedImages ? { images: adaptedImages } : {}) };
};
