import { expect, test } from "@playwright/test";

const article = "/2022/10/22/caching-results-with-spring-boot/";
const destinations = [
	/aka Twitter/,
	"Facebook",
	"LinkedIn",
	"Reddit",
	"Telegram",
	"WhatsApp",
	"Email",
];

test("renders all share glyphs in the built reading toolbar and copies each instance independently", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: {
				writeText: (value: string) => {
					document.documentElement.dataset.lastCopiedShareUrl = value;
					return Promise.resolve();
				},
			},
		});
	});
	await page.goto(article);

	const toolbar = page.locator("[data-progress-bar] [data-social-share]");
	const footer = page.locator(".blog-post-footer [data-social-share]");
	await page.evaluate(() => window.scrollTo({ top: 780, behavior: "instant" }));
	await expect(toolbar).toBeVisible();

	for (const name of destinations) {
		const link = toolbar.getByRole("link", { name });
		await expect(link).toBeVisible();
		const glyph = link.locator("svg");
		await expect(glyph).toBeVisible();
		await expect(glyph.locator("use")).toHaveCount(0);
		expect(
			await glyph.evaluate(
				(element) => (element as SVGSVGElement).getBBox().width,
			),
		).toBeGreaterThan(0);
	}
	const copyButton = toolbar.getByRole("button");
	const footerCopy = footer.getByRole("button");
	const copyIcon = copyButton.locator("[data-share-copy-icon]");
	const button = await copyButton.boundingBox();
	const icon = await copyIcon.boundingBox();
	const nearbyGlyph = await toolbar
		.getByRole("link", { name: "Email" })
		.locator("svg")
		.boundingBox();
	if (!button || !icon || !nearbyGlyph) {
		throw new Error("Missing geometry for the reading toolbar copy button");
	}
	expect(
		Math.abs(button.x + button.width / 2 - (icon.x + icon.width / 2)),
	).toBeLessThan(1);
	expect(
		Math.abs(button.y + button.height / 2 - (icon.y + icon.height / 2)),
	).toBeLessThan(1);

	expect(
		Math.abs(
			nearbyGlyph.y + nearbyGlyph.height / 2 - (icon.y + icon.height / 2),
		),
	).toBeLessThan(1);

	await copyButton.click();
	await expect(page.locator("html")).toHaveAttribute(
		"data-last-copied-share-url",
		page.url(),
	);
	await expect(copyButton.locator("[data-share-copied-icon]")).toBeVisible();
	await expect(footerCopy.locator("[data-share-copied-icon]")).toBeHidden();
	await expect(copyIcon).toBeVisible();

	await page.locator("html").evaluate((element) => {
		delete element.dataset.lastCopiedShareUrl;
	});
	await footerCopy.click();
	await expect(footerCopy.locator("[data-share-copied-icon]")).toBeVisible();
	await expect(page.locator("html")).toHaveAttribute(
		"data-last-copied-share-url",
		page.url(),
	);
});
