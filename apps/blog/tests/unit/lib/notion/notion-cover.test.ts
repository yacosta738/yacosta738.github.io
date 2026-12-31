import { resolveNotionCoverAsset } from "@blog/lib/notion/notion-cover";
import { describe, expect, it } from "vitest";

const EXISTING_NOTION_PNG =
	"4cc6f8ea-7093-4b89-9325-0b59f9f6173d/a419954f-51c7-40b3-86eb-e95854f21d55.png";

describe("resolveNotionCoverAsset", () => {
	it("resolves src/assets/images/notion/ paths to ImageMetadata", () => {
		const resolved = resolveNotionCoverAsset(
			`src/assets/images/notion/${EXISTING_NOTION_PNG}`,
		);
		expect(resolved).toBeTypeOf("object");
		expect(resolved).toHaveProperty("src");
	});

	it("resolves legacy /images/notion/ and same-origin https:// paths to ImageMetadata", () => {
		const fromRelative = resolveNotionCoverAsset(
			`/images/notion/${EXISTING_NOTION_PNG}`,
		);
		const fromSameOrigin = resolveNotionCoverAsset(
			`https://blog.yunielacosta.com/images/notion/${EXISTING_NOTION_PNG}`,
		);

		expect(fromRelative).toBeTypeOf("object");
		expect(fromSameOrigin).toBeTypeOf("object");
	});

	it("preserves animated GIF, SVG, and external URL strings", () => {
		const gifPath =
			"/images/notion/4cc6f8ea-7093-4b89-9325-0b59f9f6173d/f0703ebe-642b-4e80-959c-e86b1571eecb.gif";
		const externalUrl = "https://images.unsplash.com/photo-123.jpg";

		expect(resolveNotionCoverAsset(gifPath)).toBe(gifPath);
		expect(resolveNotionCoverAsset(externalUrl)).toBe(externalUrl);
		expect(resolveNotionCoverAsset(undefined)).toBeUndefined();
	});
});
