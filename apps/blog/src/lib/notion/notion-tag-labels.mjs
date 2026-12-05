/**
 * Read the tag labels exposed by Notion's multi-select or enriched relation
 * properties. A bare relation ID is not a label.
 * @param {unknown} property
 * @returns {string[]}
 */
export function readNotionTagLabels(property) {
	/** @type {{ multi_select?: unknown[], relation?: unknown[], type?: string } | null} */
	const fields = property && typeof property === "object" ? property : null;
	const multiSelect =
		fields?.type === "multi_select" ? fields.multi_select : null;
	const isMultiSelect = Array.isArray(multiSelect) && multiSelect.length > 0;
	const values = isMultiSelect
		? multiSelect
		: Array.isArray(property)
			? property
			: fields?.relation;

	return (Array.isArray(values) ? values : []).flatMap((value) => {
		const name = value?.name ?? (isMultiSelect ? undefined : value?.title);
		const label = typeof name === "string" ? name.trim() : "";
		return label ? [label] : [];
	});
}
