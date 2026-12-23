import { describe, expect, it, vi } from "vitest";
import { registerPortfolioTools } from "../../../src/scripts/webmcp.js";

function createDocumentContext() {
	return {
		querySelector: vi.fn((selector: string) =>
			selector === "#about"
				? { textContent: "Yuniel builds reliable backend systems." }
				: null,
		),
		querySelectorAll: vi.fn(() => [
			{
				href: "https://yunielacosta.com/projects/",
				textContent: "Projects",
			},
		]),
	};
}

describe("WebMCP portfolio tools", () => {
	it("registers the current ToolManager definition and unregisters on page hide", async () => {
		const registerTool = vi.fn().mockResolvedValue(undefined);
		const addEventListener = vi.fn();
		const documentContext = createDocumentContext();
		const windowContext = {
			location: { origin: "https://yunielacosta.com" },
			toolManager: { registerTool },
			addEventListener,
		};

		const controller = registerPortfolioTools(windowContext, documentContext);
		const [tool, options] = registerTool.mock.calls[0];

		expect(tool.name).toBe("get_portfolio_overview");
		expect(tool.naturalLanguageProperties).toMatchObject({
			title: expect.any(String),
			description: expect.any(String),
			inputSchema: { type: "object" },
			outputSchema: { type: "object" },
			annotations: { readOnlyHint: true },
		});
		const execution = tool.execute();
		expect(execution).toBeInstanceOf(Promise);
		await expect(execution).resolves.toMatchObject({
			summary: "Yuniel builds reliable backend systems.",
			links: [
				{
					label: "Projects",
					url: "https://yunielacosta.com/projects/",
				},
			],
		});
		expect(options.signal).toBeInstanceOf(AbortSignal);
		expect(addEventListener).toHaveBeenCalledWith(
			"pagehide",
			expect.any(Function),
			{ once: true },
		);
		controller.abort();
		expect(options.signal.aborted).toBe(true);
	});

	it("falls back to the legacy document ModelContext registration shape", () => {
		const registerTool = vi.fn().mockResolvedValue(undefined);
		const documentContext = {
			...createDocumentContext(),
			modelContext: { registerTool },
		};
		const windowContext = {
			location: { origin: "https://yunielacosta.com" },
			addEventListener: vi.fn(),
		};

		registerPortfolioTools(windowContext, documentContext);
		const [tool, options] = registerTool.mock.calls[0];

		expect(tool).toMatchObject({
			name: "get_portfolio_overview",
			title: expect.any(String),
			description: expect.any(String),
			inputSchema: { type: "object" },
			annotations: { readOnlyHint: true },
		});
		expect(tool).not.toHaveProperty("outputSchema");
		expect(tool.execute()).toBeInstanceOf(Promise);
		expect(options.signal).toBeInstanceOf(AbortSignal);
	});
});
