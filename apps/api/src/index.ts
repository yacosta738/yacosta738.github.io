import { swaggerUI } from "@hono/swagger-ui";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { handleContactSubmission } from "./endpoints/contact-handler";
import { handleNewsletterSubscription } from "./endpoints/newsletter-handler";

// @hono/zod-openapi provides Zod with OpenAPI capabilities out-of-the-box.
// No need for extendZodWithOpenApi from @asteasolutions/zod-to-openapi.

// --- Zod Schemas for OpenAPI ---
const ContactSchema = z.object({
	name: z.string().max(100).openapi({ example: "John Doe" }),
	email: z.email().max(254).openapi({ example: "john.doe@example.com" }),
	subject: z.string().max(200).openapi({ example: "Regarding your services" }),
	message: z
		.string()
		.max(5000)
		.openapi({ example: "I would like to inquire about..." }),
	hcaptchaToken: z
		.string()
		.min(1)
		.max(4096)
		.openapi({ description: "hCaptcha client token" }),
	_gotcha: z
		.string()
		.max(100)
		.optional()
		.openapi({ description: "Honeypot field" }),
});

const NewsletterSchema = z.object({
	email: z.email().max(254).openapi({ example: "jane.doe@example.com" }),
	hcaptchaToken: z
		.string()
		.min(1)
		.max(4096)
		.openapi({ description: "hCaptcha client token" }),
	_gotcha: z
		.string()
		.max(100)
		.optional()
		.openapi({ description: "Honeypot field" }),
});

const SuccessResponseSchema = z.object({
	success: z.boolean().openapi({ example: true }),
	message: z.string(),
});

const ErrorResponseSchema = z.object({
	success: z.boolean().openapi({ example: false }),
	message: z.string(),
});

// --- Route Definitions for OpenAPI ---
const contactRoute = createRoute({
	method: "post",
	path: "/api/contact",
	request: {
		body: {
			content: {
				"application/json": {
					schema: ContactSchema,
				},
			},
		},
	},
	responses: {
		200: {
			description: "Successful response",
			content: { "application/json": { schema: SuccessResponseSchema } },
		},
		400: {
			description: "Bad request (validation error)",
			content: { "application/json": { schema: ErrorResponseSchema } },
		},
		500: {
			description: "Server error",
			content: { "application/json": { schema: ErrorResponseSchema } },
		},
	},
});

const newsletterRoute = createRoute({
	method: "post",
	path: "/api/newsletter",
	request: {
		body: {
			content: {
				"application/json": {
					schema: NewsletterSchema,
				},
			},
		},
	},
	responses: {
		200: {
			description: "Successful response",
			content: { "application/json": { schema: SuccessResponseSchema } },
		},
		400: {
			description: "Bad request (validation error)",
			content: { "application/json": { schema: ErrorResponseSchema } },
		},
		500: {
			description: "Server error",
			content: { "application/json": { schema: ErrorResponseSchema } },
		},
	},
});

// --- Hono App Initialization ---
const app = new OpenAPIHono<{ Bindings: Env }>({
	defaultHook: (result, c) => {
		if (!result.success) {
			return c.json({ success: false, message: "Invalid request" }, 400);
		}
	},
});
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const MAX_REQUEST_BODY_SIZE = 32 * 1024;

// In-memory fallback for local development (KV not available)
const rateLimitStore = new Map<
	string,
	{ count: number; windowStart: number }
>();
const isDevelopmentEnvironment = (environment: string): boolean =>
	environment === "development";

const resolveClientIp = (request: Request): string => {
	const cfIp = request.headers.get("CF-Connecting-IP")?.trim();
	return cfIp || "unknown";
};

const getExecutionContext = (
	c: Context<{ Bindings: Env }>,
): ExecutionContext | undefined => {
	try {
		return c.executionCtx;
	} catch {
		return undefined;
	}
};

// --- CORS Middleware ---
// Use an allowlist driven by the `ALLOWED_ORIGINS` environment variable.
// The value should be a comma-separated list of origins (for example:
// "https://example.com,https://app.example.com"). In local/test environments
// set it to the specific origins you need. Never use "*" in production.

/**
 * Parse allowed origins from environment variable
 * @param env - Environment object with string key-value pairs
 * @returns Array of allowed origin strings
 */
const parseAllowedOrigins = (
	env?: Record<string, string | undefined>,
): string[] => {
	const raw = env?.ALLOWED_ORIGINS;
	if (!raw) return [];
	return raw
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
};

/**
 * CORS middleware with allowlist validation
 * Uses c.env.ALLOWED_ORIGINS from Cloudflare Workers environment
 */
