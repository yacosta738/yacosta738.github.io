import { expect, test } from "@playwright/test";

const loader = "https://margindrop.profiletailors.com/feedback-loader.js";

test("loads one asynchronous Margindrop widget for project 2", async ({
	page,
}) => {
	await page.route(loader, (route) =>
		route.fulfill({ contentType: "application/javascript", body: "" }),
	);

	await page.goto("/");
	const script = page.locator(`script[src="${loader}"]`);
	await expect(script).toHaveCount(1, { timeout: 5000 });
	await expect(script).toHaveAttribute("data-project-id", "2");
	await expect(script).toHaveAttribute("async", "");
	await expect(script).toHaveAttribute(
		"data-locale",
		(await page.locator("html").getAttribute("lang"))?.split("-")[0] ?? "en",
	);
});
