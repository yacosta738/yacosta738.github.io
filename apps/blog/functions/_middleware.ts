import { scriptHashes } from "../generated/_csp-hashes.generated.js";
import { getLegacyDestination } from "./_legacy-paths";

interface PagesFunctionContext {
	request: Request;
	next: () => Promise<Response>;
	env: {
		ASSETS: { fetch: (request: Request) => Promise<Response> };
	};
}

const SCRIPT_SRC_BASE =
	"'self' 'wasm-unsafe-eval' https://js.hcaptcha.com https://challenges.cloudflare.com https://static.cloudflareinsights.com https://analytics.ahrefs.com https://margindrop.profiletailors.com";

const CSP_DIRECTIVES: string[] = [
	"default-src 'self'",
	`script-src ${SCRIPT_SRC_BASE} ${scriptHashes.join(" ")}`,
	"style-src 'self' 'unsafe-inline' https://hcaptcha.com",
	"img-src 'self' data: https: blob:",
	"font-src 'self' data:",
	"connect-src 'self' https://api.hcaptcha.com https://hcaptcha.com https://*.hcaptcha.com https://cloudflareinsights.com https://api.yunielacosta.com https://margindrop.profiletailors.com",
	"worker-src 'self' blob:",
	"frame-src https://hcaptcha.com https://challenges.cloudflare.com https://*.hcaptcha.com https://margindrop.profiletailors.com",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self' https://api.hcaptcha.com",
	"frame-ancestors 'none'",
];

const CSP_HEADER_VALUE = CSP_DIRECTIVES.join("; ");

export async function onRequest(
	context: PagesFunctionContext,
): Promise<Response> {
	const { request } = context;
	const url = new URL(request.url);
	if (request.method === "GET" || request.method === "HEAD") {
		const pathname = getLegacyDestination(url.pathname);
		if (pathname) {
			// Check the deployed asset rather than redirecting unknown slugs to a 404.
			const target = new URL(url.origin);
			target.pathname = pathname;
			const asset = await context.env.ASSETS.fetch(
				new Request(target, { method: "HEAD", redirect: "manual" }),
			);
			const contentType = asset.headers.get("content-type") ?? "";
			const expectedType = pathname === "/rss.xml" ? /xml/i : /^text\/html\b/i;
			if (asset.status === 200 && expectedType.test(contentType)) {
				return new Response(null, {
					status: 301,
					headers: {
						Location: pathname + url.search,
						"Content-Security-Policy": CSP_HEADER_VALUE,
					},
				});
			}
		}
	}

	const response = await context.next();
	if (/^\/(?:en|es)(?:\/|$)/.test(url.pathname)) {
		const headers = new Headers(response.headers);
		headers.delete("location");
		headers.set("Content-Security-Policy", CSP_HEADER_VALUE);
		return new Response(response.body, { status: 404, headers });
	}

	response.headers.set("Content-Security-Policy", CSP_HEADER_VALUE);
	return response;
}
