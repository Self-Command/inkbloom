import type I18nKey from "@i18n/i18nKey";
import { getTranslation } from "@i18n/translation";

/**
 * The writing desk is an operator surface with its own language contract.
 * Public-site locale changes must not turn navigation, syntax or lifecycle
 * controls into a different language mid-session.
 */
export const STUDIO_LANGUAGE = "zh_CN";
export const STUDIO_VIEW_LANGUAGE = "zh_cn";
export const STUDIO_DATE_LOCALE = "zh-CN";

const studioTranslation = getTranslation(STUDIO_VIEW_LANGUAGE);

export function studioText(key: I18nKey): string {
	return studioTranslation[key];
}
