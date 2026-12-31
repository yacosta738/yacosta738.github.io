const notionCoverModules = import.meta.glob<{ default: ImageMetadata }>(
	"../../assets/images/notion/**/*.{png,jpg,jpeg,webp,avif}",
	{ eager: true },
);

const NOTION_ASSET_PATH_RE =
	/^(?:https:\/\/blog\.yunielacosta\.com)?\/?(?:src\/assets\/)?images\/notion\/(.+)$/i;

const notionCoverByRelativePath = new Map<string, ImageMetadata>();

for (const [modulePath, mod] of Object.entries(notionCoverModules)) {
	const match = /\/assets\/images\/notion\/(.+)$/i.exec(modulePath);
	if (match?.[1] && mod?.default) {
		notionCoverByRelativePath.set(match[1], mod.default);
	}
}

/**
 * Resolve a Notion article cover string path to Astro `ImageMetadata` when a
 * matching optimized raster asset exists under `apps/blog/src/assets/images/notion/`.
 * Falls back to the original string for animated GIFs, SVGs, or external URLs.
 */
export const resolveNotionCoverAsset = (
	cover: string | undefined,
): ImageMetadata | string | undefined => {
	if (!cover) {
		return cover;
	}

	const withoutQuery = cover.split(/[?#]/, 1)[0];
	const match = NOTION_ASSET_PATH_RE.exec(withoutQuery);
	if (!match?.[1]) {
		return cover;
	}

	let relativePath: string;
	try {
		relativePath = decodeURIComponent(match[1]);
	} catch {
		return cover;
	}

	return notionCoverByRelativePath.get(relativePath) ?? cover;
};
