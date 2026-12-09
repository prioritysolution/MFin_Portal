import type { AppLocale } from "@/i18n/routing";
import { isAppLocale, routing } from "@/i18n/routing";

/**
 * Laravel MenuTree `lang` query (e.g. HI, EN, BN, OR).
 * Maps next-intl locale → uppercase API code.
 */
export function toMenuLang(locale: string | null | undefined): string {
  const normalized = (locale ?? routing.defaultLocale).trim().toLowerCase();
  const appLocale: AppLocale = isAppLocale(normalized)
    ? normalized
    : routing.defaultLocale;
  return appLocale.toUpperCase();
}

/** Accept Laravel `lang` or app locale; invalid explicit codes fall back to `EN`. */
export function normalizeMenuLang(raw: string | null | undefined): string {
  if (raw == null || raw.trim() === "") {
    return toMenuLang(routing.defaultLocale);
  }
  const normalized = raw.trim().toLowerCase();
  return isAppLocale(normalized) ? normalized.toUpperCase() : "EN";
}
