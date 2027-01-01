import { expect, test } from "@playwright/test";
import { auditRoute } from "../fixtures/a11y";

/**
 * Blog-specific a11y audit routes.
 * Excluded from portfolio test runs via testIgnore pattern.
 */
test.describe("Accessibility audit (blog)", () => {
	test("article links include their visible CTA in the accessible name", async ({
		page,
	}) => {
		await page.goto("/");

		const articleLinks = page.locator(".blog-article-card__link");
		await expect(articleLinks.first()).toBeVisible();

		for (const articleLink of await articleLinks.all()) {
			await expect(articleLink).toHaveAccessibleName(/Read more|Leer más/);
		}
	});

	for (const article of [
		{
			route: "/2022/10/22/caching-results-with-spring-boot/",
			title: "Cacheando resultados con Spring Boot",
			authorName: "Yuniel Acosta Pérez",
			authorHref: "/author/yuniel-acosta-perez/",
			dateIso: "2022-10-21T23:18:16.315Z",
			dateYear: "2022",
			readingTimePattern: /Tiempo de lectura:\s*\d+\s*min/i,
		},
		{
			route: "/2023/04/03/understanding-cors-in-web-development/",
			title: "Comprendiendo CORS en el Desarrollo Web",
			authorName: "Yuniel Acosta Pérez",
			authorHref: "/author/yuniel-acosta-perez/",
			dateIso: "2023-04-03T08:06:22.454Z",
			dateYear: "2023",
			readingTimePattern: /Tiempo de lectura:\s*\d+\s*min/i,
		},
	] as const) {
		test(`article ${article.route} exposes visible title as h1 accessible name and renders post metadata`, async ({
			page,
		}) => {
			await page.goto(article.route);

			const postHeader = page.locator(".blog-post-header");
			await expect(postHeader).toBeVisible();

			await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
			const heading = postHeader.getByRole("heading", {
				level: 1,
				name: article.title,
				exact: true,
			});
			await expect(heading).toBeVisible();
			await expect(heading).toHaveText(article.title);
			await expect(heading).toHaveAccessibleName(article.title);
			expect(await heading.getAttribute("aria-label")).toBeNull();

			const authorLink = postHeader.getByRole("link", {
				name: article.authorName,
				exact: true,
			});
			await expect(authorLink).toBeVisible();
			await expect(authorLink).toHaveAttribute("href", article.authorHref);

			const timeElement = postHeader.locator("time");
			await expect(timeElement).toBeVisible();
			await expect(timeElement).toHaveAttribute("datetime", article.dateIso);
			await expect(timeElement).toContainText(article.dateYear);

			await expect(postHeader).toContainText(article.readingTimePattern);
		});
	}

	for (const theme of ["light", "dark"] as const) {
		test(`blog homepage has no ${theme} theme violations`, async ({ page }) => {
			await auditRoute(page, "/", theme);
		});

		test(`search page has no ${theme} theme violations`, async ({ page }) => {
			await auditRoute(page, "/search", theme);
		});

		test(`Spanish blog homepage has no ${theme} theme violations`, async ({
			page,
		}) => {
			await auditRoute(page, "/es", theme);
		});
	}
});
