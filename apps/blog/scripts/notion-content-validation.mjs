/**
 * Validation helpers for the Notion content snapshot.
 *
 * Astro resolves the tag, category and author references of the Notion entries
 * against the local collections. A reference without a local file is logged by
 * Astro as an error and the entry is published without that metadata, so the
 * snapshot is validated before the build.
 */

/**
 * Collects the taxonomy references of a Notion entry.
 *
 * @param {{ id?: string, data?: Record<string, unknown> }} entry Snapshot entry.
 * @returns {Array<{ collection: string, id: string }>}
 */
export const collectEntryReferences = (entry) => {
	const data = entry?.data ?? {};
	const references = [];

	const pushReference = (value, fallbackCollection) => {
		if (!value) {
			return;
		}

		if (typeof value === "string") {
			references.push({ collection: fallbackCollection, id: value });
			return;
		}

		if (typeof value === "object" && typeof value.id === "string") {
			references.push({
				collection: value.collection ?? fallbackCollection,
				id: value.id,
			});
		}
	};

	for (const tag of Array.isArray(data.tags) ? data.tags : []) {
		pushReference(tag, "tags");
	}

	pushReference(data.category, "categories");
	pushReference(data.author, "authors");

	return references;
};

/**
 * Finds the references without a local collection entry.
 *
 * @param {Array<{ id?: string, data?: Record<string, unknown> }>} entries Snapshot entries.
 * @param {Set<string>} availableIds Available `<collection>/<id>` entries.
 * @returns {Array<{ entryId: string | undefined, collection: string, id: string }>}
 */
export const findMissingReferences = (entries, availableIds) => {
	const missing = [];

	for (const entry of entries ?? []) {
		for (const reference of collectEntryReferences(entry)) {
			if (!availableIds.has(`${reference.collection}/${reference.id}`)) {
				missing.push({
					entryId: entry?.id,
					collection: reference.collection,
					id: reference.id,
				});
			}
		}
	}

	return missing;
};
