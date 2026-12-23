const TOOL_NAME = "get_portfolio_overview";
const TOOL_TITLE = "Get portfolio overview";
const TOOL_DESCRIPTION =
	"Summarize Yuniel Acosta's background and provide links to portfolio sections. Use this when a user asks about Yuniel, his work, or where to find portfolio information.";

const inputSchema = {
	type: "object",
	properties: {},
	additionalProperties: false,
};

const outputSchema = {
	type: "object",
	properties: {
		summary: { type: "string" },
		links: {
			type: "array",
			items: {
				type: "object",
				properties: {
					label: { type: "string" },
					url: { type: "string" },
				},
				required: ["label", "url"],
				additionalProperties: false,
			},
		},
	},
	required: ["summary", "links"],
	additionalProperties: false,
};

const annotations = { readOnlyHint: true };

function getOverview(documentObject, origin) {
	const summary =
		documentObject
			.querySelector("#about")
			?.textContent?.replace(/\s+/gu, " ")
			.trim() ?? "";
	const links = Array.from(
		documentObject.querySelectorAll("nav a[href], main a[href]"),
	)
		.map((link) => {
			const label = link.textContent?.replace(/\s+/gu, " ").trim();
			const url = new URL(link.href, origin);
			return url.origin === origin && label ? { label, url: url.href } : null;
		})
		.filter((link) => link !== null)
		.slice(0, 12);

	return { summary, links };
}

export function registerPortfolioTools(windowObject, documentObject) {
	const controller = new AbortController();
	const execute = async () =>
		getOverview(documentObject, windowObject.location.origin);
	const toolManager = windowObject.toolManager;
	const modelContext = documentObject.modelContext;
	let registration;

	if (typeof toolManager?.registerTool === "function") {
		registration = toolManager.registerTool(
			{
				name: TOOL_NAME,
				naturalLanguageProperties: {
					title: TOOL_TITLE,
					description: TOOL_DESCRIPTION,
					inputSchema,
					outputSchema,
					annotations,
				},
				execute,
			},
			{ signal: controller.signal },
		);
	} else if (typeof modelContext?.registerTool === "function") {
		registration = modelContext.registerTool(
			{
				name: TOOL_NAME,
				title: TOOL_TITLE,
				description: TOOL_DESCRIPTION,
				inputSchema,
				annotations,
				execute,
			},
			{ signal: controller.signal },
		);
	} else {
		return controller;
	}

	Promise.resolve(registration).catch(() => controller.abort());
	windowObject.addEventListener("pagehide", () => controller.abort(), {
		once: true,
	});
	windowObject.addEventListener("astro:before-swap", () => controller.abort(), {
		once: true,
	});
	return controller;
}
