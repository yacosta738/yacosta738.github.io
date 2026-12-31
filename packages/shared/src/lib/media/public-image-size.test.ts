import { access, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearPublicImageSizeCache,
	getPublicImageSize,
	getPublicRoots,
	readImageSize,
	resolvePublicAssetPath,
} from "./public-image-size";

vi.mock("node:fs/promises", { spy: true });

const createPublicRoot = async (): Promise<string> => {
	const base = await mkdtemp(join(tmpdir(), "public-image-size-"));
	const publicDir = join(base, "public");
	await mkdir(join(publicDir, "images"), { recursive: true });
	return publicDir;
};

const writePng = async (
	publicDir: string,
	relativePath: string,
	size: { width: number; height: number },
): Promise<string> => {
	const filePath = join(publicDir, relativePath);
	await writeFile(
		filePath,
		await sharp({
			create: {
				width: size.width,
				height: size.height,
				channels: 3,
				background: "#ff0000",
			},
		})
			.png()
			.toBuffer(),
	);
	return filePath;
};

beforeEach(() => {
	clearPublicImageSizeCache();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("getPublicRoots", () => {
	it("walks up from the working directory collecting public folders", () => {
		const roots = getPublicRoots("/repo/apps/blog");

		expect(roots[0]).toBe("/repo/apps/blog/public");
		expect(roots[1]).toBe("/repo/apps/public");
		expect(roots[2]).toBe("/repo/public");
	});

	it("never repeats the filesystem root", () => {
		const roots = getPublicRoots("/");

		expect(roots).toEqual(["/public"]);
	});

	it("memoizes resolved public roots per normalized cwd", () => {
		const first = getPublicRoots("/repo/apps/blog/");
		const second = getPublicRoots("/repo/apps/blog");

		expect(second).toBe(first);
	});
});

describe("resolvePublicAssetPath", () => {
	it("resolves a site relative path inside a public folder", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 4, height: 2 });

		const resolved = await resolvePublicAssetPath("/images/cover.png", [
			publicDir,
		]);

		expect(resolved).toBe(join(publicDir, "images/cover.png"));
	});

	it("resolves same-origin https://blog.yunielacosta.com URLs inside a public folder", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 4, height: 2 });

		const resolved = await resolvePublicAssetPath(
			"https://blog.yunielacosta.com/images/cover.png?v=1#top",
			[publicDir],
		);

		expect(resolved).toBe(join(publicDir, "images/cover.png"));
	});

	it("rejects insecure http:// and path traversal on same-origin URLs", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 4, height: 2 });

		expect(
			await resolvePublicAssetPath(
				"http://blog.yunielacosta.com/images/cover.png",
				[publicDir],
			),
		).toBeNull();
		expect(
			await resolvePublicAssetPath(
				"https://blog.yunielacosta.com/%2e%2e/secrets.env",
				[publicDir],
			),
		).toBeNull();
	});

	it("ignores absolute URLs and data URIs", async () => {
		const publicDir = await createPublicRoot();

		expect(
			await resolvePublicAssetPath("https://example.com/cover.png", [
				publicDir,
			]),
		).toBeNull();
		expect(
			await resolvePublicAssetPath("//example.com/cover.png", [publicDir]),
		).toBe(null);
		expect(
			await resolvePublicAssetPath("data:image/png;base64,AAAA", [publicDir]),
		).toBe(null);
	});

	it("refuses to escape the public folder", async () => {
		const publicDir = await createPublicRoot();

		expect(
			await resolvePublicAssetPath("/../secrets.env", [publicDir]),
		).toBeNull();
	});

	it("returns null when the file does not exist", async () => {
		const publicDir = await createPublicRoot();

		expect(
			await resolvePublicAssetPath("/images/missing.png", [publicDir]),
		).toBeNull();
	});
});