app.use("/*", async (c, next) => {
	const requestOrigin = c.req.header("origin");

	// Parse allowed origins from the Worker's environment bindings
	const allowedOrigins = parseAllowedOrigins({
		ALLOWED_ORIGINS: c.env.ALLOWED_ORIGINS,
	});

	// If no origin header, proceed without CORS headers (same-origin request)
	if (!requestOrigin) {
		return await next();
	}

	// If empty allowlist, log warning and deny CORS
	if (allowedOrigins.length === 0) {
		console.warn("ALLOWED_ORIGINS is not configured. Denying CORS request.");
		if (c.req.method === "OPTIONS") {
			return new Response("CORS not configured", { status: 403 });
		}
		return await next();
	}

	const originAllowed = allowedOrigins.includes(requestOrigin);

	// Reject disallowed origins
	if (!originAllowed) {
		console.warn(`CORS denied for origin: ${requestOrigin}`);
		if (c.req.method === "OPTIONS") {
			return new Response("CORS origin denied", { status: 403 });
		}
		// Continue without CORS headers - browser will block cross-origin access
		return await next();
	}

	// Set CORS headers for allowed origins
	c.header("Access-Control-Allow-Origin", requestOrigin);
	c.header("Vary", "Origin");
	c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
	c.header(
		"Access-Control-Allow-Headers",
		"Content-Type, YAP-AUTH-TOKEN, form-token-id",
	);
	c.header("Access-Control-Max-Age", "86400"); // Cache preflight for 24 hours

	// Handle preflight requests
	if (c.req.method === "OPTIONS") {
		return c.body(null, 204);
	}

	return await next();
});

const requestBodyLimit = bodyLimit({
	maxSize: MAX_REQUEST_BODY_SIZE,
	onError: (c) =>
		c.json({ success: false, message: "Request body is too large" }, 413),
});

app.use("/api/contact", requestBodyLimit);
app.use("/api/newsletter", requestBodyLimit);

/**
 * Distributed rate limiting for public form endpoints.
 * Uses Cloudflare KV in production for cross-isolate consistency.
 * Falls back to in-memory Map for local development.
 */
app.use("/api/*", async (c, next) => {
	if (c.req.method !== "POST") {
		return await next();
	}

	const path = c.req.path;
	if (path !== "/api/contact" && path !== "/api/newsletter") {
		return await next();
	}

	const now = Date.now();
	const ip = resolveClientIp(c.req.raw);
	const key = `rl:${path}:${ip}`;

	// Use KV when bound; only local development can use the in-memory fallback.
	const kv = c.env.RATE_LIMIT_KV;
	if (kv) {
		const raw = await kv.get(key);
		let nextCount = 1;
		if (raw) {
			const count = Number.parseInt(raw, 10);
			if (count >= RATE_LIMIT_MAX_REQUESTS) {
				c.header("Retry-After", "60");
				return c.json(
					{
						success: false,
						message: "Too many requests. Please try again later.",
					},
					429,
				);
			}
			nextCount = count + 1;
		}
		const writePromise = kv
			.put(key, String(nextCount), {
				expirationTtl: RATE_LIMIT_WINDOW_MS / 1000,
			})
			.catch((error: unknown) => {
				console.error("Failed to update rate limit counter in KV:", error);
			});
		getExecutionContext(c)?.waitUntil(writePromise);
		return await next();
	}

	if (!isDevelopmentEnvironment(c.env.APP_ENV)) {
		return c.json(
			{
				success: false,
				message: "Rate limiting service is unavailable",
			},
			503,
		);
	}

	// In-memory fallback for local development
	const entry = rateLimitStore.get(key);
	if (!entry || now - entry.windowStart >= RATE_LIMIT_WINDOW_MS) {
		rateLimitStore.set(key, { count: 1, windowStart: now });
		return await next();
	}

	if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
		const retryAfterSeconds = Math.max(
			1,
			Math.ceil((RATE_LIMIT_WINDOW_MS - (now - entry.windowStart)) / 1000),
		);
		c.header("Retry-After", String(retryAfterSeconds));
		return c.json(
			{
				success: false,
				message: "Too many requests. Please try again later.",
			},
			429,
		);
	}

	entry.count += 1;
	rateLimitStore.set(key, entry);
	return await next();
});

// --- OpenAPI Route Registration ---
app.openapi(contactRoute, handleContactSubmission);
app.openapi(newsletterRoute, handleNewsletterSubscription);

// --- OpenAPI Documentation Endpoints ---
// The explicit Worker environment controls documentation visibility.
app.use("*", async (c, next) => {
	if (
		(c.req.path === "/" || c.req.path === "/doc") &&
		!isDevelopmentEnvironment(c.env.APP_ENV)
	) {
		return c.notFound();
	}

	return await next();
});

app.get("/health", (c) => c.json({ status: "ok" }));

app.get(
	"/",
	swaggerUI({
		url: "/openapi.json",
	}),
);

app.doc("/openapi.json", {
	openapi: "3.0.0",
	info: {
		version: "1.0.0",
		title: "YAP API",
		description: "API for the portfolio website of Yuniel Acosta.",
	},
});

export default app;
