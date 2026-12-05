import { describe, expect, it } from "vitest";
import { onRequest } from "../../../functions/_middleware";

type RequestContext = Parameters<typeof onRequest>[0];

function createContext(pathname: string, response: Response): RequestContext {
	return {
		request: new Request(`https://blog.example.com${pathname}`),
		next: async () => response,
	} as unknown as RequestContext;
}

describe("blog middleware", () => {
	it.each(["/en/legacy/", "/es/legacy/"])(
		"returns 404 without a location for legacy route %s",
		async (pathname) => {
			const redirect = new Response(null, {
				status: 301,
				headers: { location: "/es/" },
			});

			const response = await onRequest(createContext(pathname, redirect));

			expect(response.status).toBe(404);
			expect(response.headers.get("location")).toBeNull();
			expect(response.headers.get("Content-Security-Policy")).toBeTruthy();
		},
	);

	it("passes canonical route responses through with the CSP header", async () => {
		const response = await onRequest(
			createContext("/about/", new Response("OK", { status: 200 })),
		);

		expect(response.status).toBe(200);
		expect(await response.text()).toBe("OK");
		expect(response.headers.get("Content-Security-Policy")).toBeTruthy();
	});
});
