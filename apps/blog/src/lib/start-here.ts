import type { Lang } from "@/i18n";
import type { BlogPost } from "@/lib/blog-post.utils";
import { isArticle } from "@/lib/blog-post.utils";

type Reading = {
	id: `${Lang}/${string}`;
	language: Lang;
	topic: Record<Lang, string>;
};

const profiling: Reading = {
	id: "es/2026/08/24/las-metricas-te-dicen-que-algo-va-lento-el-profiler-te-dice-donde",
	language: "es",
	topic: { en: "Production observability", es: "Observabilidad en producción" },
};

const agents: Reading = {
	id: "es/2026/06/28/loop-engineering-el-salto-de-escribir-prompts-a-disenar-sistemas-de-trabajo-con-agentes",
	language: "es",
	topic: { en: "Engineering with agents", es: "Ingeniería con agentes" },
};

const readingLists = {
	en: [
		{
			id: "en/2026/03/11/managing-backpressure-in-modern-backend-systems",
			language: "en",
			topic: { en: "Backend reliability", es: "Fiabilidad de backend" },
		},
		profiling,
		agents,
	],
	es: [
		{
			// This Spanish-language article was published on an unprefixed route.
			id: "en/2026/05/03/rendimiento-en-spring-boot-perfiles-pooling-y-backpressure",
			language: "es",
			topic: {
				en: "Spring Boot performance",
				es: "Rendimiento en Spring Boot",
			},
		},
		profiling,
		agents,
	],
} as const satisfies Record<"en" | "es", readonly Reading[]>;

/** Resolve only published entries in the selected order, preserving their canonical routes. */
export function resolveStartHere(articles: BlogPost[], locale: Lang) {
	const entries = new Map(
		articles
			.filter((post) => isArticle(post) && !post.draft)
			.map((post) => [post.id, post]),
	);

	const localizedReadings: readonly Reading[] =
		readingLists[locale === "es" ? "es" : "en"];

	return localizedReadings.flatMap((reading) => {
		const post = entries.get(reading.id);
		const [routeLocale] = reading.id.split("/", 1);
		return post && (routeLocale === "en" || routeLocale === "es")
			? [
					{
						post,
						routeLocale,
						language: reading.language,
						topic: reading.topic[locale],
					},
				]
			: [];
	});
}
