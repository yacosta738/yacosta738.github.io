import { expect, test } from "@playwright/test";

test("admin styles apply to runtime-generated CMS elements", async ({
	page,
}) => {
	await page.route(
		"https://unpkg.com/@sveltia/cms/dist/sveltia-cms.js",
		(route) => route.abort(),
	);
	await page.goto("/admin", { waitUntil: "domcontentloaded" });
	const styles = await page.evaluate(() => {
		const shell = document.createElement("div");
		shell.className = "app-shell";
		const heading = document.createElement("h1");
		shell.append(heading);

		const sidebar = document.createElement("aside");
		sidebar.className = "secondary-sidebar";
		document.body.append(shell, sidebar);

		return {
			userSelect: getComputedStyle(heading).userSelect,
			sidebarMinWidth: getComputedStyle(sidebar).minWidth,
		};
	});

	expect(styles).toEqual({ userSelect: "text", sidebarMinWidth: "340px" });
});
