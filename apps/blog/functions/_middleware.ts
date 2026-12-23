import { scriptHashes } from "../generated/_csp-hashes.generated.js";
import { getLegacyDestination } from "./_legacy-paths";

interface PagesFunctionContext {
	request: Request;
	next: (input?: Request | string, init?: RequestInit) => Promise<Response>;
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

const HOMEPAGE_LINKS = [
	'</index.md>; rel="alternate"; type="text/markdown"',
	'</llms.txt>; rel="describedby"; type="text/plain"',
	'</rss.xml>; rel="alternate"; type="application/rss+xml"',
].join(", ");

const getQuality = (acceptHeader: string, mediaType: string): number => {
	const matchingRanges = acceptHeader
		.split(",")
		.map((range) => {
			const [rangeType, ...parameters] = range.trim().toLowerCase().split(";");
			const normalizedType = rangeType?.trim();
			const specificity =
				normalizedType === mediaType
					? 2
					: normalizedType === "text/*"
						? 1
						: normalizedType === "*/*"
							? 0
							: -1;

			if (specificity < 0) {
				return null;
			}

			const qualityParameter = parameters.find((parameter) =>
				parameter.trim().startsWith("q="),
			);
			const quality = qualityParameter
				? Number(qualityParameter.trim().slice(2))
				: 1;

			return {
				specificity,
				quality:
					Number.isFinite(quality) && quality >= 0 && quality <= 1
						? quality
						: 0,
			};
		})
		.filter((range): range is { specificity: number; quality: number } =>
			Boolean(range),
		);

	if (matchingRanges.length === 0) {
		return 0;
	}

	const mostSpecific = Math.max(
		...matchingRanges.map((range) => range.specificity),
	);
	return Math.max(
		...matchingRanges
			.filter((range) => range.specificity === mostSpecific)
			.map((range) => range.quality),
	);
};

const mergeVary = (vary: string | null, value: string): string => {
	const values = (vary ?? "")
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);

	if (!values.some((item) => item.toLowerCase() === value.toLowerCase())) {
		values.push(value);
	}

	return values.join(", ");
};

const addResponseHeaders = (
	response: Response,
	{ homepage = false, markdown = false } = {},
): Response => {
	const headers = new Headers(response.headers);
	headers.set("Vary", mergeVary(headers.get("Vary"), "Accept"));

	if (homepage) {
		headers.append("Link", HOMEPAGE_LINKS);
	}

	if (markdown) {
		headers.set("Content-Type", "text/markdown; charset=utf-8");
		headers.delete("Content-Length");
		headers.delete("Content-Encoding");
	}

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
};

const markdownNotFound = (response: Response): Response => {
	const headers = new Headers(response.headers);
	headers.set("Content-Type", "text/markdown; charset=utf-8");
	headers.set("Vary", mergeVary(headers.get("Vary"), "Accept"));
	headers.delete("Content-Length");
	headers.delete("Content-Encoding");
	return new Response(
		"# Page not found\n\nThe requested page does not exist. See [the site guide](https://blog.yunielacosta.com/llms.txt) to find available pages.\n",
		{ status: 404, statusText: response.statusText, headers },
	);
};

export async function onRequest(
	context: PagesFunctionContext,
): Promise<Response> {
	const { request } = context;
	const url = new URL(request.url);
	const acceptHeader = request.headers.get("Accept") ?? "text/html";
	const markdownQuality = getQuality(acceptHeader, "text/markdown");
	const htmlQuality = getQuality(acceptHeader, "text/html");
	const prefersMarkdown = markdownQuality > 0 && markdownQuality > htmlQuality;
	const isHomepage = url.pathname === "/";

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
						Vary: "Accept",
					},
				});
			}
		}
	}

	if (isHomepage && markdownQuality === 0 && htmlQuality === 0) {
		const notAcceptable = new Response("Not Acceptable", {
			status: 406,
			headers: { "Content-Type": "text/plain; charset=utf-8" },
		});
		const response = addResponseHeaders(notAcceptable, { homepage: true });
		response.headers.set("Content-Security-Policy", CSP_HEADER_VALUE);
		return response;
	}

	const assetResponse =
		isHomepage && prefersMarkdown
			? await context.next(new URL("/index.md", url).toString())
			: await context.next();
	let response = assetResponse;
	if (/^\/(?:en|es)(?:\/|$)/.test(url.pathname)) {
		const headers = new Headers(assetResponse.headers);
		headers.delete("location");
		headers.set("Content-Security-Policy", CSP_HEADER_VALUE);
		response = new Response(assetResponse.body, { status: 404, headers });
	}

	response =
		response.status === 404 && prefersMarkdown
			? markdownNotFound(response)
			: addResponseHeaders(response, {
					homepage: isHomepage,
					markdown: isHomepage && prefersMarkdown,
				});
	if (url.pathname === "/robots.txt") {
		response.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
	}
	response.headers.set("Content-Security-Policy", CSP_HEADER_VALUE);
	return response;
}
