import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { affectedComponents, selectComponents } from "../deploy/affected.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) => readFileSync(path.join(root, file), "utf8");

describe("production deployment selection", () => {
	it("selects only the changed app", () => {
		expect(affectedComponents(["apps/blog/src/pages/a.astro"])).toEqual([
			"blog",
		]);
		expect(affectedComponents(["apps/api/src/index.ts"])).toEqual(["api"]);
		expect(
			affectedComponents(["apps/portfolio/src/pages/index.astro"]),
		).toEqual(["portfolio"]);
	});
	it("selects each affected app only once", () => {
		expect(
			affectedComponents(["apps/blog/a", "apps/api/b", "apps/blog/c"]),
		).toEqual(["blog", "api"]);
	});
	it("selects all for shared packages, lockfiles, root configuration or deployment tooling", () => {
		for (const file of [
			"packages/shared/src/a.ts",
			"pnpm-lock.yaml",
			"pnpm-workspace.yaml",
			"package.json",
			".github/actions/setup/action.yml",
			".github/workflows/deploy-production.yml",
			"scripts/deploy/affected.mjs",
		]) {
			expect(affectedComponents([file])).toEqual(["portfolio", "blog", "api"]);
		}
	});
	it("does not deploy for unrelated docs", () => {
		expect(
			affectedComponents([
				"docs/guide.md",
				"README.md",
				"packages/testing-e2e/tests/example.ts",
			]),
		).toEqual([]);
		expect(
			affectedComponents(["packages/notion-astro-loader/src/index.ts"]),
		).toEqual(["blog"]);
	});
	it("uses all components when no trustworthy prior deployment baseline exists", () => {
		expect(
			selectComponents({ mode: "push", paths: [], baselineAvailable: false }),
		).toEqual(["portfolio", "blog", "api"]);
	});
	it("keeps explicitly selected manual targets separate from automatic selection", () => {
		expect(selectComponents({ mode: "manual", target: "blog" })).toEqual([
			"blog",
		]);
		expect(() =>
			selectComponents({ mode: "manual", target: "unknown" }),
		).toThrow();
	});
	it("recovers every affected app across cancelled intermediate runs", () => {
		const fixture = mkdtempSync(path.join(tmpdir(), "deploy-plan-"));
		const gitEnv = {
			...process.env,
			GIT_CONFIG_NOSYSTEM: "1",
			GIT_CONFIG_GLOBAL: "/dev/null",
		};
		const git = (...args) =>
			execFileSync("git", args, {
				cwd: fixture,
				env: gitEnv,
				encoding: "utf8",
				stdio: ["ignore", "pipe", "pipe"],
			}).trim();
		function commit(file, content) {
			const destination = path.join(fixture, file);
			mkdirSync(path.dirname(destination), { recursive: true });
			writeFileSync(destination, content);
			git("add", "--", file);
			git("commit", "-qm", file);
			return git("rev-parse", "HEAD");
		}
		function select(base, head) {
			const result = execFileSync(
				process.execPath,
				[
					path.join(root, "scripts/deploy/affected.mjs"),
					"push",
					"",
					base,
					head,
				],
				{ cwd: fixture, env: gitEnv, encoding: "utf8" },
			);
			return result.split("\n").find((line) => line.startsWith("targets="));
		}
		try {
			git("init", "-q");
			git("config", "user.name", "Synthetic test fixture");
			git("config", "user.email", "fixture@example.invalid");
			const baseline = commit("README.md", "initial");
			const intermediate = commit("apps/portfolio/index", "portfolio");
			const latest = commit("apps/blog/index", "blog");
			expect(select(baseline, latest)).toBe("targets=portfolio,blog");
			expect(select(intermediate, latest)).toBe("targets=blog");
			expect(select("", latest)).toBe("targets=portfolio,blog,api");
			const partial = commit("apps/api/index", "api");
			git("revert", "--no-edit", partial);
			const reverted = git("rev-parse", "HEAD");
			expect(select(latest, reverted)).toBe("targets=api");
			git("rm", "apps/portfolio/index");
			git("commit", "-qm", "deleted portfolio file");
			expect(select(reverted, git("rev-parse", "HEAD"))).toBe(
				"targets=portfolio",
			);
		} finally {
			rmSync(fixture, { recursive: true, force: true });
		}
	});
	it.each(["portfolio", "blog"])(
		"rechecks main immediately before the %s publication",
		(component) => {
			const steps = read(".github/workflows/deploy-production.yml").split(
				"\n      - name: ",
			);
			const index = steps.findIndex((step) =>
				step.includes(`id: deploy_${component}`),
			);
			expect(index).toBeGreaterThan(0);
			expect(steps[index - 1]).toContain(
				`if: needs.plan.outputs.${component} == 'true'`,
			);
			expect(steps[index - 1]).toContain("git/ref/heads/main");
			expect(steps[index - 1]).toContain('"$GITHUB_SHA" != "$latest"');
			expect(steps[index - 1]).toContain("exit 1");
		},
	);
	it("audits the public canonical portfolio after publication without changing preview audits", () => {
		const production = read(".github/workflows/deploy-production.yml");
		const postDeploy = production
			.split("\n  post-deploy:\n")[1]
			.split("\n  health-check:")[0];
		expect(postDeploy).toContain("needs: [deploy]");
		expect(postDeploy).toContain("needs.deploy.outputs.portfolio_url != ''");
		expect(postDeploy).toContain("profile: [mobile, desktop]");
		expect(postDeploy).toMatch(
			/^ {6}LHCI_BASE_URL: https:\/\/yunielacosta\.com$/m,
		);

		const preview = read(".github/workflows/deploy-portfolio.yml");
		expect(preview).toMatch(
			/^ {6}LHCI_BASE_URL: \$\{\{ needs\.deploy-cloudflare\.outputs\.url \}\}$/m,
		);
	});
	it("has exactly one production environment job, with no secrets in planning or verification", () => {
		const workflow = read(".github/workflows/deploy-production.yml");
		expect([...workflow.matchAll(/^ {4}environment:/gm)]).toHaveLength(1);
		expect(workflow).toMatch(/environment:\s*\n\s*name: production/);
		expect(workflow).toContain("github.ref == 'refs/heads/main'");
		expect(workflow).toContain("cancel-in-progress: false");
		expect(workflow).not.toContain("pull-requests: write");
		expect(workflow).not.toContain("pull_request_target");
	});
});
