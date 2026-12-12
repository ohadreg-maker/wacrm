/**
 * Locales this build can speak. The active one is fixed at build time
 * via NEXT_PUBLIC_APP_LOCALE (see src/i18n/request.ts and next.config.ts).
 * Keep this list in sync with the files under messages/.
 */
export const SUPPORTED_LOCALES = ["en", "pt", "es", "ko", "he"] as const;

export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export function resolveAppLocale(
  raw: string | undefined = process.env.NEXT_PUBLIC_APP_LOCALE,
): AppLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(raw ?? "")
    ? (raw as AppLocale)
    : "en";
}

export const APP_LOCALE: AppLocale = resolveAppLocale();

/** WhatsApp template language stamped on a newly created template. */
export const DEFAULT_TEMPLATE_LANGUAGE = APP_LOCALE === "he" ? "he" : "en_US";
