import { expect, test } from "@playwright/test";

const spanishPost = "/2022/10/22/caching-results-with-spring-boot/";
const spanishPostsWithLegacyLinks = [
	"/2023/02/02/15-ways-to-improve-the-speed-of-your-java-application/",
	"/2023/02/19/an-introduction-to-the-runtime-class-in-java/",
	"/2023/03/23/solid-principles-explained-building-more-maintainable-and-understandable-software/",
];

test.describe("Spanish-only blog", () => {
	test.use({ locale: "en-US" });

	for (const entry of ["/", "/blog/"]) {
		test(`opens the canonical Spanish edition from ${entry}`, async ({
			page,
		}) => {
			await page.goto(entry);
			await expect(page).toHaveURL((url) => url.pathname === "/");
			await expect(page.locator("html")).toHaveAttribute("lang", "es");
			const canonicalHref = await page
				.locator('head link[rel="canonical"]')
				.getAttribute("href");
			expect(new URL(canonicalHref ?? "", page.url()).pathname).toBe("/");
			await expect(
				page.locator(
					'head link[rel="alternate"]:not([type="application/rss+xml"])',
				),
			).toHaveCount(0);
			await expect(
				page.locator(
					'a[href="/es"], a[href^="/es/"], a[href="/en"], a[href^="/en/"]',
				),
			).toHaveCount(0);
			await expect(
				page.getByRole("link", { name: "Archivo en inglés" }),
			).toHaveCount(0);
			await expect(page.locator("locale-select")).toHaveCount(0);
			await expect(page.locator("#js-languageSuggest")).toHaveCount(0);
			await expect(
				page.locator('head link[type="application/rss+xml"]'),
			).toHaveAttribute("href", "/rss.xml");
		});
	}

	test("redirects a /blog article alias to its unprefixed route", async ({
		request,
	}) => {
		const response = await request.get(`/blog${spanishPost}`);
		const html = await response.text();

		expect(response.ok()).toBe(true);
		expect(html).toContain(`url=${spanishPost}`);
		expect(html).not.toMatch(/url=\/(?:en|es)\//);
	});

	test("does not publish locale-prefixed routes", async ({ request }) => {
		for (const path of [
			"/es",
			"/es/",
			"/en",
			"/en/",
			"/es/about/",
			"/en/about/",
			"/es/rss.xml",
			"/en/rss.xml",
		]) {
			const response = await request.get(path, { maxRedirects: 0 });
			expect(response.status()).toBe(404);
			expect(response.headers().location).toBeUndefined();
		}
	});

	test("serves Spanish articles at canonical root URLs", async ({
		page,
		request,
	}) => {
		const canonicalArticle = await request.get(spanishPost);
		expect(canonicalArticle.ok()).toBe(true);
		expect(await canonicalArticle.text()).toContain('lang="es"');
		await page.goto(spanishPost);
		const canonicalHref = await page
			.locator('head link[rel="canonical"]')
			.getAttribute("href");
		expect(new URL(canonicalHref ?? "", page.url()).pathname).toBe(spanishPost);
		await expect(
			page.locator(
				'head link[rel="alternate"]:not([type="application/rss+xml"])',
			),
		).toHaveCount(0);
		await expect(
			page.locator(
				'a[href="/es"], a[href^="/es/"], a[href="/en"], a[href^="/en/"]',
			),
		).toHaveCount(0);

		for (const path of [`/es${spanishPost}`, `/en${spanishPost}`]) {
			const response = await request.get(path, { maxRedirects: 0 });
			expect(response.status()).toBe(404);
			expect(response.headers().location).toBeUndefined();
		}
	});

	test("does not link to an English archive from Spanish articles", async ({
		page,
	}) => {
		await page.goto(spanishPost);
		await expect(
			page.getByRole("link", { name: "Archivo en inglés" }),
		).toHaveCount(0);
	});

	test("normalizes legacy locale links inside Spanish article content", async ({
		page,
		request,
	}) => {
		for (const article of spanishPostsWithLegacyLinks) {
			const response = await request.get(article);
			expect(
				response.ok(),
				`Expected ${article} to return a successful response`,
			).toBe(true);

			await page.goto(article);
			await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
			await expect(
				page.locator(
					'a[href="/es"], a[href^="/es/"], a[href="/en"], a[href^="/en/"]',
				),
			).toHaveCount(0);
		}
	});

	test("serves the Spanish feed at the canonical root", async ({ request }) => {
		const spanishFeed = await request.get("/rss.xml");
		expect(spanishFeed.ok()).toBe(true);
		const spanishXml = await spanishFeed.text();
		expect(spanishXml).toContain("<language>es</language>");
		expect(spanishXml).toContain(spanishPost);

		for (const path of ["/es/rss.xml", "/en/rss.xml"]) {
			const prefixedFeed = await request.get(path, { maxRedirects: 0 });
			expect(prefixedFeed.status()).toBe(404);
			expect(prefixedFeed.headers().location).toBeUndefined();
		}
	});
});
