import { buildLocalePath } from "@/i18n/path";
import { getBlogBaseUrl, normalizeBaseUrl } from "@/utils/blog-url";
import type { MenuItem } from "./menu.type";

type NavigationMenuLink = {
	id: string;
	link: string;
};

/**
 * Filters menu items based on their condition property
 * @param items Array of menu items
 * @returns Filtered array of menu items where condition is not false
 */
export function filterMenuItems(items: MenuItem[]): MenuItem[] {
	return items.filter((item) => item.condition !== false);
}

export function resolveNavigationMenuHref(
	menu: NavigationMenuLink,
	translatePath: (path: string) => string,
	domain?: string,
): string {
	const localizedPath = translatePath(menu.link);

	if (menu.id === "blog") {
		const blogBaseUrl = getBlogBaseUrl(domain);
		return blogBaseUrl ? `${blogBaseUrl}${menu.link}` : menu.link;
	}

	const portfolioBaseUrl = normalizeBaseUrl(domain);
	return portfolioBaseUrl
		? `${portfolioBaseUrl}${localizedPath}`
		: localizedPath;
}

/** Routes the Spanish blog's navigation to the matching portfolio sections. */
export function resolveBlogNavigationMenuHref(
	menu: NavigationMenuLink,
	domain?: string,
): string {
	if (menu.id === "blog") return menu.link;

	const portfolioOrigin =
		normalizeBaseUrl(domain) || "https://yunielacosta.com";
	return `${portfolioOrigin}${buildLocalePath(menu.link, "es")}`;
}
