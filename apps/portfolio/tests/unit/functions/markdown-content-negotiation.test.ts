import { describe, expect, it, vi } from "vitest";
import { onRequest } from "../../../functions/_middleware";

interface TestContext {
	request: Request;
	next: (input?: Request | string, init?: RequestInit) => Promise<Response>;
}

function createContext(accept: string, status = 200) {
	const request = new Request("https://yunielacosta.com/", {
		headers: { Accept: accept },
	});
	const next = vi.fn(async (input?: Request | string) => {
		const path =
			typeof input === "string"
				? new URL(input).pathname
				: input instanceof Request
					? new URL(input.url).pathname
					: new URL(request.url).pathname;

		if (path === "/index.md") {
			return new Response("# Yuniel Acosta\n\nMarkdown homepage.", {
				headers: { "Content-Type": "text/plain" },
			});
		}

		return new Response("<html><body>Homepage</body></html>", {
			status,
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				Vary: "accept-encoding",
			},
		});
	});

	return { context: { request, next } satisfies TestContext, next };
}

function varyValues(response: Response): string[] {
	return (response.headers.get("Vary") ?? "")
		.split(",")
		.map((value) => value.trim().toLowerCase());
}

describe("Cloudflare Pages Markdown negotiation", () => {
	it("requires immediate revalidation for robots.txt", async () => {
		const { context } = createContext("text/plain");
		context.request = new Request("https://yunielacosta.com/robots.txt");

		const response = await onRequest(context);

		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=0, must-revalidate",
		);
	});

	it("serves the Markdown alternate at the homepage URL", async () => {
		const { context, next } = createContext("text/markdown");

		const response = await onRequest(context);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"text/markdown; charset=utf-8",
		);
		expect(varyValues(response)).toContain("accept");
		expect(response.headers.get("Link")).toContain('rel="alternate"');
		expect(response.headers.get("Link")).toContain('rel="api-catalog"');
		expect(response.headers.get("Link")).toContain('rel="ai-catalog"');
		expect(await response.text()).toContain("# Yuniel Acosta");
		expect(next).toHaveBeenCalledWith("https://yunielacosta.com/index.md");
	});

	it("keeps the HTML homepage for HTML clients and varies caches by Accept", async () => {
		const { context, next } = createContext("text/html");

		const response = await onRequest(context);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"text/html; charset=utf-8",
		);
		expect(varyValues(response)).toEqual(
			expect.arrayContaining(["accept", "accept-encoding"]),
		);
		expect(await response.text()).toContain("<html>");
		expect(next).toHaveBeenCalledWith();
	});

	it("adds Accept to Vary for other HTML routes for edge Markdown conversion", async () => {
		const { context } = createContext("text/html");
		context.request = new Request("https://yunielacosta.com/about/", {
			headers: { Accept: "text/html" },
		});

		const response = await onRequest(context);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"text/html; charset=utf-8",
		);
		expect(varyValues(response)).toContain("accept");
	});

	it.each([
		{
			path: "/.well-known/api-catalog",
			contentType:
				'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
		},
		{
			path: "/.well-known/ai-catalog.json",
			contentType: "application/ai-catalog+json",
		},
		{
			path: "/.well-known/agent-skills/index.json",
			contentType: "application/json",
		},
	])("sets discovery headers for $path", async ({ path, contentType }) => {
		const { context } = createContext("application/json");
		context.request = new Request(`https://yunielacosta.com${path}`, {
			headers: { Accept: "application/json" },
		});

		const response = await onRequest(context);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(contentType);
		expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
		expect(response.headers.get("Cache-Control")).toBe("public, max-age=3600");
	});

	it("returns a Markdown explanation for a missing path without changing 404", async () => {
		const { context } = createContext("text/markdown", 404);
		context.request = new Request("https://yunielacosta.com/missing-page", {
			headers: { Accept: "text/markdown" },
		});

		const response = await onRequest(context);
		const body = await response.text();

		expect(response.status).toBe(404);
		expect(response.headers.get("Content-Type")).toBe(
			"text/markdown; charset=utf-8",
		);
		expect(varyValues(response)).toContain("accept");
		expect(body.length).toBeGreaterThan(20);
		expect(body).toContain("does not exist");
		expect(body).toContain("https://yunielacosta.com/llms.txt");
	});

	it("prefers Markdown when its quality value is higher", async () => {
		const { context, next } = createContext(
			"text/html;q=0.7, text/markdown;q=0.9",
		);

		const response = await onRequest(context);

		expect(response.headers.get("Content-Type")).toBe(
			"text/markdown; charset=utf-8",
		);
		expect(next).toHaveBeenCalledWith("https://yunielacosta.com/index.md");
	});

	it("keeps HTML when the client ranks it above Markdown", async () => {
		const { context, next } = createContext(
			"text/markdown;q=0.4, text/html;q=0.8",
		);

		const response = await onRequest(context);

		expect(response.headers.get("Content-Type")).toBe(
			"text/html; charset=utf-8",
		);
		expect(next).toHaveBeenCalledWith();
	});

	it("returns 406 when the client accepts neither supported representation", async () => {
		const { context, next } = createContext("application/json");

		const response = await onRequest(context);

		expect(response.status).toBe(406);
		expect(varyValues(response)).toContain("accept");
		expect(next).not.toHaveBeenCalled();
	});

	it("honors an explicit zero quality for Markdown over a wildcard range", async () => {
		const { context, next } = createContext("text/markdown;q=0, */*;q=1");

		const response = await onRequest(context);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"text/html; charset=utf-8",
		);
		expect(next).toHaveBeenCalledWith();
	});
});
