import { expect, test } from "@playwright/test";

const englishPost = "/2022/10/22/caching-results-with-spring-boot/";
const spanishPost = `/es${englishPost}`;

test.describe("Spanish-only blog", () => {
	test.use({ locale: "en-US" });

	for (const entry of ["/", "/blog/", "/en/", "/en/blog/"]) {
		test(`opens the Spanish edition from ${entry}`, async ({ page }) => {
			await page.goto(entry);
			await expect(page).toHaveURL(/\/es\/$/);
			await expect(page.locator("html")).toHaveAttribute("lang", "es");
			await expect(
				page.getByRole("link", { name: "Archivo en inglés" }),
			).toHaveCount(0);
			await expect(page.locator("locale-select")).toHaveCount(0);
			await expect(page.locator("#js-languageSuggest")).toHaveCount(0);
			await expect(
				page.locator('head link[type="application/rss+xml"]'),
			).toHaveAttribute("href", "/es/rss.xml");
		});
	}

	test("does not serve articles at legacy English URLs", async ({
		request,
	}) => {
		for (const path of [englishPost, `/en${englishPost}`]) {
			const response = await request.get(path);
			expect(response.status()).toBe(404);
		}

		const spanishArticle = await request.get(spanishPost);
		expect(spanishArticle.ok()).toBe(true);
		expect(spanishArticle.url()).toContain(spanishPost);
	});

	test("does not link to an English archive from Spanish articles", async ({
		page,
	}) => {
		await page.goto(spanishPost);
		await expect(
			page.getByRole("link", { name: "Archivo en inglés" }),
		).toHaveCount(0);
	});

	test("serves the Spanish feed and redirects the legacy feed", async ({
		request,
	}) => {
		const spanishFeed = await request.get("/es/rss.xml");
		expect(spanishFeed.ok()).toBe(true);
		const spanishXml = await spanishFeed.text();
		expect(spanishXml).toContain("<language>es</language>");
		expect(spanishXml).toContain(spanishPost);

		const legacyFeed = await request.get("/rss.xml");
		expect(legacyFeed.ok()).toBe(true);
		expect(await legacyFeed.text()).toContain("Redirecting to: /es/rss.xml");

		const englishFeed = await request.get("/en/rss.xml");
		expect(englishFeed.status()).toBe(404);
	});
});
