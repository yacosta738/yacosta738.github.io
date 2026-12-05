import { DEFAULT_LOCALE, type Lang, LOCALES } from "@blog/i18n/types";
import { type FileObject, fileToUrl } from "./notion-file";

type NotionPageData = {
	cover: unknown;
	properties: Record<string, unknown>;
};

type MapOptions = {
	logger?: { warn: (message: string) => void };
	platformId?: string;
	requiredType?: string;
	requiredStatus?: string;
	now?: Date;
	defaultAuthorId?: string;
	defaultCategoryId?: string;
	defaultTags?: string[];
};

export type NotionArticleData = {
	title: string;
	description: string;
	date: string;
	lastModified?: string;
	cover?: string;
	author: string;
	tags: string[];
	category: string;
	draft?: boolean;
	featured?: boolean;
};

export type NotionArticleEntry = {
	id: string;
	data: NotionArticleData;
	sourceId?: string;
};

const isLocale = (value: string): value is Lang =>
	Object.hasOwn(LOCALES, value);

const trimHyphenEdges = (value: string): string => {
	let start = 0;
	let end = value.length;

	while (start < end && value[start] === "-") {
		start += 1;
	}

	while (end > start && value[end - 1] === "-") {
		end -= 1;
	}

	return value.slice(start, end);
};

const TITLE_KEYS = ["Title", "Name"] as const;
const DESCRIPTION_KEYS = ["Description", "Summary", "Excerpt"] as const;
const SLUG_KEYS = ["Slug"] as const;
const LOCALE_KEYS = ["Locale", "Lang", "Language"] as const;
const PLATFORM_KEYS = ["Platforms"] as const;
const TAG_KEYS = ["Tags"] as const;
const CATEGORY_KEYS = ["Category"] as const;
const TYPE_KEYS = ["Type"] as const;
const AUTHOR_KEYS = ["Author"] as const;
const DATE_KEYS = ["Schedule Date", "Date"] as const;
const CREATED_TIME_KEYS = ["Created time", "Created Time"] as const;
const LAST_EDITED_KEYS = ["Last edited time", "Last Edited Time"] as const;
const STATUS_KEYS = ["Status"] as const;
const PUBLISHED_KEYS = ["Published"] as const;
const FEATURED_KEYS = ["Featured"] as const;

const getProperty = (
	properties: Record<string, unknown>,
	keys: readonly string[],
): unknown => {
	for (const key of keys) {
		const value = properties[key];
		if (value !== undefined) {
			return value;
		}
	}
	return undefined;
};

const getTypedProperty = <T>(
	property: unknown,
	type: string,
): T | undefined => {
	if (!property || typeof property !== "object") {
		return undefined;
	}
	const typed = property as { type?: string } & Record<string, unknown>;
	if (typed.type !== type) {
		return undefined;
	}
	return typed[type] as T | undefined;
};

const extractPlainText = (
	items: Array<{ plain_text?: string }> | undefined,
): string | undefined => {
	if (!items || items.length === 0) {
		return undefined;
	}
	const text = items
		.map((item) => item?.plain_text ?? "")
		.join("")
		.trim();
	return text.length > 0 ? text : undefined;
};

const readTitle = (property: unknown): string | undefined =>
	extractPlainText(getTypedProperty(property, "title"));

const readRichText = (property: unknown): string | undefined =>
	extractPlainText(getTypedProperty(property, "rich_text"));

const readSelect = (property: unknown): string | undefined =>
	getTypedProperty<{ name?: string }>(property, "select")?.name ?? undefined;

const readStatus = (property: unknown): string | undefined =>
	getTypedProperty<{ name?: string }>(property, "status")?.name ?? undefined;

const readCheckbox = (property: unknown): boolean | undefined =>
	getTypedProperty<boolean>(property, "checkbox");

const readDateStart = (property: unknown): Date | undefined => {
	const dateValue = getTypedProperty<{
		start?: string | null;
		end?: string | null;
		time_zone?: string | null;
	}>(property, "date");
	if (!dateValue?.start) {
		return undefined;
	}
	const date = new Date(dateValue.start);
	return Number.isNaN(date.valueOf()) ? undefined : date;
};

