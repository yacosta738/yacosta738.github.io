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
});
