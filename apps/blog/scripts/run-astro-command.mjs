import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	resolveBlogContentPlan,
	resolvePostSyncPlan,
} from "./blog-content-plan.mjs";

const currentFilePath = fileURLToPath(import.meta.url);
const scriptDir = dirname(currentFilePath);
const appDir = resolve(scriptDir, "..");
const repoRoot = resolve(appDir, "..", "..");
const snapshotPath = resolve(appDir, ".cache", "notion-loader.json");
const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

const loadEnvFileIfPresent = (path) => {
	if (!existsSync(path) || typeof process.loadEnvFile !== "function") {
		return;
	}

	process.loadEnvFile(path);
};

const run = (args, env = process.env) =>
	new Promise((resolvePromise, rejectPromise) => {
		const child = spawn(pnpmCommand, args, {
			cwd: appDir,
			stdio: "inherit",
			env,
		});

		child.on("exit", (code) => {
			if (code === 0) {
				resolvePromise();
				return;
			}

			rejectPromise(new Error(`Command failed: pnpm ${args.join(" ")}`));
		});

		child.on("error", rejectPromise);
	});

const isTruthyFlag = (value) =>
	value !== undefined &&
	["1", "true", "yes"].includes(value.trim().toLowerCase());

const readSnapshotEntries = () => {
	if (!existsSync(snapshotPath)) {
		return 0;
	}

	try {
		const parsed = JSON.parse(readFileSync(snapshotPath, "utf8"));
		return Array.isArray(parsed?.entries) ? parsed.entries.length : 0;
	} catch {
		return 0;
	}
};

export const prepareBlogContent = async () => {
	loadEnvFileIfPresent(resolve(repoRoot, ".env"));
	loadEnvFileIfPresent(resolve(appDir, ".env"));

	const requireNotion = isTruthyFlag(process.env.BLOG_REQUIRE_NOTION);

	const plan = resolveBlogContentPlan({
		explicitSource: process.env.BLOG_CONTENT_SOURCE,
		snapshotExists: existsSync(snapshotPath),
		snapshotEntries: readSnapshotEntries(),
		notionToken: process.env.NOTION_TOKEN ?? "",
		notionDatabaseId: process.env.NOTION_DATABASE_ID ?? "",
		requireNotion,
	});

	if (plan.failure) {
		throw new Error(plan.failure);
	}

	if (plan.warning) {
		console.error(plan.warning);
	}

	if (plan.requiresSync) {
		let syncFailed = false;
		let validateFailed = false;

		try {
			await run(["notion:sync-taxonomy"]);
		} catch (error) {
			console.error(
				`[blog:build] The Notion taxonomy sync failed: ${error.message}`,
			);
		}

		try {
			await run(["notion:sync"]);
		} catch {
			syncFailed = true;
		}

		try {
			await run(["notion:validate"]);
		} catch {
			validateFailed = true;
		}

		const outcome = resolvePostSyncPlan({
			syncFailed,
			validateFailed,
			snapshotEntries: readSnapshotEntries(),
			requireNotion,
		});

		if (outcome.failure) {
			throw new Error(outcome.failure);
		}

		if (outcome.warning) {
			console.error(outcome.warning);
		}

		plan.astroMode = outcome.astroMode;
	} else if (plan.astroMode === "snapshot") {
		let validateFailed = false;

		try {
			await run(["notion:validate"]);
		} catch {
			validateFailed = true;
		}

		const outcome = resolvePostSyncPlan({
			syncFailed: false,
			validateFailed,
			snapshotEntries: readSnapshotEntries(),
			requireNotion,
		});

		if (outcome.failure) {
			throw new Error(outcome.failure);
		}

		if (outcome.warning) {
			console.error(outcome.warning);
		}

		plan.astroMode = outcome.astroMode;
	}

	return plan;
};

const isDirectInvocation =
	process.argv[1] && resolve(process.argv[1]) === currentFilePath;

if (isDirectInvocation) {
	const rawAstroArgs = process.argv.slice(2);
	const skipValidation = rawAstroArgs.includes("--skip-validation");
	const astroArgs = rawAstroArgs.filter((arg) => arg !== "--skip-validation");
	const astroCommand = astroArgs[0];

	if (!astroCommand) {
		throw new Error("Expected an Astro command such as 'check' or 'build'.");
	}

	const plan = await prepareBlogContent();
	const astroEnv = {
		...process.env,
		BLOG_CONTENT_SOURCE: plan.astroMode,
		PLAYWRIGHT_TEST: process.env.PLAYWRIGHT_TEST ?? "false",
	};

	if (!skipValidation && astroCommand === "build") {
		await run(["exec", "astro", "check"], astroEnv);
	}

	await run(["exec", "astro", ...astroArgs], astroEnv);
}
