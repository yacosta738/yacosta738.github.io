import { expect, test } from "@playwright/test";

test("side email button exposes its visible address and copy action", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.goto("/");
	const emailButton = page.locator("#side-email-btn");

	await expect(emailButton).toContainText("contact@yunielacosta.com");
	await expect(emailButton).toHaveAccessibleName(
		"Copy email address contact@yunielacosta.com",
	);
});

test("side email action uses Spanish accessible text on Spanish pages", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.goto("/es/");
	const emailButton = page.locator("#side-email-btn");

	await expect(emailButton).toContainText("contact@yunielacosta.com");
	await expect(emailButton).toHaveAccessibleName(
		"Copiar dirección de correo electrónico contact@yunielacosta.com",
	);
});
