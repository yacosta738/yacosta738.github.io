import { resolveStartHere } from "@blog/lib/start-here";
import { describe, expect, it } from "vitest";
import type Article from "@/core/article/article.model";

const spring =
	"en/2026/05/03/rendimiento-en-spring-boot-perfiles-pooling-y-backpressure";
const profiling =
	"es/2026/08/24/las-metricas-te-dicen-que-algo-va-lento-el-profiler-te-dice-donde";
const backpressure =
	"en/2026/03/11/managing-backpressure-in-modern-backend-systems";
const agents =
	"es/2026/06/28/loop-engineering-el-salto-de-escribir-prompts-a-disenar-sistemas-de-trabajo-con-agentes";

const article = (id: string, draft = false): Article => ({
	id,
	title: id,
	description: "",
	date: new Date("2026-01-01"),
	body: "",
	draft,
	featured: false,
	tags: [],
	author: { name: "Test", email: "" } as Article["author"],
	category: { name: "Test", slug: "test" } as Article["category"],
});

describe("resolveStartHere", () => {
	it("uses editorial rather than source order and labels each article's language", () => {
		const entries = [agents, profiling, spring, backpressure].map((id) =>
			article(id),
		);
		expect(
			resolveStartHere(entries, "en").map(({ post, language }) => [
				post.id,
				language,
			]),
		).toEqual([
			[backpressure, "en"],
			[profiling, "es"],
			[agents, "es"],
		]);
		expect(
			resolveStartHere(entries, "es").map(({ post, language, routeLocale }) => [
				post.id,
				language,
				routeLocale,
			]),
		).toEqual([
			[spring, "es", "en"],
			[profiling, "es", "es"],
			[agents, "es", "es"],
		]);
	});

	it("omits a curated entry when it is missing or still a draft", () => {
		expect(
			resolveStartHere([article(profiling, true), article(agents)], "es").map(
				({ post }) => post.id,
			),
		).toEqual([agents]);
		expect(resolveStartHere([], "en")).toEqual([]);
	});
});
