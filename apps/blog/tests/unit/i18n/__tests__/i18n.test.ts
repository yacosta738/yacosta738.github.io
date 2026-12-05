import type { Multilingual } from "@blog/i18n";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

// Define mock function before vi.mock
const mockShowDefaultLang = vi.fn().mockReturnValue(false);

// Mock modules before importing the i18n module under test
vi.mock("@/core/tag", () => ({
	extractTagSlugFromPath: vi.fn(),
	getTagLocalePaths: vi.fn(),
	isTagPage: vi.fn(),
}));

vi.mock("@blog/i18n/ui", () => ({
	ui: {
		en: {
			hello: "Hello",
			welcome: "Welcome {name}",
			missing: "This exists in English",
			repeat: "Hello {name}, {name}!",
			complex: "Hello {name}, you are {age} years old.",
		},
		es: {
			hello: "Hola",
			welcome: "Bienvenido {name}",
		},
	},
}));

vi.mock("@blog/i18n/types", () => ({
	DEFAULT_LOCALE: "es",
	LOCALES: { en: "English", es: "Spanish" },
	get SHOW_DEFAULT_LANG_IN_URL() {
		return mockShowDefaultLang();
	},
}));

vi.mock("astro:i18n", () => ({
	getRelativeLocaleUrl: vi.fn((lang, path) =>
		lang === "en" ? path : `/${lang}${path}`,
	),
}));

// Import the i18n module dynamically after mocks so the mocks are applied
let getLocalePaths: typeof import("@blog/i18n")["getLocalePaths"];
let localeParams: typeof import("@blog/i18n")["localeParams"];
let useTranslatedPath: typeof import("@blog/i18n")["useTranslatedPath"];
let useTranslations: typeof import("@blog/i18n")["useTranslations"];

beforeAll(async () => {
	const mod = await import("@blog/i18n");
	getLocalePaths = mod.getLocalePaths;
	localeParams = mod.localeParams;
	useTranslatedPath = mod.useTranslatedPath;
	useTranslations = mod.useTranslations;
});

describe("useTranslations", () => {
	test("returns translation for string key in specified language", () => {
		const t = useTranslations("es");
		expect(t("hello")).toBe("Hola");
	});

	test("does not fall back to English for a missing Spanish key", () => {
		const t = useTranslations("es");
		expect(t("missing")).toBe("missing");
	});

	test("returns the key itself when translation doesn't exist in any language", () => {
		const t = useTranslations("en");
		expect(t("nonexistent")).toBe("nonexistent");
	});

	test("returns correct translation for multilingual object", () => {
		const t = useTranslations("es");
		const multilingual: Multilingual = {
			en: "Hello world",
			es: "Hola mundo",
		};
		expect(t(multilingual)).toBe("Hola mundo");
	});

	test("does not use English when a Spanish translation is missing", () => {
		const t = useTranslations("es");
		const multilingual: Multilingual = {
			en: "English only",
			// No Spanish translation
		};
		expect(t(multilingual)).toBe("");
	});

	test("returns empty string when multilingual object has no matching language", () => {
		const t = useTranslations("es");
		const multilingual: Multilingual = {
			de: "Deutsch",
			// No Spanish or English translation
		};
		expect(t(multilingual)).toBe("");
	});

	test("replaces variables in translation string", () => {
		const t = useTranslations("en");
		expect(t("welcome", { name: "John" })).toBe("Welcome John");
	});

	test("replaces multiple occurrences of the same variable", () => {
		const t = useTranslations("en");
		// No need to spy on repeat since it's already defined in the mock
		expect(t("repeat", { name: "John" })).toBe("Hello John, John!");
	});

	test("handles multiple different variables", () => {
		const t = useTranslations("en");
		// No need to spy on complex since it's already defined in the mock
		expect(t("complex", { name: "John", age: 30 })).toBe(
			"Hello John, you are 30 years old.",
		);
	});
});

