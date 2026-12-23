import { describe, expect, it, vi } from "vitest";
import { onRequest } from "../../../functions/_middleware";

function createContext(pathname: string, method = "GET", assetStatus = 200) {
	const isFeed = pathname.startsWith("/es/rss.xml");
	return {
		request: new Request(`https://blog.example.com${pathname}`, { method }),
		next: vi.fn(async () => new Response("fallback", { status: 200 })),
		env: {
			ASSETS: {
				fetch: vi.fn(
					async (_request: Request) =>
						new Response(null, {
							status: assetStatus,
							headers: {
								"content-type": isFeed ? "application/rss+xml" : "text/html",
							},
						}),
				),
			},
		},
	};
}

describe("blog middleware", () => {
	it("requires immediate revalidation for robots.txt", async () => {
		const response = await onRequest(createContext("/robots.txt"));

		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=0, must-revalidate",
		);
	});

	it.each([
		["/es", "/"],
		["/es/blog/", "/"],
		["/es/about", "/about/"],
		["/es/rss.xml", "/rss.xml"],
		["/es/blog/tag/kotlin/page/2/", "/tag/kotlin/page/2/"],
		["/en/2023/02/02/singleton-pattern/", "/2023/02/02/singleton-pattern/"],
		["/es/2023/02/02/singleton-pattern/", "/2023/02/02/singleton-pattern/"],
		["/es/blog/2026/05/02/ulid/?ref=old", "/2026/05/02/ulid/?ref=old"],
	])(
		"redirects %s to the corresponding existing Spanish asset",
		async (from, to) => {
			const context = createContext(from);
			const response = await onRequest(context);
			expect(response.status).toBe(301);
			expect(response.headers.get("location")).toBe(to);
			expect(response.headers.get("Content-Security-Policy")).toBeTruthy();
			expect(context.next).not.toHaveBeenCalled();
			const probe = context.env.ASSETS.fetch.mock.calls[0]?.[0];
			expect(probe?.method).toBe("HEAD");
			expect(probe?.url).toBe(`https://blog.example.com${to.split("?")[0]}`);
		},
	);

	it.each([
		"/en/2026/05/02/ulid/",
		"/es/legacy/",
		"/es//evil.example",
		"/es/admin/",
	])("does not try to find a replacement for %s", async (pathname) => {
		const context = createContext(pathname);
		const response = await onRequest(context);
		expect(response.status).toBe(404);
		expect(response.headers.get("location")).toBeNull();
		expect(context.env.ASSETS.fetch).not.toHaveBeenCalled();
	});

	it.each([301, 404, 500])(
		"does not redirect to an asset that returns %i",
		async (status) => {
			const response = await onRequest(
				createContext("/es/2026/05/02/missing/", "GET", status),
			);
			expect(response.status).toBe(404);
			expect(response.headers.get("location")).toBeNull();
		},
	);

	it("supports HEAD without redirecting POST requests", async () => {
		expect((await onRequest(createContext("/es/about/", "HEAD"))).status).toBe(
			301,
		);
		const post = createContext("/es/about/", "POST");
		expect((await onRequest(post)).status).toBe(404);
		expect(post.env.ASSETS.fetch).not.toHaveBeenCalled();
	});

	it("passes canonical responses through with the CSP header", async () => {
		const context = createContext("/about/");
		const response = await onRequest(context);
		expect(response.status).toBe(200);
		expect(await response.text()).toBe("fallback");
		const csp = response.headers.get("Content-Security-Policy")?.split("; ");
		const origin = "https://margindrop.profiletailors.com";

		for (const directive of ["script-src", "connect-src", "frame-src"]) {
			const sources = csp?.find((value) => value.startsWith(`${directive} `));
			expect(sources?.split(" ")).toContain(origin);
		}
		expect(csp).toContain("default-src 'self'");
		expect(csp).toContain("object-src 'none'");
		expect(csp).toContain("base-uri 'self'");
		const scriptSources = csp?.find((value) => value.startsWith("script-src "));
		expect(scriptSources).not.toContain("'unsafe-inline'");
		expect(scriptSources).not.toContain("'unsafe-eval'");
		expect(csp).toContain("frame-ancestors 'none'");
		expect(context.env.ASSETS.fetch).not.toHaveBeenCalled();
	});

	describe("Markdown content negotiation", () => {
		function createNegotiationContext(
			pathname: string,
			accept: string,
			response: Response,
		) {
			const request = new Request(`https://blog.example.com${pathname}`, {
				headers: { Accept: accept },
			});
			const next = vi.fn(async (input?: Request | string) => {
				if (
					typeof input === "string" &&
					new URL(input).pathname === "/index.md"
				) {
					return new Response("# Blog de Yuniel Acosta\n", {
						headers: { "Content-Type": "text/plain; charset=utf-8" },
					});
				}
				return response.clone();
			});
			return {
				context: {
					request,
					next,
					env: { ASSETS: { fetch: vi.fn() } },
				},
				next,
			};
		}

		it("serves the Markdown homepage and links only existing discovery routes", async () => {
			const { context, next } = createNegotiationContext(
				"/",
				"text/markdown",
				new Response("<html>Homepage</html>", {
					headers: { "Content-Type": "text/html; charset=utf-8" },
				}),
			);

			const response = await onRequest(context);

			expect(response.status).toBe(200);
			expect(response.headers.get("Content-Type")).toBe(
				"text/markdown; charset=utf-8",
			);
			expect(response.headers.get("Vary")).toContain("Accept");
			expect(response.headers.get("Link")).toContain(
				'</index.md>; rel="alternate"; type="text/markdown"',
			);
			expect(response.headers.get("Link")).toContain(
				'</llms.txt>; rel="describedby"; type="text/plain"',
			);
			expect(response.headers.get("Link")).toContain(
				'</rss.xml>; rel="alternate"; type="application/rss+xml"',
			);
			expect(response.headers.get("Link")).not.toContain(".well-known");
			expect(await response.text()).toContain("# Blog de Yuniel Acosta");
			expect(next).toHaveBeenCalledWith("https://blog.example.com/index.md");
		});

		it("preserves HTML for HTML clients and merges Accept into Vary", async () => {
			const { context, next } = createNegotiationContext(
				"/",
				"text/html",
				new Response("<html>Homepage</html>", {
					headers: {
						"Content-Type": "text/html; charset=utf-8",
						Vary: "accept-encoding",
					},
				}),
			);

			const response = await onRequest(context);

			expect(response.status).toBe(200);
			expect(response.headers.get("Content-Type")).toBe(
				"text/html; charset=utf-8",
			);
			expect(response.headers.get("Vary")?.toLowerCase()).toContain("accept");
			expect(response.headers.get("Vary")?.toLowerCase()).toContain(
				"accept-encoding",
			);
			expect(await response.text()).toContain("<html>Homepage</html>");
			expect(next).toHaveBeenCalledWith();
		});

		it("returns a Markdown explanation for a missing route and keeps 404", async () => {
			const { context } = createNegotiationContext(
				"/missing-route/",
				"text/markdown",
				new Response("Not found", {
					status: 404,
					headers: { "Content-Type": "text/html; charset=utf-8" },
				}),
			);

			const response = await onRequest(context);
			const body = await response.text();

			expect(response.status).toBe(404);
			expect(response.headers.get("Content-Type")).toBe(
				"text/markdown; charset=utf-8",
			);
			expect(response.headers.get("Vary")).toContain("Accept");
			expect(body).toContain("# Page not found");
			expect(body).toContain("https://blog.yunielacosta.com/llms.txt");
		});

		it("keeps the HTML representation when HTML has the higher quality", async () => {
			const { context, next } = createNegotiationContext(
				"/",
				"text/html;q=0.8, text/markdown;q=0.4",
				new Response("<html>Homepage</html>", {
					headers: { "Content-Type": "text/html; charset=utf-8" },
				}),
			);

			const response = await onRequest(context);

			expect(response.headers.get("Content-Type")).toBe(
				"text/html; charset=utf-8",
			);
			expect(next).toHaveBeenCalledWith();
		});

		it("prefers Markdown when Markdown has the higher quality", async () => {
			const { context, next } = createNegotiationContext(
				"/",
				"text/html;q=0.4, text/markdown;q=0.8",
				new Response("<html>Homepage</html>", {
					headers: { "Content-Type": "text/html; charset=utf-8" },
				}),
			);

			const response = await onRequest(context);

			expect(response.headers.get("Content-Type")).toBe(
				"text/markdown; charset=utf-8",
			);
			expect(next).toHaveBeenCalledWith("https://blog.example.com/index.md");
		});

		it("preserves HTML for a missing route requested as HTML", async () => {
			const { context } = createNegotiationContext(
				"/missing-route/",
				"text/html",
				new Response("HTML not found", {
					status: 404,
					headers: { "Content-Type": "text/html; charset=utf-8" },
				}),
			);

			const response = await onRequest(context);

			expect(response.status).toBe(404);
			expect(response.headers.get("Content-Type")).toBe(
				"text/html; charset=utf-8",
			);
			expect(await response.text()).toBe("HTML not found");
		});

		it("returns 406 when the homepage client accepts neither representation", async () => {
			const { context, next } = createNegotiationContext(
				"/",
				"application/json",
				new Response("<html>Homepage</html>", {
					headers: { "Content-Type": "text/html; charset=utf-8" },
				}),
			);

			const response = await onRequest(context);

			expect(response.status).toBe(406);
			expect(response.headers.get("Vary")).toContain("Accept");
			expect(response.headers.get("Link")).toContain("/index.md");
			expect(next).not.toHaveBeenCalled();
		});
	});
});
