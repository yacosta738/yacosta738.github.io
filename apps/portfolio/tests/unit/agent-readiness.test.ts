import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { GET as getRobotsTxt } from "../../src/pages/robots.txt";

const readPortfolioFile = (path: string) =>
	readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const readSharedFile = (path: string) =>
	readFileSync(
		new URL(`../../../../packages/shared/${path}`, import.meta.url),
		"utf8",
	);

const readMdxContent = (path: string) => {
	const content = readPortfolioFile(path)
		.replace(/^---[\s\S]*?---\s*/u, "")
		.replace(/^import .*;?\s*$/gmu, "");

	return JSDOM.fragment(content).textContent?.trim() ?? "";
};

describe("agent readiness resources", () => {
	it("publishes a structured llms.txt with useful page links", () => {
		const llms = readPortfolioFile("public/llms.txt");

		expect(llms).toMatch(/^# Yuniel Acosta\n\n> .+\n/u);
		expect(llms).toContain("## Notes");
		expect(llms).toContain("## Pages");
		expect(llms).toContain(
			"[Agent instructions](https://yunielacosta.com/agent-instructions.md)",
		);
		expect(llms).toContain("[Projects](https://yunielacosta.com/projects/)");
	});

	it("publishes specific agent guidance for portfolio and contact use cases", () => {
		const instructions = readPortfolioFile("public/agent-instructions.md");

		expect(instructions).toMatch(/when to use/iu);
		expect(instructions).toMatch(/projects/iu);
		expect(instructions).toMatch(/contact@yunielacosta\.com/iu);
		expect(instructions).toMatch(/hCaptcha/iu);
	});

	it("advertises discovery resources with RFC 8288 homepage link relations", () => {
		const middleware = readPortfolioFile("functions/_middleware.ts");

		expect(middleware).toContain('rel="alternate"; type="text/markdown"');
		expect(middleware).toContain('rel="service-doc"');
		expect(middleware).toContain('rel="api-catalog"');
		expect(middleware).toContain('rel="ai-catalog"');
		expect(middleware).toContain('rel="describedby"; type="application/json"');
	});

	it("exposes contact and newsletter forms without enabling automatic submission", () => {
		const contact = readSharedFile("src/components/sections/Contact.astro");
		const newsletter = readSharedFile(
			"src/components/organisms/CtaNewsletterSubscription.astro",
		);

		expect(contact).toContain('toolname: "send_contact_message"');
		expect(contact.match(/toolparamdescription:/gu)).toHaveLength(4);
		expect(contact).toMatch(
			/tooldescription: t\([\s\S]*?approves the final message/u,
		);
		expect(contact).not.toContain("toolautosubmit");
		expect(newsletter).toContain('toolname: "subscribe_to_newsletter"');
		expect(newsletter).toContain("toolparamdescription:");
		expect(newsletter).toMatch(
			/tooldescription: t\([\s\S]*?confirms the subscription/u,
		);
		expect(newsletter).not.toContain("toolautosubmit");
	});

	it("publishes a linkset API catalog with a live OpenAPI document and health URL", () => {
		const catalog = JSON.parse(
			readPortfolioFile("public/.well-known/api-catalog"),
		) as { linkset: Array<Record<string, unknown>> };
		const apiLinks = catalog.linkset.find(
			(linkset) => linkset.anchor === "https://api.yunielacosta.com/",
		);

		expect(apiLinks).toBeDefined();
		expect(apiLinks).toMatchObject({
			"service-desc": [{ href: "https://api.yunielacosta.com/openapi.json" }],
			"service-doc": [{ href: "https://yunielacosta.com/api/" }],
			status: [{ href: "https://api.yunielacosta.com/health" }],
		});
	});

	it("publishes an AI catalog with valid resource references and representative queries", () => {
		const catalog = JSON.parse(
			readPortfolioFile("public/.well-known/ai-catalog.json"),
		) as {
			specVersion: string;
			entries: Array<{
				identifier: string;
				displayName: string;
				type: string;
				url?: string;
				data?: string;
				representativeQueries?: string[];
			}>;
		};

		expect(catalog.specVersion).toBe("1.0");
		expect(catalog.entries.length).toBeGreaterThan(0);

		for (const entry of catalog.entries) {
			expect(entry.identifier).toMatch(/^urn:air:yunielacosta\.com:/u);
			expect(entry.displayName).toBeTruthy();
			expect(entry.type).toBeTruthy();
			expect(Number(Boolean(entry.url)) + Number(Boolean(entry.data))).toBe(1);
			expect(Array.isArray(entry.representativeQueries)).toBe(true);
			expect(entry.representativeQueries?.length).toBeGreaterThanOrEqual(2);
			expect(entry.representativeQueries?.length).toBeLessThanOrEqual(5);
			if (entry.url) {
				expect(new URL(entry.url).protocol).toBe("https:");
			}
		}
	});

	it("publishes a discoverable skills index with the artifact SHA-256 digest", () => {
		const index = JSON.parse(
			readPortfolioFile("public/.well-known/agent-skills/index.json"),
		) as {
			$schema: string;
			skills: Array<{
				name: string;
				type: string;
				description: string;
				url: string;
				digest: string;
			}>;
		};
		const skill = index.skills[0];
		const skillMarkdown = readPortfolioFile(
			"public/.well-known/agent-skills/portfolio/SKILL.md",
		);
		const digest = createHash("sha256").update(skillMarkdown).digest("hex");

		expect(index.$schema).toBe(
			"https://schemas.agentskills.io/discovery/0.2.0/schema.json",
		);
		expect(skill).toMatchObject({
			name: "yuniel-acosta-portfolio",
			type: "skill-md",
			description: expect.any(String),
			url: "/.well-known/agent-skills/portfolio/SKILL.md",
			digest: `sha256:${digest}`,
		});
	});

	it.each([
		"src/pages/about.mdx",
		"src/pages/es/about.mdx",
		"src/pages/contact.mdx",
		"src/pages/es/contacto.mdx",
		"src/pages/privacy.mdx",
		"src/pages/es/privacidad.mdx",
	])(
		"provides at least 500 characters of useful trust-page copy in %s",
		(path) => {
			expect(readMdxContent(path).length).toBeGreaterThanOrEqual(500);
		},
	);

	it("declares the site's content-use preferences in robots.txt", async () => {
		const response = await getRobotsTxt({
			site: new URL("https://yunielacosta.com"),
		} as Parameters<typeof getRobotsTxt>[0]);

		expect(response.status).toBe(200);
		expect(await response.text()).toContain(
			"Content-Signal: ai-train=no, search=yes, ai-input=no",
		);
	});

	it("routes robots.txt through Pages Functions for cache policy headers", () => {
		const routes = JSON.parse(readPortfolioFile("public/_routes.json")) as {
			exclude: string[];
		};

		expect(routes.exclude).not.toContain("/robots.txt");
	});
});
