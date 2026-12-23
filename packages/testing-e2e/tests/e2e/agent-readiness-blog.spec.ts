import { expect, test } from "@playwright/test";

test.describe("Agent readiness (blog)", () => {
	test("homepage explains its purpose", async ({ page }) => {
		await page.goto("/");

		await expect(
			page.getByText("Este blog, escrito por Yuniel Acosta", { exact: false }),
		).toBeVisible();
		await expect(page.locator('meta[name="description"]')).toHaveAttribute(
			"content",
			"Artículos de Yuniel Acosta en español sobre ingeniería de software, arquitectura backend, rendimiento y herramientas de desarrollo.",
		);
	});

	test("homepage identifies its author without duplicating WebSite", async ({
		page,
	}) => {
		await page.goto("/");

		const structuredData = await page
			.locator('head script[type="application/ld+json"]')
			.evaluateAll((scripts) =>
				scripts.map((script) => JSON.parse(script.textContent ?? "{}")),
			);

		expect(
			structuredData.filter((item) => item["@type"] === "WebSite"),
		).toHaveLength(1);
		expect(structuredData).toContainEqual(
			expect.objectContaining({ "@type": "Person", name: "Yuniel Acosta" }),
		);
	});
});
