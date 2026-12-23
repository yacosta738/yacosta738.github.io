import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

// Exercise the exact SVG toolchain resolved by both applications, rather than a
// separately installed test dependency. This guards the temporary SVGO overrides.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><style>g > .shape:nth-child(1){fill:#25a660} .shape + rect {stroke:#080} [lang] > [width] {opacity:0.8}</style><defs><linearGradient id="gradient"><stop stop-color="#abc"/></linearGradient></defs><g aria-label="group" lang="es" xml:lang="es"><rect class="shape" width="10" height="10" fill="url(#gradient)"/><rect class="shape" x="10" y="10" width="10" height="10"/><g visibility="hidden"><path visibility="visible" d="M0 0L10 10"/></g></g></svg>`;

for (const app of ["portfolio", "blog"]) {
	const require = createRequire(
		fileURLToPath(new URL(`../../apps/${app}/package.json`, import.meta.url)),
	);
	const astroRequire = createRequire(require.resolve("astro/package.json"));
	const svgoPath = astroRequire.resolve("svgo");
	const svgoRequire = createRequire(svgoPath);

	describe(`${app} SVG toolchain compatibility`, () => {
		it("preserves selector tokens and traversal classification used by SVGO", async () => {
			const { parse, isTraversal } = await import(
				pathToFileURL(svgoRequire.resolve("css-what")).href
			);
			const [tokens] = parse("g > .shape:nth-child(1)");
			expect(tokens.map(({ type }) => type)).toEqual([
				"tag",
				"child",
				"attribute",
				"pseudo",
			]);
			expect(tokens.map(isTraversal)).toEqual([false, true, false, false]);
			expect(tokens[2]).toMatchObject({
				name: "class",
				action: "element",
				value: "shape",
			});
			const [nested] = parse("g:is(.one, #two):not([hidden])");
			expect(nested[1].data).toHaveLength(2);
			expect(nested[2].data[0][0]).toMatchObject({
				name: "hidden",
				action: "exists",
			});
		});

		it("preserves SVG styling and visible shapes through the optimizer", async () => {
			const { optimize } = await import(pathToFileURL(svgoPath).href);
			const { data } = optimize(svg);
			expect(data).toContain('style="fill:#25a660"');
			expect(data).toContain('style="stroke:#080"');
			expect(data).toContain('visibility="visible"');
			const selected = optimize(svg, {
				plugins: [
					{
						name: "removeAttributesBySelector",
						params: {
							selector: "g > rect.shape:nth-child(1)",
							attributes: ["class"],
						},
					},
				],
			}).data;
			expect(selected).toContain('<rect width="10" height="10"');
			expect(selected).toContain('<rect class="shape" x="10" y="10"');
			const inlined = optimize(svg, {
				plugins: [
					"inlineStyles",
					"convertOneStopGradients",
					"removeHiddenElems",
					"removeDeprecatedAttrs",
					"removeUnknownsAndDefaults",
				],
			}).data;
			expect(inlined).toContain('style="fill:#25a660"');
			expect(inlined).toContain('style="stroke:#080"');
			expect(inlined).toContain('visibility="visible"');
			expect(inlined).not.toContain("linearGradient");
		});

		it("supports CommonJS consumers under the workspace Node runtime", () => {
			const { optimize } = astroRequire("svgo");
			expect(optimize(svg).data).toContain('style="fill:#25a660"');
		});
	});
}
