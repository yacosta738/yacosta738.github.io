import { expect, test } from "@playwright/test";
import { selectors } from "../fixtures";

const loader = "https://margindrop.profiletailors.com/feedback-loader.js";

test("mounts feedback only on the canonical blog, as a round side launcher", async ({
	page,
	baseURL,
}, testInfo) => {
	let loads = 0;
	await page.route(loader, (route) => {
		loads += 1;
		return route.fulfill({
			contentType: "application/javascript",
			body: `
				const widget = document.createElement("div");
				widget.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:2147483000;display:flex;flex-direction:column;align-items:flex-end";
				widget.innerHTML = '<iframe style="width:min(380px,calc(100vw - 32px));height:min(560px,calc(100vh - 100px))" id="margindrop-widget-2" title="Comentarios" hidden></iframe><button aria-controls="margindrop-widget-2" aria-expanded="false">Compartir comentarios</button>';
				const [frame, trigger] = widget.children;
				trigger.style.cssText = "background:#18181b;color:white;border:0;border-radius:9999px;padding:12px 18px";
				trigger.addEventListener("click", () => {
					frame.hidden = !frame.hidden;
					trigger.setAttribute("aria-expanded", String(!frame.hidden));
					trigger.textContent = frame.hidden ? "Compartir comentarios" : "Cerrar comentarios";
				});
				document.body.append(widget);
			`,
		});
	});

	await page.goto("/");
	const mount = page.locator("#site-feedback");
	const script = page.locator(selectors.feedback.loader);
	await expect(script).toHaveCount(0);
	const isBlog =
		testInfo.config.configFile
			?.replaceAll("\\", "/")
			.endsWith("/apps/blog/playwright.config.ts") === true;
	const origin = isBlog
		? "https://blog.yunielacosta.com"
		: "https://yunielacosta.com";
	if (!baseURL) throw new Error("Missing preview origin");

	// Replay the built site under the canonical hostname, without contacting Margindrop.
	await page.route(
		(url) => url.origin === origin,
		async (route) => {
			const url = new URL(route.request().url());
			await route.fulfill({
				response: await page.request.get(
					new URL(url.pathname + url.search, baseURL).href,
				),
			});
		},
	);

	if (!isBlog) {
		for (const path of ["/", "/es/"]) {
			await page.goto(origin + path);
			await expect(mount).toHaveCount(0);
			await expect(script).toHaveCount(0);
		}
		expect(loads).toBe(0);
		await page.unrouteAll({ behavior: "wait" });
		return;
	}

	await page.goto(origin);
	const button = page.locator(selectors.feedback.widget);
	const panel = page.locator("#margindrop-widget-2");
	await expect(button).toBeVisible();
	await expect(button).toBeInViewport({ ratio: 1 });
	await expect(button).toHaveAccessibleName("Compartir comentarios");
	await expect(button).toHaveCSS("border-top-left-radius", "50%");
	await expect(button).toHaveCSS("width", "48px");
	await expect(button).toHaveCSS("height", "48px");
	expect(
		await button.evaluate(
			(element) => getComputedStyle(element, "::before").maskImage,
		),
	).toMatch(/^url\(/);
	await expect(button.locator("..")).toHaveCSS("position", "fixed");
	await expect(script).toHaveCount(1);
	await expect(script).toHaveAttribute("data-project-id", "2");
	await expect(script).toHaveAttribute("data-locale", "es");
	await expect(script).toHaveAttribute("data-composer", "roomy");
	await expect(script).toHaveAttribute("async", "");

	await page.locator("html").evaluate((root) => {
		root.classList.remove("dark");
		root.classList.add("light");
	});
	await expect(button).toHaveCSS("color", "rgb(12, 107, 107)");
	await page.locator("html").evaluate((root) => {
		root.classList.remove("light");
		root.classList.add("dark");
	});
	await expect(button).toHaveCSS("color", "rgb(93, 230, 216)");
	await expect(panel).toBeHidden();

	await button.click();
	await expect(panel).toBeVisible();
	await expect(panel).toBeInViewport({ ratio: 1 });
	await expect(button).toHaveAccessibleName("Cerrar comentarios");
	const openPanel = await panel.boundingBox();
	const fixedButton = await button.boundingBox();
	if (!openPanel || !fixedButton) throw new Error("Missing feedback controls");
	expect(openPanel.y + openPanel.height).toBeLessThan(fixedButton.y);
	const viewport = page.viewportSize();
	if (!viewport) throw new Error("Missing browser viewport");
	// The production loader owns inline defaults. The blog widens the form,
	// while reserving space for the circular launcher and viewport gutters.
	expect(openPanel.width).toBeCloseTo(Math.min(520, viewport.width - 36), 0);
	expect(openPanel.height).toBeCloseTo(Math.min(640, viewport.height - 92), 0);
	expect(openPanel.x).toBeGreaterThanOrEqual(16);
	expect(openPanel.y).toBeGreaterThanOrEqual(16);
	await button.press("Enter");
	await expect(panel).toBeHidden();

	await page.waitForFunction(() => Number.isInteger(history.state?.index));
	await page.evaluate(() => {
		const link = document.createElement("a");
		link.href = "/2022/09/13/rebuilding-site-with-astro/";
		link.textContent = "Navigate within site";
		document.querySelector("main")?.prepend(link);
	});
	await page.getByRole("link", { name: "Navigate within site" }).press("Enter");
	await expect(page).toHaveURL(
		/\/2022\/09\/13\/rebuilding-site-with-astro\/?$/,
	);
	await page.evaluate(() => window.scrollTo({ top: 350, behavior: "instant" }));
	const toTop = page.locator("#to-top-button");
	await expect(toTop).toBeVisible();
	const backToTop = await toTop.boundingBox();
	const launcher = await button.boundingBox();
	if (!backToTop || !launcher) throw new Error("Missing floating controls");
	expect(backToTop.y + backToTop.height).toBeLessThan(launcher.y);
	await expect(button).toBeInViewport({ ratio: 1 });
	expect(loads).toBe(1);
	await page.unrouteAll({ behavior: "wait" });
});
