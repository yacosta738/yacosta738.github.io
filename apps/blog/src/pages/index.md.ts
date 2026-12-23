import { getArticles } from "@blog/core/article";
import { DEFAULT_LOCALE } from "@blog/i18n";
import { getBlogPostUrl } from "@blog/lib/blog-post.utils";
import type { APIRoute } from "astro";

const canonicalSite = "https://blog.yunielacosta.com";

export const prerender = true;

export const GET: APIRoute = async () => {
	const posts = (
		await getArticles({ lang: DEFAULT_LOCALE, includeDrafts: false })
	)
		.filter((post) => !post.draft && post.id.startsWith(`${DEFAULT_LOCALE}/`))
		.slice(0, 12);
	const links = posts.map((post) => {
		const label = post.title
			.replace(/\s+/g, " ")
			.trim()
			.replace(/[\\[\]]/g, "\\$&");
		const path = getBlogPostUrl(post, DEFAULT_LOCALE);
		return `- [${label}](${new URL(path, canonicalSite).href})`;
	});
	const document = [
		"# Blog de Yuniel Acosta",
		"",
		"> Artículos en español sobre ingeniería de software, arquitectura, backend, rendimiento y herramientas de desarrollo.",
		"",
		"Este blog comparte experiencias y conocimientos prácticos sobre el desarrollo de software. Aquí encontrarás análisis técnicos, decisiones de arquitectura y guías para construir y mantener aplicaciones.",
		"",
		"## Recursos",
		"",
		`- [Inicio y artículos](${canonicalSite}/): Índice de publicaciones.`,
		`- [Sobre mí](${canonicalSite}/about/): Autor y propósito del blog.`,
		`- [Índice de contenido](${canonicalSite}/llms.txt): Recursos y publicaciones para lectores y herramientas automatizadas.`,
		"",
		...(links.length > 0 ? ["## Artículos recientes", "", ...links, ""] : []),
	].join("\n");

	return new Response(document, {
		headers: { "Content-Type": "text/markdown; charset=utf-8" },
	});
};
