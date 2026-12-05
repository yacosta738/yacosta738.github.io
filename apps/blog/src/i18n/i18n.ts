import { canonicalBlogPath } from "../../../../packages/shared/src/i18n/i18n";
import type { Lang } from "./types";

export * from "../../../../packages/shared/src/i18n/i18n";
export { useTranslations } from "./utils";

export function useTranslatedPath(_lang: Lang) {
	return function translatePath(path: string, _targetLang?: Lang): string {
		return canonicalBlogPath(path);
	};
}

export const ROUTE_LOCALES: Lang[] = [];

export const localeParams: { params: { lang: Lang } }[] = [];