const readMultiSelect = (property: unknown): string[] | undefined => {
	const values = getTypedProperty<Array<{ name?: string }>>(
		property,
		"multi_select",
	);
	if (!values || values.length === 0) {
		return undefined;
	}
	return values
		.map((item) => item?.name)
		.filter((value): value is string => Boolean(value));
};

const readCreatedTime = (property: unknown): Date | undefined => {
	const value = getTypedProperty<string>(property, "created_time");
	if (!value) {
		return undefined;
	}
	const date = new Date(value);
	return Number.isNaN(date.valueOf()) ? undefined : date;
};

const readLastEditedTime = (property: unknown): Date | undefined => {
	const value = getTypedProperty<string>(property, "last_edited_time");
	if (!value) {
		return undefined;
	}
	const date = new Date(value);
	return Number.isNaN(date.valueOf()) ? undefined : date;
};

const readPeopleName = (property: unknown): string | undefined => {
	const people = getTypedProperty<Array<{ name?: string }>>(property, "people");
	if (!people || people.length === 0) {
		return undefined;
	}
	return people[0]?.name?.trim() || undefined;
};

const toRelationItems = (
	property: unknown,
): Array<{ id?: string; name?: string; title?: string }> => {
	if (!property) {
		return [];
	}

	if (Array.isArray(property)) {
		return property.map((item) =>
			typeof item === "string"
				? { id: item }
				: (item as { id?: string; name?: string; title?: string }),
		);
	}

	if (typeof property === "object" && property !== null) {
		const relation = (property as { relation?: unknown }).relation;
		if (Array.isArray(relation)) {
			return relation.map((item) =>
				typeof item === "string"
					? { id: item }
					: (item as { id?: string; name?: string; title?: string }),
			);
		}
	}

	return [];
};

const resolveRelationIds = (property: unknown): string[] => {
	return toRelationItems(property)
		.map((item) => (item.id ? normalizeNotionId(item.id) : undefined))
		.filter((value): value is string => Boolean(value));
};

const resolveRelationNames = (property: unknown): string[] => {
	return toRelationItems(property)
		.map((item) => item.name ?? item.title)
		.filter((value): value is string => Boolean(value));
};

const slugify = (value: string): string => {
	const normalizedSlug = value
		.normalize("NFKD")
		.replaceAll(/[^\w\s-]/g, "")
		.trim()
		.toLowerCase()
		.replaceAll(/[\s_-]+/g, "-");

	return trimHyphenEdges(normalizedSlug);
};