describe("readImageSize", () => {
	it("reads the intrinsic size of an image", async () => {
		const publicDir = await createPublicRoot();
		const filePath = await writePng(publicDir, "images/cover.png", {
			width: 120,
			height: 80,
		});

		expect(await readImageSize(filePath)).toEqual({
			width: 120,
			height: 80,
		});
	});

	it("returns null for a file that is not an image", async () => {
		const publicDir = await createPublicRoot();
		const filePath = join(publicDir, "robots.txt");
		await writeFile(filePath, "User-agent: *");

		expect(await readImageSize(filePath)).toBeNull();
	});

	it("returns null when the file does not exist", async () => {
		expect(await readImageSize("/tmp/does-not-exist-image.png")).toBeNull();
	});

	it("deduplicates concurrent and repeated sharp metadata calls", async () => {
		const publicDir = await createPublicRoot();
		const filePath = await writePng(publicDir, "images/cover.png", {
			width: 320,
			height: 180,
		});
		const metadataSpy = vi.spyOn(sharp.prototype, "metadata");

		const concurrent = await Promise.all([
			readImageSize(filePath),
			readImageSize(filePath),
			readImageSize(filePath),
		]);
		const repeated = await readImageSize(filePath);

		expect(concurrent).toEqual([
			{ width: 320, height: 180 },
			{ width: 320, height: 180 },
			{ width: 320, height: 180 },
		]);
		expect(repeated).toEqual({ width: 320, height: 180 });
		expect(metadataSpy).toHaveBeenCalledTimes(1);
	});
});

describe("getPublicImageSize", () => {
	it("resolves and measures a public image", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 640, height: 360 });

		expect(await getPublicImageSize("/images/cover.png", [publicDir])).toEqual({
			width: 640,
			height: 360,
		});
	});

	it.each([
		["cover.png?v=100%", "cover.png"],
		["cover.png#preview", "cover.png"],
		["cover%3F%23.png?v=1#preview", "cover?#.png"],
	])("measures %s using the file %s", async (src, filename) => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, `images/${filename}`, { width: 4, height: 2 });

		expect(await getPublicImageSize(`/images/${src}`, [publicDir])).toEqual({
			width: 4,
			height: 2,
		});
	});

	it("measures a same-origin https://blog.yunielacosta.com image", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 800, height: 450 });

		expect(
			await getPublicImageSize(
				"https://blog.yunielacosta.com/images/cover.png",
				[publicDir],
			),
		).toEqual({
			width: 800,
			height: 450,
		});
	});

	it("returns null for remote images", async () => {
		const publicDir = await createPublicRoot();
		vi.mocked(access).mockClear();

		expect(
			await getPublicImageSize("https://images.unsplash.com/photo.png", [
				publicDir,
			]),
		).toBeNull();
		expect(access).not.toHaveBeenCalled();
	});

	it("invokes sharp once across repeated and concurrent lookups for the same image", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 640, height: 360 });
		const metadataSpy = vi.spyOn(sharp.prototype, "metadata");

		const concurrent = await Promise.all([
			getPublicImageSize("/images/cover.png", [publicDir]),
			getPublicImageSize("/images/cover.png?v=1", [publicDir]),
			getPublicImageSize("/images/cover.png#hero", [publicDir]),
		]);
		const repeated = await getPublicImageSize("/images/cover.png", [publicDir]);

		expect(concurrent).toEqual([
			{ width: 640, height: 360 },
			{ width: 640, height: 360 },
			{ width: 640, height: 360 },
		]);
		expect(repeated).toEqual({ width: 640, height: 360 });
		expect(metadataSpy).toHaveBeenCalledTimes(1);
	});

	it("caches missing local paths as null without repeating disk probes", async () => {
		const publicDir = await createPublicRoot();
		const missingRoot = join(publicDir, "missing-subdir");
		vi.mocked(access).mockClear();

		const first = await Promise.all([
			getPublicImageSize("/images/missing.png", [missingRoot, publicDir]),
			getPublicImageSize("/images/missing.png", [missingRoot, publicDir]),
		]);
		const second = await getPublicImageSize("/images/missing.png", [
			missingRoot,
			publicDir,
		]);

		expect(first).toEqual([null, null]);
		expect(second).toBeNull();
		// Only probed once across the 2 roots despite 3 calls
		expect(access).toHaveBeenCalledTimes(2);
	});

	it("re-reads image dimensions after clearPublicImageSizeCache", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 100, height: 50 });

		expect(await getPublicImageSize("/images/cover.png", [publicDir])).toEqual({
			width: 100,
			height: 50,
		});

		await writePng(publicDir, "images/cover.png", { width: 200, height: 100 });
		expect(await getPublicImageSize("/images/cover.png", [publicDir])).toEqual({
			width: 100,
			height: 50,
		});

		clearPublicImageSizeCache();
		expect(await getPublicImageSize("/images/cover.png", [publicDir])).toEqual({
			width: 200,
			height: 100,
		});
	});
});
