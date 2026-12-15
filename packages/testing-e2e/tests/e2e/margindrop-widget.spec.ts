import { expect, test } from "@playwright/test";
import { selectors } from "../fixtures";

const loader = "https://margindrop.profiletailors.com/feedback-loader.js";

test.describe("Margindrop widget", () => {
	test("loads only on the canonical origin and survives client navigation", async ({
		page,
		baseURL,
	}) => {
		// Mirror how the official loader appends its controls, without contacting Margindrop.
		let loads = 0;
		await page.route(loader, (route) => {
			loads += 1;
			return route.fulfill({
				contentType: "application/javascript",
				body: `
					const widget = document.createElement("div");
					widget.style.cssText = "position:fixed;right:24px;bottom:24px;display:flex;flex-direction:column;align-items:flex-end";
					widget.innerHTML = '<button aria-controls="margindrop-widget-2">Feedback</button><iframe id="margindrop-widget-2" title="Feedback"></iframe>';
					widget.firstElementChild.style.cssText = "background:#18181b;color:white;border:0;border-radius:9999px;padding:12px 18px";
					widget.lastElementChild.style.height = "8px";
					document.body.append(widget);
				`,
			});
		});

		// Preview URLs are not authorized to load project 2.
		await page.goto("/");
		const script = page.locator(selectors.feedback.loader);
		const html = page.locator(selectors.language.htmlLang);
		await expect(html).toHaveAttribute(
			"data-margindrop-origin",
			/^https:\/\/(blog\.)?yunielacosta\.com$/,
		);
		const origin = await html.getAttribute("data-margindrop-origin");
		if (!origin || !baseURL)
			throw new Error("Missing canonical or preview origin");
		await expect(script).toHaveCount(0);
		expect(loads).toBe(0);

		// Serve real built pages under the canonical hostname in this test only.
		await page.route(
			(url) => url.origin === origin,
			async (route) => {
				const url = new URL(route.request().url());
				const local = new URL(url.pathname + url.search, baseURL);
				await route.fulfill({
					response: await route.fetch({ url: local.href }),
				});
			},
		);
		await page.goto(origin);

		// A same-language transition keeps one live instance instead of adding global listeners.
		const widget = page.locator(selectors.feedback.widget);
		await expect(widget).toBeVisible();
		await expect(script).toHaveCount(1);
		await expect(script).toHaveAttribute("data-project-id", "2");
		await expect(script).toHaveAttribute("async", "");
		const isBlog = new URL(origin).hostname.startsWith("blog.");
		await expect(script).toHaveAttribute("data-locale", isBlog ? "es" : "en");
		const button = page.getByRole("button", { name: "Feedback", exact: true });
		const widgetContainer = button.locator("..");
		if (isBlog) {
			await expect(widgetContainer).toHaveCSS("right", "24px");
			await expect(button).toHaveCSS("background-color", "rgb(24, 24, 27)");
		} else {
			const sideEmail = page
				.locator("aside")
				.filter({ has: page.locator("#side-email-btn") });
			if (await sideEmail.isVisible()) {
				const email = await sideEmail.boundingBox();
				const trigger = await button.boundingBox();
				if (!email || !trigger) throw new Error("Missing portfolio controls");
				expect(email.x - (trigger.x + trigger.width)).toBeGreaterThanOrEqual(
					16,
				);
			} else {
				await expect(widgetContainer).toHaveCSS("right", "24px");
			}

			await html.evaluate((root) => {
				root.classList.remove("dark");
				root.classList.add("light");
			});
			await expect(button).toHaveCSS("color", "rgb(6, 95, 70)");
			await html.evaluate((root) => {
				root.classList.remove("light");
				root.classList.add("dark");
			});
			await expect(button).toHaveCSS("color", "rgb(92, 227, 198)");
		}
		const sameLanguagePath = isBlog ? "/about/" : "/projects/";
		await page.waitForFunction(() => Number.isInteger(history.state?.index));
		await page.evaluate((path) => {
			const link = document.createElement("a");
			link.href = path;
			link.textContent = "Navigate within site";
			document.querySelector("main")?.prepend(link);
		}, sameLanguagePath);
		await page
			.getByRole("link", { name: "Navigate within site" })
			.press("Enter");
		await expect(page).toHaveURL(
			new RegExp(sameLanguagePath.replace(/\/$/, "/?$")),
		);
		await expect(widget).toBeVisible();
		expect(loads).toBe(1);

		// Changing the portfolio language loads a fresh document and a translated widget.
		if (!isBlog) {
			await page.evaluate(() => {
				const link = document.createElement("a");
				link.href = "/es/";
				document.body.append(link);
				link.click();
			});
			await expect(page).toHaveURL(/\/es\/$/);
			await expect(widget).toBeVisible();
			await expect(script).toHaveAttribute("data-locale", "es");
			expect(loads).toBe(2);
		}

		await page.unrouteAll({ behavior: "wait" });
	});
});
