export type AppLocale = "zh-CN" | "en-US";

const STORAGE_KEY = "gisai:locale";

export function readAppLocale(): AppLocale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "zh-CN" || stored === "en-US") return stored;
    return navigator.language.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
  } catch {
    return "zh-CN";
  }
}

export function writeAppLocale(locale: AppLocale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Persistence is optional in restricted webviews.
  }
}
