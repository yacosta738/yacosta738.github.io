import { expect, test } from "@playwright/test";

const englishPost = "/2022/10/22/caching-results-with-spring-boot/";
const spanishPost = `/es${englishPost}`;

test.describe("Spanish blog and English archive", () => {
	test.use({ locale: "en-US" });

	for (const entry of ["/", "/blog/", "/en/", "/en/blog/"]) {
		test(`opens the Spanish edition from ${entry}`, async ({ page }) => {
			await page.goto(entry);
			await expect(page).toHaveURL(/\/es\/$/);
			await expect(page.locator("html")).toHaveAttribute("lang", "es");
			await expect(
				page.getByRole("link", { name: "Archivo en inglés" }),
			).toHaveAttribute("href", "/es/archivo-en/");
			await expect(page.locator("locale-select")).toHaveCount(0);
			await expect(page.locator("#js-languageSuggest")).toHaveCount(0);
			await expect(
				page.locator('head link[type="application/rss+xml"]'),
			).toHaveAttribute("href", "/es/rss.xml");
		});
	}

	test("keeps English articles at their original URLs", async ({ page }) => {
		await page.goto("/es/");
		await page.getByRole("link", { name: "Archivo en inglés" }).click();
		await expect(page).toHaveURL(/\/es\/archivo-en\/$/);
		await expect(
			page.getByRole("heading", { name: "Archivo en inglés", level: 1 }),
		).toBeVisible();

		const archivedPost = page.locator(
			`main ul[lang="en"] a[href="${englishPost}"]`,
		);
		await expect(archivedPost).toBeVisible();
		await archivedPost.click();
		await expect(page).toHaveURL((url) => url.pathname === englishPost);
		await expect(page.locator("html")).toHaveAttribute("lang", "en-US");

		await page.goto(spanishPost);
		await expect(page.locator("html")).toHaveAttribute("lang", "es");
		await expect(page).toHaveURL((url) => url.pathname === spanishPost);
	});

	test("keeps both feeds and advertises the Spanish one", async ({
		request,
	}) => {
		const spanishFeed = await request.get("/es/rss.xml");
		expect(spanishFeed.ok()).toBe(true);
		const spanishXml = await spanishFeed.text();
		expect(spanishXml).toContain("<language>es</language>");
		expect(spanishXml).toContain(spanishPost);

		const legacyFeed = await request.get("/rss.xml");
		expect(legacyFeed.ok()).toBe(true);
		expect(await legacyFeed.text()).toContain(englishPost);
	});
});
