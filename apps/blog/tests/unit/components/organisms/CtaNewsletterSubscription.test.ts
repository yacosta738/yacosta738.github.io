import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import CtaNewsletterSubscription from "@/components/organisms/CtaNewsletterSubscription.astro";

test("newsletter email field has a semantic label and autocomplete token", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(CtaNewsletterSubscription, {
		props: {},
	});

	expect(result).toContain('for="newsletter-email"');
	expect(result).toContain('autocomplete="email"');
	expect(result).toMatch(/Email address|Correo electrónico/);
});

test("newsletter captcha wrapper owns aria-hidden and placeholder omits it", async () => {
	const container = await AstroContainer.create();
	const result = await container.renderToString(CtaNewsletterSubscription, {
		props: {},
	});

	const wrapperMatch = result.match(
		/<div\b[^>]*\bid="newsletter-captcha-wrapper"[^>]*>/,
	);
	const placeholderMatch = result.match(
		/<div\b[^>]*\bid="newsletter-captcha-placeholder"[^>]*>/,
	);

	expect(wrapperMatch?.[0]).toContain('aria-hidden="true"');
	expect(placeholderMatch?.[0]).toBeDefined();
	expect(placeholderMatch?.[0]).not.toContain("aria-hidden");
});
