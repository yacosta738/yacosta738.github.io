import { scriptHashes } from "./_csp-hashes.generated.js";

interface PagesFunctionContext {
	request: Request;
	next: () => Promise<Response>;
}

const SCRIPT_SRC_BASE =
	"'self' 'wasm-unsafe-eval' https://js.hcaptcha.com https://challenges.cloudflare.com https://static.cloudflareinsights.com https://analytics.ahrefs.com";

const CSP_DIRECTIVES: string[] = [
	"default-src 'self'",
	`script-src ${SCRIPT_SRC_BASE} ${scriptHashes.join(" ")}`,
	"style-src 'self' 'unsafe-inline' https://hcaptcha.com",
	"img-src 'self' data: https: blob:",
	"font-src 'self' data:",
	"connect-src 'self' https://api.hcaptcha.com https://hcaptcha.com https://*.hcaptcha.com https://cloudflareinsights.com https://api.yunielacosta.com",
	"worker-src 'self' blob:",
	"frame-src https://hcaptcha.com https://challenges.cloudflare.com https://*.hcaptcha.com",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self' https://api.hcaptcha.com",
	"frame-ancestors 'none'",
];

const CSP_HEADER_VALUE = CSP_DIRECTIVES.join("; ");

export async function onRequest(
	context: PagesFunctionContext,
): Promise<Response> {
	const url = new URL(context.request.url);
	if (
		(context.request.method === "GET" || context.request.method === "HEAD") &&
		["/", "/blog", "/blog/", "/en", "/en/", "/en/blog", "/en/blog/"].includes(
			url.pathname,
		)
	) {
		url.pathname = "/es/";
		return Response.redirect(url, 301);
	}

	const response = await context.next();
	response.headers.set("Content-Security-Policy", CSP_HEADER_VALUE);
	return response;
}
