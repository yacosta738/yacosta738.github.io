import {
	DEFAULT_LOCALE,
	localeParams,
	ROUTE_LOCALES,
	useTranslatedPath,
} from "@blog/i18n";
import { describe, expect, it } from "vitest";

describe("canonical blog routes", () => {
	it("uses Spanish as the only published locale without a prefix", () => {
		expect(DEFAULT_LOCALE).toBe("es");
		expect(ROUTE_LOCALES).toEqual([]);
		expect(localeParams).toEqual([]);
	});

	it("strips legacy locale prefixes from links", () => {
		const translatePath = useTranslatedPath("es");

		expect(translatePath("/es/about/")).toBe("/about/");
		expect(translatePath("/en/about/")).toBe("/about/");
		expect(translatePath("/about/", "en")).toBe("/about/");
	});
});