const normalizeNotionId = (value: string): string => {
	const match =
		/[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(
			value,
		);
	if (!match) {
		return value;
	}
	return match[0].replaceAll("-", "");
};

const normalizeUrlValue = (value: unknown): string | undefined => {
	if (typeof value === "string") {
		return value;
	}
	if (value instanceof URL) {
		return value.toString();
	}
	return undefined;
};

const normalizeLocale = (value: string | undefined): Lang => {
	if (!value) {
		return DEFAULT_LOCALE;
	}

	const normalizedValue = value.toLowerCase();
	if (isLocale(normalizedValue)) {
		return normalizedValue;
	}

	const base = value.split("-")[0]?.toLowerCase() ?? "";
	if (isLocale(base)) {
		return base;
	}

	return DEFAULT_LOCALE;
};

const toReferenceId = (lang: Lang, value: string): string | undefined => {
	const slug = slugify(value);
	if (!slug) {
		return undefined;
	}
	return `${lang}/${slug}`;
};

const formatDateId = (date: Date): string => {
	const year = date.getUTCFullYear();
	const month = String(date.getUTCMonth() + 1).padStart(2, "0");
	const day = String(date.getUTCDate()).padStart(2, "0");
	return `${year}/${month}/${day}`;
};

const resolveCover = (cover: NotionPageData["cover"]): string | undefined => {
	if (!cover) {
		return undefined;
	}

	try {
		return normalizeUrlValue(fileToUrl(cover as FileObject | null | undefined));
	} catch {
		return undefined;
	}
};

const resolveTitle = (
	properties: Record<string, unknown>,
): string | undefined => {
	const property = getProperty(properties, TITLE_KEYS);
	return readTitle(property);
};

const resolveDescription = (
	properties: Record<string, unknown>,
): string | undefined => {
	const property = getProperty(properties, DESCRIPTION_KEYS);
	return readRichText(property);
};

const resolveSlug = (
	properties: Record<string, unknown>,
): string | undefined => {
	const property = getProperty(properties, SLUG_KEYS);
	return readRichText(property) ?? readTitle(property);
};

const resolveLocale = (properties: Record<string, unknown>): Lang => {
	const property = getProperty(properties, LOCALE_KEYS);
	const localeValue = readSelect(property) ?? readRichText(property);
	return normalizeLocale(localeValue);
};

const resolvePlatforms = (properties: Record<string, unknown>): string[] => {
	const property = getProperty(properties, PLATFORM_KEYS);
	return resolveRelationIds(property);
};

const resolveType = (
	properties: Record<string, unknown>,
): string | undefined => {
	const property = getProperty(properties, TYPE_KEYS);
	return readSelect(property);
};

const resolveStatus = (
	properties: Record<string, unknown>,
): string | undefined => {
	const property = getProperty(properties, STATUS_KEYS);
	return readStatus(property);
};

const resolvePublished = (
	properties: Record<string, unknown>,
): boolean | undefined => {
	const property = getProperty(properties, PUBLISHED_KEYS);
	return readCheckbox(property);
};

const resolveScheduleDate = (
	properties: Record<string, unknown>,
): Date | undefined => {
	const dateProperty = getProperty(properties, DATE_KEYS);
	return readDateStart(dateProperty);
};

const resolveTags = (
	properties: Record<string, unknown>,
	lang: Lang,
): string[] => {
	const property = getProperty(properties, TAG_KEYS);
	const tagNames = readMultiSelect(property);
	const relationNames = resolveRelationNames(property);
	const tags = tagNames ?? relationNames;
	if (!tags || tags.length === 0) {
		return [];
	}

	return tags
		.map((name) => toReferenceId(lang, name))
		.filter((value): value is string => Boolean(value));
};

const resolveCategory = (
	properties: Record<string, unknown>,
	lang: Lang,
): string | undefined => {
	const property = getProperty(properties, CATEGORY_KEYS);
	const categoryName = readSelect(property);
	if (!categoryName) {
		return undefined;
	}
	return toReferenceId(lang, categoryName);
};

const resolveAuthor = (
	properties: Record<string, unknown>,
	lang: Lang,
): string | undefined => {
	const property = getProperty(properties, AUTHOR_KEYS);
	const peopleName = readPeopleName(property);
	const authorName =
		peopleName ??
		readSelect(property) ??
		readRichText(property) ??
		readTitle(property);

	if (!authorName) {
		return undefined;
	}

	return toReferenceId(lang, authorName);
};

const resolveDate = (properties: Record<string, unknown>): Date | undefined => {
	const scheduleDate = resolveScheduleDate(properties);
	if (scheduleDate) {
		return scheduleDate;
	}

	const createdProperty = getProperty(properties, CREATED_TIME_KEYS);
	return readCreatedTime(createdProperty);
};

const resolveLastModified = (
	properties: Record<string, unknown>,
): Date | undefined => {
	const lastEditedProperty = getProperty(properties, LAST_EDITED_KEYS);
	return readLastEditedTime(lastEditedProperty);
};

const resolveDraft = (properties: Record<string, unknown>): boolean => {
	const published = resolvePublished(properties);
	if (published === false) {
		return true;
	}

	const status = resolveStatus(properties);
	if (status) {
		return status.toLowerCase() !== "ready";
	}

	return false;
};

const resolveFeatured = (properties: Record<string, unknown>): boolean => {
	const property = getProperty(properties, FEATURED_KEYS);
	return readCheckbox(property) ?? false;
};

const buildEntryId = (lang: Lang, date: Date, slug: string): string => {
	const datePath = formatDateId(date);
	return `${lang}/${datePath}/${slug}`;
};

const matchesPlatformFilter = (
	properties: Record<string, unknown>,
	platformId: string | undefined,
): boolean => {
	if (!platformId) {
		return true;
	}
	const normalizedPlatformId = normalizeNotionId(platformId);
	if (!normalizedPlatformId) {
		return true;
	}
	const platforms = resolvePlatforms(properties);
	// The Notion API may return an empty relation array even when the
	// server-side query filter already matched on the platform.  When
	// the relation comes back empty, trust the query filter instead of
	// rejecting the page.
	if (platforms.length === 0) {
		return true;
	}
	return platforms.includes(normalizedPlatformId);
};

const matchesTypeFilter = (
	properties: Record<string, unknown>,
	requiredType: string | undefined,
): boolean => {
	if (!requiredType) {
		return true;
	}
	const type = resolveType(properties);
	return type?.toLowerCase() === requiredType.toLowerCase();
};

const matchesStatusFilter = (
	properties: Record<string, unknown>,
	requiredStatus: string | undefined,
): boolean => {
	if (!requiredStatus) {
		return true;
	}
	const status = resolveStatus(properties);
	return status?.toLowerCase() === requiredStatus.toLowerCase();
};

export const mapNotionArticleEntry = (
	page: NotionPageData,
	sourceId: string,
	options: MapOptions = {},
): NotionArticleEntry | null => {
	const properties = page.properties ?? {};
	const warn = (message: string) => {
		options.logger?.warn(message);
	};

	const title = resolveTitle(properties);
	if (!title) {
		warn(`Notion page ${sourceId} skipped: missing title.`);
		return null;
	}

	const description = resolveDescription(properties);
	const finalDescription = description ?? title;
	if (!description) {
		warn(`Notion page ${sourceId}: missing description, using title.`);
	}

	const date = resolveDate(properties);
	if (!date) {
		warn(`Notion page ${sourceId} skipped: missing date.`);
		return null;
	}

	if (!matchesPlatformFilter(properties, options.platformId)) {
		warn(`Notion page ${sourceId} skipped: platform filter mismatch.`);
		return null;
	}

	if (!matchesTypeFilter(properties, options.requiredType)) {
		warn(`Notion page ${sourceId} skipped: type filter mismatch.`);
		return null;
	}

	if (!matchesStatusFilter(properties, options.requiredStatus)) {
		warn(`Notion page ${sourceId} skipped: status filter mismatch.`);
		return null;
	}

	const published = resolvePublished(properties);
	if (published !== true) {
		warn(`Notion page ${sourceId} skipped: not published.`);
		return null;
	}

	const scheduleDate = resolveScheduleDate(properties);
	if (!scheduleDate) {
		warn(`Notion page ${sourceId} skipped: missing schedule date.`);
		return null;
	}

	const now = options.now ?? new Date();
	if (scheduleDate.valueOf() > now.valueOf()) {
		warn(`Notion page ${sourceId} skipped: schedule date in future.`);
		return null;
	}

	const lang = resolveLocale(properties);
	const slugSource = resolveSlug(properties) ?? title;
	const slug = slugify(slugSource);
	if (!slug) {
		warn(`Notion page ${sourceId} skipped: unable to generate slug.`);
		return null;
	}

	const author = resolveAuthor(properties, lang) ?? options.defaultAuthorId;
	if (!author) {
		warn(`Notion page ${sourceId} skipped: missing author.`);
		return null;
	}

	const tags = resolveTags(properties, lang);
	const finalTags = tags.length > 0 ? tags : (options.defaultTags ?? []);
	if (finalTags.length === 0) {
		warn(`Notion page ${sourceId}: missing tags, continuing without tags.`);
	}

	const category =
		resolveCategory(properties, lang) ?? options.defaultCategoryId;
	if (!category) {
		warn(`Notion page ${sourceId} skipped: missing category.`);
		return null;
	}

	const lastModified = resolveLastModified(properties);
	const cover = resolveCover(page.cover);
	const draft = resolveDraft(properties);
	const featured = resolveFeatured(properties);
	const id = buildEntryId(lang, date, slug);

	return {
		id,
		sourceId,
		data: {
			title,
			description: finalDescription,
			date: date.toISOString(),
			lastModified: lastModified?.toISOString(),
			cover,
			author,
			tags: finalTags,
			category,
			draft,
			featured,
		},
	};
};
