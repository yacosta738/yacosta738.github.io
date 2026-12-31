import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
	getPublicImageSize,
	getPublicRoots,
	readImageSize,
	resolvePublicAssetPath,
} from "./public-image-size";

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
});

describe("resolvePublicAssetPath", () => {
	it("resolves a site relative path inside a public folder", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 4, height: 2 });

		const resolved = resolvePublicAssetPath("/images/cover.png", [publicDir]);

		expect(resolved).toBe(join(publicDir, "images/cover.png"));
	});

	it("resolves same-origin https://blog.yunielacosta.com URLs inside a public folder", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 4, height: 2 });

		const resolved = resolvePublicAssetPath(
			"https://blog.yunielacosta.com/images/cover.png?v=1#top",
			[publicDir],
		);

		expect(resolved).toBe(join(publicDir, "images/cover.png"));
	});

	it("rejects insecure http:// and path traversal on same-origin URLs", async () => {
		const publicDir = await createPublicRoot();
		await writePng(publicDir, "images/cover.png", { width: 4, height: 2 });

		expect(
			resolvePublicAssetPath("http://blog.yunielacosta.com/images/cover.png", [
				publicDir,
			]),
		).toBeNull();
		expect(
			resolvePublicAssetPath(
				"https://blog.yunielacosta.com/%2e%2e/secrets.env",
				[publicDir],
			),
		).toBeNull();
	});

	it("ignores absolute URLs and data URIs", async () => {
		const publicDir = await createPublicRoot();

		expect(
			resolvePublicAssetPath("https://example.com/cover.png", [publicDir]),
		).toBeNull();
		expect(resolvePublicAssetPath("//example.com/cover.png", [publicDir])).toBe(
			null,
		);
		expect(
			resolvePublicAssetPath("data:image/png;base64,AAAA", [publicDir]),
		).toBe(null);
	});

	it("refuses to escape the public folder", async () => {
		const publicDir = await createPublicRoot();

		expect(resolvePublicAssetPath("/../secrets.env", [publicDir])).toBeNull();
	});

	it("returns null when the file does not exist", async () => {
		const publicDir = await createPublicRoot();

		expect(
			resolvePublicAssetPath("/images/missing.png", [publicDir]),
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

		expect(
			await getPublicImageSize("https://images.unsplash.com/photo.png", [
				publicDir,
			]),
		).toBeNull();
	});
});
