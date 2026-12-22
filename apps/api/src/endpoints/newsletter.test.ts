import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import app from "../index";
import * as hcaptcha from "../utils/hcaptcha";

// Mock the hCaptcha utility
vi.mock("../utils/hcaptcha");

// Mock fetch for the webhook call
const mockFetch = vi.fn();
globalThis.fetch = mockFetch;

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

describe("Newsletter Endpoint", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		// Mock hCaptcha to always succeed
		vi.spyOn(hcaptcha, "verifyHCaptcha").mockResolvedValue({
			success: true,
			message: "Captcha verified",
		});
	});

	describe("Deployed origin configuration", () => {
		const config = readFileSync(
			fileURLToPath(new URL("../../wrangler.jsonc", import.meta.url).href),
			"utf8",
		);
		const configuredOriginLists = Array.from(
			config.matchAll(/"ALLOWED_ORIGINS"\s*:\s*"([^"]+)"/g),
			([, origins]) => origins,
		);
		const configuredOrigins = configuredOriginLists[0];
		const env = { ...mockEnv, ALLOWED_ORIGINS: configuredOrigins };
		const blog = "https://blog.yunielacosta.com";

		it("does not configure wildcard origins", () => {
			expect(configuredOriginLists.length).toBeGreaterThan(0);
			expect(
				configuredOriginLists.flatMap((originList) =>
					originList.split(",").map((origin) => origin.trim()),
				),
			).not.toContain("*");
		});

		it.each([blog, "https://yunielacosta.com"])(
			"allows the newsletter preflight from %s",
			async (origin) => {
				const response = await app.request(
					"/api/newsletter",
					{
						method: "OPTIONS",
						headers: {
							Origin: origin,
							"Access-Control-Request-Method": "POST",
							"Access-Control-Request-Headers": "content-type",
						},
					},
					env,
				);

				expect(response.status).toBe(204);
				expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
					origin,
				);
				expect(mockFetch).not.toHaveBeenCalled();
			},
		);

		it("keeps a different origin blocked", async () => {
			const response = await app.request(
				"/api/newsletter",
				{ method: "OPTIONS", headers: { Origin: "https://example.net" } },
				env,
			);

			expect(response.status).toBe(403);
			expect(response.headers.has("Access-Control-Allow-Origin")).toBe(false);
			expect(mockFetch).not.toHaveBeenCalled();
		});

		it("does not treat a wildcard as an allowed origin", async () => {
			const response = await app.request(
				"/api/newsletter",
				{ method: "OPTIONS", headers: { Origin: "https://example.com" } },
				{ ...env, ALLOWED_ORIGINS: "*" },
			);

			expect(response.status).toBe(403);
			expect(response.headers.has("Access-Control-Allow-Origin")).toBe(false);
			expect(mockFetch).not.toHaveBeenCalled();
		});
	});

	describe("Successful Subscriptions", () => {
		it("should successfully subscribe an email", async () => {
			// Mock successful webhook response
			mockFetch.mockResolvedValueOnce(
				new Response(JSON.stringify({ success: true }), { status: 200 }),
			);

			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: "test@example.com",
					hcaptchaToken: "test-token",
				}),
			});

			const response = await app.fetch(request, mockEnv, undefined);

			expect(response.status).toBe(200);
			const jsonResponse = await response.json();
			expect(jsonResponse).toEqual({
				success: true,
				message: "Subscription successful",
			});

			// Verify webhook call
			expect(mockFetch).toHaveBeenCalledWith(
				mockEnv.NEWSLETTER_WEBHOOK_URL,
				expect.objectContaining({
					method: "POST",
					body: JSON.stringify({ email: "test@example.com" }),
				}),
			);
		});

		it("should handle honeypot gracefully", async () => {
			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: "bot@example.com",
					hcaptchaToken: "test-token",
					_gotcha: "bot-filled-this",
				}),
			});

			const response = await app.fetch(request, mockEnv, undefined);

			expect(response.status).toBe(200);
			const jsonResponse = await response.json();
			expect(jsonResponse).toEqual({
				success: true,
				message: "Subscription received",
			});

			// Ensure webhook was not called
			expect(mockFetch).not.toHaveBeenCalled();
		});
	});

	describe("Error Handling", () => {
		it("should return 400 if hCaptcha verification fails", async () => {
			// Mock hCaptcha to fail
			vi.spyOn(hcaptcha, "verifyHCaptcha").mockResolvedValue({
				success: false,
				message: "Invalid token",
			});

			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: "test@example.com",
					hcaptchaToken: "invalid-token",
				}),
			});

			const response = await app.fetch(request, mockEnv, undefined);

			expect(response.status).toBe(400);
			const jsonResponse = await response.json();
			expect(jsonResponse).toEqual({
				success: false,
				message: "Please complete the captcha verification",
			});
			expect(mockFetch).not.toHaveBeenCalled();
			expect(JSON.stringify(jsonResponse)).not.toContain("invalid-token");
		});

		it("should return 500 if webhook fails", async () => {
			// Mock failed webhook response
			mockFetch.mockResolvedValueOnce(
				new Response(
					JSON.stringify({ success: false, message: "Failed to subscribe" }),
					{ status: 500 },
				),
			);

			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: "test@example.com",
					hcaptchaToken: "test-token",
				}),
			});

			const response = await app.fetch(request, mockEnv, undefined);

			expect(response.status).toBe(500);
			const jsonResponse = await response.json();
			expect(jsonResponse).toEqual({
				success: false,
				message: "Failed to subscribe",
			});
		});

		it("should return 500 if env vars are missing", async () => {
			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: "test@example.com",
					hcaptchaToken: "test-token",
				}),
			});

			// Run with an empty env object
			const response = await app.fetch(
				request,
				{ APP_ENV: "development" },
				undefined,
			);

			expect(response.status).toBe(500);
			const jsonResponse = await response.json();
			expect(jsonResponse).toEqual({
				success: false,
				message: "Server configuration error",
			});
		});
	});

	describe("Validation", () => {
		it("should return 400 for an invalid email", async () => {
			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: "not-an-email",
					hcaptchaToken: "test-token",
				}),
			});

			const response = await app.fetch(request, mockEnv, undefined);

			// The zod-openapi middleware returns a 400 with validation errors
			expect(response.status).toBe(400);
		});

		it.each([
			["email", `${"a".repeat(246)}@example.com`],
			["hcaptchaToken", "t".repeat(4097)],
		])("rejects an oversized %s field", async (field, value) => {
			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: "test@example.com",
					hcaptchaToken: "test-token",
					[field]: value,
				}),
			});

			const response = await app.fetch(request, mockEnv, undefined);

			expect(response.status).toBe(400);
			expect(mockFetch).not.toHaveBeenCalled();
		});

		it("should not include honeypot field in webhook payload", async () => {
			// Mock successful webhook response
			mockFetch.mockResolvedValueOnce(
				new Response(JSON.stringify({ success: true }), { status: 200 }),
			);

			const request = new Request("http://localhost/api/newsletter", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: "test@example.com",
					hcaptchaToken: "test-token",
					_gotcha: "", // Empty but present
				}),
			});

			await app.fetch(request, mockEnv, undefined);

			expect(mockFetch).toHaveBeenCalled();
			const fetchCall = mockFetch.mock.calls[0];
			const requestBody = JSON.parse(fetchCall[1].body as string);

			expect(requestBody).not.toHaveProperty("_gotcha");
			expect(requestBody).toEqual({ email: "test@example.com" });
		});
	});
});
