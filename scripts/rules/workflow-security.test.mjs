import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const rootDirectory = fileURLToPath(new URL("../../", import.meta.url));
const readRepositoryFile = (relativePath) =>
	readFileSync(path.join(rootDirectory, relativePath), "utf8");

const workflowDispatchMainGuard =
	"github.event_name != 'workflow_dispatch' || github.ref == 'refs/heads/main'";

const getJob = (workflow, jobName) => {
	const start = workflow.indexOf(`  ${jobName}:\n`);
	if (start === -1) return "";
	const nextJob = workflow.slice(start + 1).search(/\n {2}\S/);
	const next = nextJob === -1 ? -1 : start + 1 + nextJob;
	return workflow.slice(start, next === -1 ? undefined : next);
};

describe("workflow security rules", () => {
	it.each([
		["deploy-blog.yml", "build"],
		["deploy-blog.yml", "deploy"],
		["deploy-portfolio.yml", "build"],
		["deploy-portfolio.yml", "deploy-cloudflare"],
	])(
		"restricts workflow_dispatch access in %s job %s to main",
		(fileName, jobName) => {
			const workflow = readRepositoryFile(`.github/workflows/${fileName}`);
			expect(getJob(workflow, jobName)).toContain(workflowDispatchMainGuard);
		},
	);

	it("does not expose API production deployment from a non-main ref", () => {
		const workflow = readRepositoryFile(".github/workflows/deploy-api.yml");
		const deployJob = getJob(workflow, "deploy");

		expect(deployJob).toContain(workflowDispatchMainGuard);
		expect(deployJob).toContain("name: production");
		expect(workflow).not.toContain("staging");
		expect(workflow).not.toContain("inputs.environment");
	});

	it.each(["deploy-blog.yml", "deploy-portfolio.yml"])(
		"routes preview deployments in %s away from the production Pages branch",
		(fileName) => {
			const workflow = readRepositoryFile(`.github/workflows/${fileName}`);
			const previewBranchExpression =
				"$" + "{{ inputs.environment == 'preview' && 'preview' || 'main' }}";
			expect(workflow).toContain(`--branch=${previewBranchExpression}`);
		},
	);

	it("does not grant pull-request write access to deployment jobs", () => {
		for (const [fileName, jobName] of [
			["deploy-api.yml", "deploy"],
			["deploy-blog.yml", "deploy"],
			["deploy-portfolio.yml", "deploy-cloudflare"],
		]) {
			const workflow = readRepositoryFile(`.github/workflows/${fileName}`);
			expect(getJob(workflow, jobName)).not.toContain("pull-requests: write");
		}
	});

	it("limits CI secrets to trusted main-push steps and keeps PR permissions read-only", () => {
		const ci = readRepositoryFile(".github/workflows/ci.yml");

		expect(ci).not.toContain("pull-requests: write");
		expect(ci).not.toContain("checks: write");
		expect(ci).not.toContain("SonarCloud Scan (PR)");

		const e2eStart = ci.indexOf("      - name: Run E2E tests");
		const e2eEnd = ci.indexOf(
			"      - name: Skip blog E2E without trusted content source",
			e2eStart,
		);
		const e2eStep = ci.slice(e2eStart, e2eEnd);
		const ciWithoutE2E = ci.replace(e2eStep, "");
		expect(e2eStep).toContain(
			"if: matrix.app != 'blog' || (github.event_name == 'push' && github.ref == 'refs/heads/main')",
		);
		expect(ciWithoutE2E).not.toContain("secrets.NOTION_TOKEN");
		expect(ciWithoutE2E).not.toContain("secrets.NOTION_DATABASE_ID");
		expect(ciWithoutE2E).not.toContain("secrets.NOTION_PLATFORM_ID");
		expect(e2eStep).toContain(
			"matrix.app == 'blog' && github.event_name == 'push' && github.ref == 'refs/heads/main' && secrets.NOTION_TOKEN",
		);
		expect(
			[...ci.matchAll(/secrets\.([A-Z_]+)/g)]
				.map(([, secret]) => secret)
				.sort(),
		).toEqual([
			"GITHUB_TOKEN",
			"NOTION_DATABASE_ID",
			"NOTION_PLATFORM_ID",
			"NOTION_TOKEN",
			"SONAR_TOKEN",
			"SONAR_TOKEN",
		]);

		const validationStart = ci.indexOf("      - name: Validate Sonar token");
		const validationEnd = ci.indexOf(
			"      - name: SonarCloud Scan (Push/Main)",
			validationStart,
		);
		const sonarValidation = ci.slice(validationStart, validationEnd);
		expect(sonarValidation).toContain(
			"if: github.event_name == 'push' && github.ref == 'refs/heads/main'",
		);

		const mainScanStart = ci.indexOf(
			"      - name: SonarCloud Scan (Push/Main)",
		);
		const mainScanEnd = ci.indexOf("\n      - name:", mainScanStart + 1);
		const mainScan = ci.slice(mainScanStart, mainScanEnd);
		expect(mainScan).toContain("github.event_name == 'push'");
		expect(mainScan).toContain("github.ref == 'refs/heads/main'");
	});

	it("pins every third-party workflow action to a full commit SHA", () => {
		const files = [
			".github/workflows/ci.yml",
			".github/workflows/deploy-api.yml",
			".github/workflows/deploy-blog.yml",
			".github/workflows/deploy-portfolio.yml",
			".github/actions/build-api/action.yml",
			".github/actions/build-portfolio/action.yml",
			".github/actions/lint/action.yml",
			".github/actions/setup/action.yml",
			".github/actions/test-playwright/action.yml",
			".github/actions/test-unit/action.yml",
		];
		const unpinnedActions = files.flatMap((file) =>
			[...readRepositoryFile(file).matchAll(/^\s+uses:\s+([^\s]+)$/gm)]
				.map(([, action]) => ({ file, action }))
				.filter(
					({ action }) =>
						!action.startsWith("./") && !/^[^@]+@[a-f0-9]{40}$/i.test(action),
				),
		);

		expect(unpinnedActions).toEqual([]);
	});
});
