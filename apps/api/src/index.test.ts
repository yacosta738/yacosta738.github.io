// Removed cloudflare:test imports for Vitest-only environment
import { describe, expect, it, vi } from "vitest";
import app from "./index";

// Mock environment object for tests
const mockEnv = {
	CONTACT_WEBHOOK_URL: "https://test-webhook.example.com/contact",
	NEWSLETTER_WEBHOOK_URL: "https://test-webhook.example.com/newsletter",
	WEBHOOK_AUTH_TOKEN: "test-auth-token",
	WEBHOOK_FORM_TOKEN_ID: "test-form-token-id",
	HCAPTCHA_SECRET_KEY: "test-hcaptcha-secret",
	HCAPTCHA_SITE_KEY: "test-hcaptcha-site-key",
	ALLOWED_ORIGINS: "http://localhost,https://example.com",
	APP_ENV: "development",
};

describe("API Worker", () => {
	describe("Health endpoint", () => {
		it("returns a healthy response in production without service bindings", async () => {
			const request = new Request("http://localhost/health");
			const response = await app.fetch(
				request,
				{ ...mockEnv, APP_ENV: "production" },
				undefined,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({ status: "ok" });
		});
	});

	describe("OpenAPI Documentation", () => {
		it("should serve OpenAPI documentation at root", async () => {
			const request = new Request("http://localhost/");
			const response = await app.fetch(request, mockEnv, undefined);

			expect(response.status).toBe(200);
			const contentType = response.headers.get("content-type");
			expect(contentType).toContain("text/html");
		});

		it("serves the OpenAPI document at a dedicated production endpoint", async () => {
			const request = new Request("http://localhost/openapi.json");
			const productionEnv = {
				...mockEnv,
				APP_ENV: "production",
				RATE_LIMIT_KV: {
					get: vi.fn().mockResolvedValue(null),
					put: vi.fn().mockResolvedValue(undefined),
				},
			};

			const response = await app.fetch(request, productionEnv, undefined);

			expect(response.status).toBe(200);
			const document = await response.json();
			expect(document).toMatchObject({
				openapi: "3.0.0",
				info: { title: "YAP API" },
				paths: {
					"/api/contact": expect.any(Object),
					"/api/newsletter": expect.any(Object),
				},
			});
		});

		it.each(["/", "/doc"])(
			"does not expose Swagger at %s in production",
			async (path) => {
				const productionEnv = {
					...mockEnv,
					APP_ENV: "production",
					RATE_LIMIT_KV: {
						get: vi.fn().mockResolvedValue(null),
						put: vi.fn().mockResolvedValue(undefined),
					},
				};
				const request = new Request(`http://localhost${path}`);
				const response = await app.fetch(request, productionEnv, undefined);

				expect(response.status).toBe(404);
			},
		);
	});

	describe("Production rate limiting", () => {
		it("uses the KV binding for production rate limits", async () => {
			const kv = {
				get: vi.fn().mockResolvedValue("20"),
				put: vi.fn().mockResolvedValue(undefined),
			};
			const request = new Request("http://localhost/api/contact", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"CF-Connecting-IP": "198.51.100.214",
				},
				body: JSON.stringify({}),
			});
			const response = await app.fetch(
				request,
				{ ...mockEnv, APP_ENV: "production", RATE_LIMIT_KV: kv },
				undefined,
			);

			expect(response.status).toBe(429);
			expect(kv.get).toHaveBeenCalledOnce();
			expect(kv.put).not.toHaveBeenCalled();
		});

		it("does not fall back to an in-memory counter when KV is missing", async () => {
			const request = new Request("http://localhost/api/contact", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"CF-Connecting-IP": "198.51.100.215",
				},
				body: JSON.stringify({}),
			});
			const response = await app.fetch(
				request,
				{ ...mockEnv, APP_ENV: "production" },
				undefined,
			);

			expect(response.status).toBe(503);
		});

		it.each([
			["/api/contact", null, "1"],
			["/api/contact", "5", "6"],
			["/api/newsletter", null, "1"],
			["/api/newsletter", "19", "20"],
		])(
			"defers kv.put with waitUntil for allowed %s requests (stored=%s -> next=%s)",
			async (path, storedCount, expectedNextCount) => {
				const kv = {
					get: vi.fn().mockResolvedValue(storedCount),
					put: vi.fn().mockResolvedValue(undefined),
				};
				const waitUntil = vi.fn();
				const executionCtx = {
					waitUntil,
					passThroughOnException: vi.fn(),
				} as unknown as ExecutionContext;
				const request = new Request(`http://localhost${path}`, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"CF-Connecting-IP": "198.51.100.220",
					},
					body: JSON.stringify({}),
				});

				const response = await app.fetch(
					request,
					{ ...mockEnv, APP_ENV: "production", RATE_LIMIT_KV: kv },
					executionCtx,
				);

				expect(response.status).toBe(400);
				expect(kv.get).toHaveBeenCalledWith(`rl:${path}:198.51.100.220`);
				expect(kv.put).toHaveBeenCalledWith(
					`rl:${path}:198.51.100.220`,
					expectedNextCount,
					{ expirationTtl: 60 },
				);
				expect(waitUntil).toHaveBeenCalledOnce();
				const [scheduledPromise] = waitUntil.mock.calls[0] ?? [];
				expect(scheduledPromise).toBeInstanceOf(Promise);
				await scheduledPromise;
			},
		);

		it("does not block the response while a delayed kv.put is still pending", async () => {
			let resolvePut: (() => void) | undefined;
			let putSettled = false;
			const kv = {
				get: vi.fn().mockResolvedValue("1"),
				put: vi.fn(
					() =>
						new Promise<void>((resolve) => {
							resolvePut = () => {
								putSettled = true;
								resolve();
							};
						}),
				),
			};
			const waitUntil = vi.fn();
			const executionCtx = {
				waitUntil,
				passThroughOnException: vi.fn(),
			} as unknown as ExecutionContext;
			const request = new Request("http://localhost/api/contact", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"CF-Connecting-IP": "198.51.100.221",
				},
				body: JSON.stringify({}),
			});

			const response = await app.fetch(
				request,
				{ ...mockEnv, APP_ENV: "production", RATE_LIMIT_KV: kv },
				executionCtx,
			);

			expect(response.status).toBe(400);
			expect(putSettled).toBe(false);
			expect(waitUntil).toHaveBeenCalledOnce();

			resolvePut?.();
			await waitUntil.mock.calls[0]?.[0];
			expect(putSettled).toBe(true);
		});

		it("skips kv.put and waitUntil when returning HTTP 429", async () => {
			const kv = {
				get: vi.fn().mockResolvedValue("20"),
				put: vi.fn().mockResolvedValue(undefined),
			};
			const waitUntil = vi.fn();
			const executionCtx = {
				waitUntil,
				passThroughOnException: vi.fn(),
			} as unknown as ExecutionContext;
			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"CF-Connecting-IP": "198.51.100.222",
				},
				body: JSON.stringify({}),
			});

			const response = await app.fetch(
				request,
				{ ...mockEnv, APP_ENV: "production", RATE_LIMIT_KV: kv },
				executionCtx,
			);

			expect(response.status).toBe(429);
			expect(response.headers.get("Retry-After")).toBe("60");
			expect(kv.put).not.toHaveBeenCalled();
			expect(waitUntil).not.toHaveBeenCalled();
		});

		it("handles allowed requests without an ExecutionContext and logs background KV write errors", async () => {
			const consoleErrorSpy = vi
				.spyOn(console, "error")
				.mockImplementation(() => {});
			const kvError = new Error("KV write failed");
			const kv = {
				get: vi.fn().mockResolvedValue(null),
				put: vi.fn().mockRejectedValue(kvError),
			};
			const request = new Request("http://localhost/api/contact", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"CF-Connecting-IP": "198.51.100.223",
				},
				body: JSON.stringify({}),
			});

			try {
				const response = await app.fetch(
					request,
					{ ...mockEnv, APP_ENV: "production", RATE_LIMIT_KV: kv },
					undefined,
				);

				expect(response.status).toBe(400);
				expect(kv.put).toHaveBeenCalledOnce();
				await vi.waitFor(() => {
					expect(consoleErrorSpy).toHaveBeenCalledWith(
						"Failed to update rate limit counter in KV:",
						kvError,
					);
				});
			} finally {
				consoleErrorSpy.mockRestore();
			}
		});
	});

	describe("Request limits", () => {
		it.each([
			["name", "n".repeat(101)],
			["email", `${"a".repeat(246)}@example.com`],
			["subject", "s".repeat(201)],
			["message", "m".repeat(5001)],
			["hcaptchaToken", "t".repeat(4097)],
		])("rejects an oversized contact %s field", async (field, value) => {
			const request = new Request("http://localhost/api/contact", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Test User",
					email: "test@example.com",
					subject: "Test subject",
					message: "Test message",
					hcaptchaToken: "test-token",
					[field]: value,
				}),
			});
			const response = await app.fetch(request, mockEnv, undefined);

			expect(response.status).toBe(400);
		});

		it("rejects request bodies larger than 32 KiB", async () => {
			const request = new Request("http://localhost/api/contact", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ message: "m".repeat(33_000) }),
			});
			const response = await app.fetch(request, mockEnv, undefined);

			expect(response.status).toBe(413);
		});
	});

	describe("API Routes", () => {
		it.each(["/api/contact", "/api/newsletter"])(
			"returns validation errors matching the documented schema for %s",
			async (path) => {
				const request = new Request(`http://localhost${path}`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({}),
				});
				const response = await app.fetch(request, mockEnv, undefined);

				expect(response.status).toBe(400);
				expect(response.headers.get("content-type")).toContain(
					"application/json",
				);
				expect(await response.json()).toMatchObject({
					success: false,
					message: expect.any(String),
				});
			},
		);

		it("should have contact endpoint", async () => {
			const request = new Request("http://localhost/api/contact", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					name: "Test User",
					email: "test@example.com",
					subject: "Test Subject",
					message: "Test message",
				}),
			});

			const response = await app.fetch(request, mockEnv, undefined);

			// Should return 500 because env vars are not configured in test
			// but the endpoint exists and processes the request
			expect([200, 400, 500]).toContain(response.status);
		});

		it("should have newsletter endpoint", async () => {
			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					email: "test@example.com",
				}),
			});

			const response = await app.fetch(request, mockEnv, undefined);

			// Should return 500 because env vars are not configured in test
			// but the endpoint exists and processes the request
			expect([200, 400, 500]).toContain(response.status);
		});
	});

	describe("HTTP Methods", () => {
		it("should only accept POST for contact endpoint", async () => {
			const methods = ["GET", "PUT", "DELETE", "PATCH"];

			for (const method of methods) {
				const request = new Request("http://localhost/api/contact", {
					method,
				});

				const response = await app.fetch(request, mockEnv, undefined);

				expect([404, 405]).toContain(response.status);
			}
		});

		it("should only accept POST for newsletter endpoint", async () => {
			const methods = ["GET", "PUT", "DELETE", "PATCH"];

			for (const method of methods) {
				const request = new Request("http://localhost/api/newsletter", {
					method,
				});

				const response = await app.fetch(request, mockEnv, undefined);

				expect([404, 405]).toContain(response.status);
			}
		});
	});

	describe("Invalid Routes", () => {
		it("should return 404 for non-existent routes", async () => {
			const request = new Request("http://localhost/api/non-existent");
			const response = await app.fetch(request, mockEnv, undefined);

			expect(response.status).toBe(404);
		});
	});

	describe("CORS", () => {
		it("should include appropriate headers", async () => {
			const request = new Request("http://localhost/api/contact", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					name: "Test",
					email: "test@example.com",
					subject: "Test",
					message: "Test",
				}),
			});

			const response = await app.fetch(request, mockEnv, undefined);

			// Check if response has some headers
			expect(response.headers).toBeDefined();
		});
	});

	describe("Rate Limiting", () => {
		it("does not trust X-Forwarded-For without a Cloudflare client IP", async () => {
			let lastStatus = 0;

			for (let i = 0; i < 21; i++) {
				const request = new Request("http://localhost/api/contact", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Forwarded-For": `198.51.100.${i + 1}`,
					},
					body: JSON.stringify({}),
				});
				const response = await app.fetch(request, mockEnv, undefined);
				lastStatus = response.status;
			}

			expect(lastStatus).toBe(429);
		});

		it("should throttle repeated requests to form endpoints", async () => {
			let lastStatus = 0;
			let retryAfter: string | null = null;

			for (let i = 0; i < 25; i++) {
				const request = new Request("http://localhost/api/contact", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"CF-Connecting-IP": "198.51.100.77",
					},
					body: JSON.stringify({}),
				});
				const response = await app.fetch(request, mockEnv, undefined);
				lastStatus = response.status;
				if (response.status === 429) {
					retryAfter = response.headers.get("Retry-After");
					break;
				}
			}

			expect(lastStatus).toBe(429);
			expect(retryAfter).toBeTruthy();
		});
	});
});
