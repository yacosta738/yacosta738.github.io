import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import Technologies from "@/components/atoms/Technologies.astro";
import { TECHNOLOGY_ICONS } from "@/components/atoms/technology-icons";

test("Technologies initial HTML omits technology-icon-template and inline svg tags", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(Technologies);

	expect(result).toContain('id="icons"');
	expect(result).not.toContain("technology-icon-template");
	expect(result).not.toContain("<svg");
});

test("lazy technology icon catalog provides 12 SVG definitions", () => {
	expect(TECHNOLOGY_ICONS).toHaveLength(12);
	for (const icon of TECHNOLOGY_ICONS) {
		expect(icon.name).toBeTruthy();
		expect(icon.viewBox).toBe("0 0 24 24");
		expect(icon.paths.length).toBeGreaterThan(0);
	}
});