describe("useTranslatedPath", () => {
	beforeEach(() => {
		// Reset the mock before each test
		mockShowDefaultLang.mockReset();
		mockShowDefaultLang.mockReturnValue(false); // Default value
	});

	test("keeps paths unprefixed when a target language is provided", () => {
		mockShowDefaultLang.mockReturnValue(false);
		const translatePath = useTranslatedPath("en");
		expect(translatePath("/about", "es")).toBe("/about");
	});

	test("when SHOW_DEFAULT_LANG_IN_URL is false, default language has no prefix", () => {
		mockShowDefaultLang.mockReturnValue(false);
		const translatePath = useTranslatedPath("en");
		expect(translatePath("/about", "en")).toBe("/about");
	});

	test("strips default language prefix when SHOW_DEFAULT_LANG_IN_URL is false", () => {
		mockShowDefaultLang.mockReturnValue(false);
		const translatePath = useTranslatedPath("en");
		expect(translatePath("/en/about", "en")).toBe("/about");
	});

	test("does not add a prefix when SHOW_DEFAULT_LANG_IN_URL is true", () => {
		mockShowDefaultLang.mockReturnValue(true);
		const translatePath = useTranslatedPath("en");
		expect(translatePath("/about", "en")).toBe("/about");
	});

	test("normalizes paths without a leading slash", () => {
		mockShowDefaultLang.mockReturnValue(false);
		const translatePath = useTranslatedPath("en");
		expect(translatePath("about", "es")).toBe("/about");
	});

	test("prevents duplicate language prefixes", () => {
		mockShowDefaultLang.mockReturnValue(true);
		const translatePath = useTranslatedPath("en");
		expect(translatePath("/en/about", "en")).toBe("/about");
		expect(translatePath("/es/privacy-policy", "es")).toBe("/privacy-policy");
	});

	test("uses the current language when no target language is specified", () => {
		mockShowDefaultLang.mockReturnValue(false);
		const translatePath = useTranslatedPath("es");
		expect(translatePath("/about")).toBe("/about");
	});
});

describe("getLocalePaths", () => {
	test("returns locale paths for all configured languages", () => {
		const url = new URL("https://example.com/en/about");
		const paths = getLocalePaths(url);

		// Should have an entry for each language in LOCALES
		expect(paths.length).toBe(
			Object.keys(vi.mocked({ en: "English", es: "Spanish" })).length,
		);

		// Check structure of returned objects
		for (const path of paths) {
			expect(path).toHaveProperty("lang");
			expect(path).toHaveProperty("path");
			expect(typeof path.lang).toBe("string");
			expect(typeof path.path).toBe("string");
		}
	});

	test("correctly extracts and transforms pathname", () => {
		const url = new URL("https://example.com/en/about");
		const paths = getLocalePaths(url);

		// Find the Spanish path
		const esPath = paths.find((p) => p.lang === "es");
		expect(esPath).toBeDefined();
		expect(esPath?.path).toBe("/es/about");

		// Find the English path
		const enPath = paths.find((p) => p.lang === "en");
		expect(enPath).toBeDefined();
		expect(enPath?.path).toBe("/about");
	});

	test("handles URLs without language prefix", () => {
		const url = new URL("https://example.com/about");
		const paths = getLocalePaths(url);

		// Should still create paths for all languages
		expect(paths.length).toBeGreaterThan(0);

		// Check a specific language path
		const esPath = paths.find((p) => p.lang === "es");
		expect(esPath).toBeDefined();
		expect(esPath?.path).toBe("/es/about");
	});

	test("normalizes duplicate trailing slashes before building locale paths", () => {
		const url = new URL(
			"https://example.com/es/2026/03/23/arquitectura-hexagonal-cqrs-en-kotlin//",
		);
		const paths = getLocalePaths(url);

		const enPath = paths.find((p) => p.lang === "en");
		const esPath = paths.find((p) => p.lang === "es");

		expect(enPath?.path).toBe(
			"/2026/03/23/arquitectura-hexagonal-cqrs-en-kotlin/",
		);
		expect(esPath?.path).toBe(
			"/es/2026/03/23/arquitectura-hexagonal-cqrs-en-kotlin/",
		);
	});
});

describe("localeParams", () => {
	test("does not produce language params for the Spanish-only blog", () => {
		const langs = localeParams.map((param) => param.params.lang);
		expect(langs).toEqual([]);
	});
});
