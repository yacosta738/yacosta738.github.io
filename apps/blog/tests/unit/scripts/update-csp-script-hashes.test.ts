import { describe, expect, it } from "vitest";
import {
	extractInlineScriptHashes,
	hashInlineScript,
} from "../../../scripts/update-csp-script-hashes.mjs";

describe("update-csp-script-hashes", () => {
	it("hashes legitimate inline scripts outside article body containers", () => {
		const themeScript = "document.documentElement.classList.add('dark');";
		const html = `<!doctype html>
<html>
  <head>
    <script>${themeScript}</script>
    <script src="/_astro/bundle.js"></script>
  </head>
  <body>
    <main><p>Hello</p></main>
  </body>
</html>`;

		const hashes = extractInlineScriptHashes(html);
		expect(hashes.has(hashInlineScript(themeScript))).toBe(true);
		expect(hashes.size).toBe(1);
	});

	it("excludes inline scripts inside data-article-body and blog-prose containers", () => {
		const layoutScript = "window.__themeReady = true;";
		const articleScript1 = "window.__xssFromArticleBody = 1;";
		const articleScript2 = "window.__xssFromBlogProse = 2;";
		const articleScript3 = "window.__xssFromNestedDiv = 3;";

		const html = `<!doctype html>
<html>
  <head>
    <script>${layoutScript}</script>
  </head>
  <body>
    <article>
      <div class="mx-auto prose lg:prose-xl dark:prose-invert blog-prose" data-article-body>
        <p>Article intro</p>
        <script>${articleScript1}</script>
        <div>
          <script>${articleScript3}</script>
        </div>
      </div>
      <div class="blog-prose">
        <script>${articleScript2}</script>
      </div>
    </article>
  </body>
</html>`;

		const hashes = extractInlineScriptHashes(html);
		expect(hashes.has(hashInlineScript(layoutScript))).toBe(true);
		expect(hashes.has(hashInlineScript(articleScript1))).toBe(false);
		expect(hashes.has(hashInlineScript(articleScript2))).toBe(false);
		expect(hashes.has(hashInlineScript(articleScript3))).toBe(false);
		expect(hashes.size).toBe(1);
	});
});
