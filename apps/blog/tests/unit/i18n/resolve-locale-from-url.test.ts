import { resolveLocaleFromUrl } from "@blog/i18n/utils/resolveLocaleFromUrl";
import { describe, expect, it } from "vitest";

const url = (pathname: string) => new URL(`https://example.com${pathname}`);

describe("resolveLocaleFromUrl", () => {
	it("returns paramsLang when it is the supported locale", () => {
		const result = resolveLocaleFromUrl(url("/anything"), "es");
		expect(result).toBe("es");
	});

	it("ignores an English paramsLang because the blog has one locale", () => {
		const result = resolveLocaleFromUrl(url("/anything"), "en");
		expect(result).toBe("es");
	});

	it("falls through to the URL segment when paramsLang is absent", () => {
		const result = resolveLocaleFromUrl(url("/es/some-post"));
		expect(result).toBe("es");
	});

	it("falls through to the URL segment when paramsLang is invalid", () => {
		const result = resolveLocaleFromUrl(url("/es/some-post"), "zz");
		expect(result).toBe("es");
	});

	it("falls back to DEFAULT_LOCALE when neither paramsLang nor URL segment is valid", () => {
		const result = resolveLocaleFromUrl(url("/unknown/path"));
		expect(result).toBe("es");
	});

	it("falls back to DEFAULT_LOCALE on root path", () => {
		const result = resolveLocaleFromUrl(url("/"));
		expect(result).toBe("es");
	});

	it("returns 'es' locale from URL segment", () => {
		const result = resolveLocaleFromUrl(url("/es/"));
		expect(result).toBe("es");
	});
});
