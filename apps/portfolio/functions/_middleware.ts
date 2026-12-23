import { scriptHashes } from "./_csp-hashes.generated.js";

interface PagesFunctionContext {
	request: Request;
	next: (input?: Request | string, init?: RequestInit) => Promise<Response>;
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

const HOMEPAGE_LINKS = [
	'</index.md>; rel="alternate"; type="text/markdown"',
	'</llms.txt>; rel="describedby"; type="text/plain"',
	'</api/>; rel="service-doc"; type="text/html"',
	'</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
	'</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/ai-catalog+json"',
	'</.well-known/agent-skills/index.json>; rel="describedby"; type="application/json"',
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
		"# Page not found\n\nThe requested page does not exist. See [the site guide](https://yunielacosta.com/llms.txt) to find available pages.\n",
		{ status: 404, statusText: response.statusText, headers },
	);
};

export async function onRequest(
	context: PagesFunctionContext,
): Promise<Response> {
	const requestUrl = new URL(context.request.url);
	const acceptHeader = context.request.headers.get("Accept") ?? "text/html";
	const markdownQuality = getQuality(acceptHeader, "text/markdown");
	const htmlQuality = getQuality(acceptHeader, "text/html");
	const prefersMarkdown = markdownQuality > 0 && markdownQuality > htmlQuality;
	const isHomepage = requestUrl.pathname === "/";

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
			? await context.next(new URL("/index.md", requestUrl).toString())
			: await context.next();

	const response =
		assetResponse.status === 404 && prefersMarkdown
			? markdownNotFound(assetResponse)
			: addResponseHeaders(assetResponse, {
					homepage: isHomepage,
					markdown: isHomepage && prefersMarkdown,
				});

	if (requestUrl.pathname === "/robots.txt") {
		response.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
	}

	if (requestUrl.pathname.startsWith("/.well-known/")) {
		response.headers.set("Access-Control-Allow-Origin", "*");
		response.headers.set("Cache-Control", "public, max-age=3600");
	}

	if (requestUrl.pathname === "/.well-known/api-catalog") {
		response.headers.set(
			"Content-Type",
			'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
		);
	} else if (requestUrl.pathname === "/.well-known/ai-catalog.json") {
		response.headers.set("Content-Type", "application/ai-catalog+json");
	} else if (requestUrl.pathname === "/.well-known/agent-skills/index.json") {
		response.headers.set("Content-Type", "application/json");
	} else if (
		requestUrl.pathname === "/index.md" ||
		requestUrl.pathname === "/agent-instructions.md" ||
		requestUrl.pathname.endsWith("/SKILL.md")
	) {
		response.headers.set("Content-Type", "text/markdown; charset=utf-8");
	}

	response.headers.set("Content-Security-Policy", CSP_HEADER_VALUE);
	return response;
}
