import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import sharp from "sharp";

export interface ImageSize {
	width: number;
	height: number;
}

const MAX_ROOT_DEPTH = 4;

export const getPublicRoots = (cwd: string = process.cwd()): string[] => {
	const roots: string[] = [];
	let current = resolve(cwd);

	for (let depth = 0; depth < MAX_ROOT_DEPTH; depth++) {
		roots.push(join(current, "public"));
		const parent = dirname(current);
		if (parent === current) break;
		current = parent;
	}

	return roots;
};

export const resolvePublicAssetPath = (
	src: string,
	roots: string[],
): string | null => {
	if (!src.startsWith("/") || src.startsWith("//") || src.includes("\0")) {
		return null;
	}

	let relativePath: string;
	try {
		const pathname = src.split(/[?#]/, 1)[0];
		relativePath = decodeURIComponent(pathname).replace(/^\/+/, "");
	} catch {
		return null;
	}
	if (!relativePath) return null;

	for (const root of roots) {
		const resolvedRoot = resolve(root);
		const candidate = resolve(join(resolvedRoot, relativePath));
		const pathFromRoot = relative(resolvedRoot, candidate);
		if (pathFromRoot.startsWith("..") || isAbsolute(pathFromRoot)) continue;
		if (existsSync(candidate)) return candidate;
	}

	return null;
};

export const readImageSize = async (
	filePath: string,
): Promise<ImageSize | null> => {
	try {
		const metadata = await sharp(filePath).metadata();
		if (!metadata.width || !metadata.height) return null;
		return { width: metadata.width, height: metadata.height };
	} catch {
		return null;
	}
};

export const getPublicImageSize = async (
	src: string,
	roots: string[] = getPublicRoots(),
): Promise<ImageSize | null> => {
	const filePath = resolvePublicAssetPath(src, roots);
	return filePath ? readImageSize(filePath) : null;
};
