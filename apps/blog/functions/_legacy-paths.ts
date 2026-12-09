// Spanish pages moved out of /es; legacy /es/blog aliases used the same content.
const SPANISH_LEGACY_PAGE =
	/^\/es(?:\/blog)?(?:\/(\d{4}\/\d{2}\/\d{2}\/[^/]+|about|support|page\/\d+|(?:author|category|tag)(?:\/[^/]+(?:\/page\/\d+)?)?))?\/?$/;

// Public English aliases present before the migration with matching published
// Spanish Markdown editions. Keep this inventory explicit: an arbitrary English
// URL must not redirect merely because a Spanish asset has the same path.
const ENGLISH_ARTICLE_EQUIVALENTS = new Set([
	"/2019/04/08/introduction-to-gridsome/",
	"/2020/12/06/configure-proxy-global-on-linux/",
	"/2020/12/18/add-image-selector-flutter/",
	"/2020/12/27/countdown-to-new-year-astronomy/",
	"/2021/05/11/customizing-github-profile-page/",
	"/2021/05/23/building-fullstack-web-applications-with-angular-nestjs-and-nx/",
	"/2021/05/25/top-10-vs-code-extension-for-2021/",
	"/2021/05/30/vue-3-with-typescript-and-decorators/",
	"/2022/09/13/rebuilding-site-with-astro/",
	"/2022/09/28/javascript-free-hosts/",
	"/2022/10/10/java-features/",
	"/2022/10/13/2022-10-13-web-performance/",
	"/2022/10/22/caching-results-with-spring-boot/",
	"/2022/12/20/maximizing-productivity-and-alignment-with-okrs-a-guide-to-setting-and-achieving-objectives/",
	"/2023/01/12/hibernate-tutorial-dialects-in-hibernate/",
	"/2023/01/19/from-linux-to-macos-my-opinion/",
	"/2023/01/25/how-to-order-your-spring-boot-tests-with-junit-5/",
	"/2023/02/02/15-ways-to-improve-the-speed-of-your-java-application/",
	"/2023/02/02/singleton-pattern/",
	"/2023/02/10/5-must-have-tools-for-2023-from-smart-photo-editing-to-ai-powered-copywriting/",
	"/2023/02/15/boost-your-java-testing-with-these-7-incredible-libraries/",
	"/2023/02/17/system-design-roadmap-2023-a-comprehensive-guide-to-understanding-system-design/",
	"/2023/02/18/differences-between-treemap-hashmap-and-linkedhashmap-in-java/",
	"/2023/02/19/an-introduction-to-the-runtime-class-in-java/",
	"/2023/02/22/array-list-vs-linked-list-java-collections/",
	"/2023/02/22/java-developers-check-out-these-github-repositories/",
	"/2023/03/01/o-the-open-closed-principle-extending-behaviors-without-modifying-code/",
	"/2023/03/01/s-the-single-responsibility-principle/",
	"/2023/03/08/l-the-liskov-substitution-principle/",
	"/2023/03/17/i-the-interface-segregation-principle/",
	"/2023/03/18/d-the-dependency-inversion-principle/",
	"/2023/03/23/solid-principles-explained-building-more-maintainable-and-understandable-software/",
	"/2023/03/29/understanding-oauth-oidc-and-saml-authentication-vs-authorization/",
	"/2023/04/03/understanding-cors-in-web-development/",
]);

export function getLegacyDestination(pathname: string): string | undefined {
	if (pathname === "/es/rss.xml") return "/rss.xml";
	if (pathname.startsWith("/en/")) {
		const remainder = pathname.slice("/en".length);
		const canonical = remainder.endsWith("/") ? remainder : `${remainder}/`;
		return ENGLISH_ARTICLE_EQUIVALENTS.has(canonical) ? canonical : undefined;
	}
	const match = SPANISH_LEGACY_PAGE.exec(pathname);
	if (!match) return;
	return match[1] ? `/${match[1]}/` : "/";
}
