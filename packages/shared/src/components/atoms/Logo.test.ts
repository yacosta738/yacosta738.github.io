import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import Logo from "./Logo.astro";

test("Logo renders with default props", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(Logo, {
		props: {
			currentLocale: "en",
		},
	});

	expect(result).toContain('href="/"');
	expect(result).toContain('alt="Yuniel Acosta logo"');
	expect(result).toContain('src="/logo.svg"');
	expect(result).toContain('src="/logo-dark.svg"');
	expect(result).toContain('width="57"');
	expect(result).toContain('height="40"');
	expect(result).toContain("dark:hidden");
	expect(result).toContain(
		'class="hidden w-auto h-10 transition-transform hover:scale-110 dark:block"',
	);
	expect(result).not.toContain("dark:bg-");
	expect(result).not.toContain('fetchpriority="high"');
	expect(result).not.toContain("<picture");
}, 10000);

test("Logo renders with a different locale", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(Logo, {
		props: {
			currentLocale: "es",
		},
	});

	expect(result).toContain('href="/es/"');
	expect(result).toContain('alt="Yuniel Acosta logo"');
});
