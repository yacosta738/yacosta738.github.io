import { createHash } from "node:crypto";
import {
	mkdirSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import rehypeParse from "rehype-parse";
import { unified } from "unified";
import { SKIP, visit } from "unist-util-visit";

const EXCLUDED_CONTAINER_CLASSES = new Set(["blog-prose", "prose"]);

const htmlParser = unified().use(rehypeParse);

const walkHtmlFiles = (dir) => {
	const entries = readdirSync(dir);
	const htmlFiles = [];

	for (const entry of entries) {
		const absolutePath = join(dir, entry);
		const stats = statSync(absolutePath);
		if (stats.isDirectory()) {
			htmlFiles.push(...walkHtmlFiles(absolutePath));
			continue;
		}
		if (entry.endsWith(".html")) {
			htmlFiles.push(absolutePath);
		}
	}

	return htmlFiles;
};

export const hashInlineScript = (scriptContent) => {
	const hash = createHash("sha256")
		.update(scriptContent, "utf8")
		.digest("base64");
	return `'sha256-${hash}'`;
};

const getClassList = (properties) => {
	const value = properties?.className;
	if (Array.isArray(value)) {
		return value.filter((item) => typeof item === "string");
	}
	if (typeof value === "string") {
		return value.split(/\s+/).filter(Boolean);
	}
	return [];
};

const isExcludedArticleContainer = (node) => {
	const props = node.properties;
	if (!props) {
		return false;
	}

	if ("dataArticleBody" in props && props.dataArticleBody !== false) {
		return true;
	}

	const classes = getClassList(props);
	return classes.some((cls) => EXCLUDED_CONTAINER_CLASSES.has(cls));
};

const extractTextContent = (node) => {
	if (!Array.isArray(node.children)) {
		return "";
	}
	return node.children
		.filter((child) => child.type === "text" && typeof child.value === "string")
		.map((child) => child.value)
		.join("");
};

export const extractInlineScriptHashes = (html) => {
	const hashes = new Set();
	const tree = htmlParser.parse(html);

	visit(tree, "element", (node) => {
		if (isExcludedArticleContainer(node)) {
			return SKIP;
		}

		if (node.tagName !== "script") {
			return;
		}

		if (node.properties && "src" in node.properties) {
			return;
		}

		const content = extractTextContent(node);
		if (content.trim().length > 0) {
			hashes.add(hashInlineScript(content));
		}
	});

	return hashes;
};

export const collectCspScriptHashes = (distDir) => {
	const hashes = new Set();
	for (const htmlFile of walkHtmlFiles(distDir)) {
		const html = readFileSync(htmlFile, "utf8");
		for (const hash of extractInlineScriptHashes(html)) {
			hashes.add(hash);
		}
	}
	return hashes;
};

const main = () => {
	const rootDir = resolve(process.cwd());
	const distDir = join(rootDir, "dist");
	const generatedDir = join(rootDir, "generated");
	const outputPath = join(generatedDir, "_csp-hashes.generated.js");

	const hashes = collectCspScriptHashes(distDir);

	if (hashes.size === 0) {
		throw new Error("No inline script hashes found in dist HTML files.");
	}

	mkdirSync(generatedDir, { recursive: true });

	const sortedHashes = Array.from(hashes).sort((a, b) => a.localeCompare(b));
	const hashLines = sortedHashes.map((h) => `  "${h}",`).join("\n");
	const fileContent = `// AUTO-GENERATED — do not edit manually. Run \`pnpm --filter=blog csp:hashes\` to regenerate.
export const scriptHashes = [
${hashLines}
];
`;

	writeFileSync(outputPath, fileContent, "utf8");

	console.log(
		`Found ${hashes.size} inline script hash(es). Written to ${outputPath}`,
	);
};

if (
	process.argv[1] &&
	resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	main();
}
