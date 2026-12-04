import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getArticles: vi.fn(),
	getAllArticlesIncludingExternal: vi.fn(),
	getExternalArticles: vi.fn(),
}));

vi.mock("../../../../../packages/shared/src/core/article", () => ({
	getArticles: mocks.getArticles,
	getAllArticlesIncludingExternal: mocks.getAllArticlesIncludingExternal,
}));

vi.mock("../../../../../packages/shared/src/core/external-article", () => ({
	getExternalArticles: mocks.getExternalArticles,
}));

import {
	getAllArticlesIncludingExternal,
	getArticles,
} from "../../../src/core/article";
import { getExternalArticles } from "../../../src/core/external-article";

describe("blog content services", () => {
	beforeEach(() => {
		mocks.getArticles.mockReset().mockResolvedValue([]);
		mocks.getAllArticlesIncludingExternal.mockReset().mockResolvedValue([]);
		mocks.getExternalArticles.mockReset().mockResolvedValue([]);
	});

	it("forces article queries to Spanish, including legacy English requests", async () => {
		await getArticles({ lang: "en", author: "en/author" });

		expect(mocks.getArticles).toHaveBeenCalledWith({
			lang: "es",
			author: "en/author",
		});
	});

	it("forces combined article queries to Spanish", async () => {
		await getAllArticlesIncludingExternal({ lang: "en" });

		expect(mocks.getAllArticlesIncludingExternal).toHaveBeenCalledWith({
			lang: "es",
		});
	});

	it("forces external article queries to Spanish", async () => {
		await getExternalArticles({ lang: "en" });

		expect(mocks.getExternalArticles).toHaveBeenCalledWith({ lang: "es" });
	});
});
