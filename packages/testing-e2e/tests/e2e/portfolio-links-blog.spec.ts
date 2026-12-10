import { expect, test } from "@playwright/test";

const portfolioLinks = [
	["Acerca de", "about"],
	["Experiencia", "experience"],
	["Trabajo", "projects"],
	["Contacto", "contact"],
] as const;

for (const viewport of ["desktop", "mobile"] as const) {
	test(`Spanish blog navigation opens portfolio sections on ${viewport}`, async ({
		page,
	}) => {
		await page.setViewportSize(
			viewport === "desktop"
				? { width: 1440, height: 900 }
				: { width: 440, height: 956 },
		);
		await page.goto("/");

		const navigation =
			viewport === "mobile"
				? page.locator("#mobile-drawer nav")
				: page.locator("ul").filter({ has: page.locator("#nav-about") });
		if (viewport === "mobile") {
			await page
				.locator('button[aria-controls="mobile-drawer"]:visible')
				.click();
		}
		await expect(navigation).toBeVisible();

		for (const [label, anchor] of portfolioLinks) {
			await expect(
				navigation.getByRole("link", { name: label, exact: true }),
			).toHaveAttribute("href", `https://yunielacosta.com/es/#${anchor}`);
		}

		await expect(
			navigation.getByRole("link", { name: "Blog", exact: true }),
		).toHaveAttribute("href", "/");
	});
}
