import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import testImage from "../../assets/images/blog-placeholder-1.avif";
import OptimizedImage from "./OptimizedImage.astro";

const renderImage = async (fetchpriority?: "auto" | "high" | "low") => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(OptimizedImage, {
		props: {
			src: testImage,
			alt: "Test image",
			...(fetchpriority ? { fetchpriority } : {}),
		},
	});

	return result;
};

test("OptimizedImage omits the default fetch priority", async () => {
	const result = await renderImage();

	expect(result).not.toContain("fetchpriority=");
});

test("OptimizedImage omits an explicit auto fetch priority", async () => {
	const result = await renderImage("auto");

	expect(result).not.toContain("fetchpriority=");
});

test("OptimizedImage forwards an explicit high fetch priority", async () => {
	const result = await renderImage("high");

	expect(result).toContain('fetchpriority="high"');
});

test("OptimizedImage forwards an explicit low fetch priority", async () => {
	const result = await renderImage("low");

	expect(result).toContain('fetchpriority="low"');
});
