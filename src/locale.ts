/** A language, not a country or an implicit billing currency. */
export const DEFAULT_LOCALE = "en";

function canonicalLocale(locale: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(locale)[0];
  } catch {
    return undefined;
  }
}

/** Values are major units. Always pass the currency of the underlying amount. */
export function formatCurrency(amount: number | bigint, currency: string, locale?: string): string {
  if (typeof amount !== "bigint" && !Number.isFinite(amount)) throw new RangeError("Expected a finite amount");
  const tag = locale && canonicalLocale(locale);
  // An unsupported but well-formed tag must not fall through to the runtime's default locale.
  return new Intl.NumberFormat(tag ? [tag, DEFAULT_LOCALE] : DEFAULT_LOCALE, {
    style: "currency",
    currency,
  }).format(amount);
}

type Messages = Readonly<Record<string, string>>;
export type Translations = Readonly<Record<string, Messages>> & { readonly en: Messages };
export type TranslationValues = Readonly<Record<string, string | number | bigint>>;

/** One immutable selection per call. No shared mutable locale across SSR requests. */
export function createI18n<T extends Translations>(messages: T, locale?: string | null) {
  const catalogs = new Map<string, Messages>();
  for (const [key, catalog] of Object.entries(messages)) {
    const tag = canonicalLocale(key);
    if (!tag || catalogs.has(tag)) throw new RangeError(`Invalid or duplicate catalog locale: ${key}`);
    catalogs.set(tag, catalog);
  }
  if (!catalogs.has(DEFAULT_LOCALE)) throw new RangeError("An en catalog is required");

  // Match a less specific catalog, never a more specific one (e.g. fr does not imply fr-CA).
  let selected = (locale && canonicalLocale(locale)) || DEFAULT_LOCALE;
  while (!catalogs.has(selected) && selected.includes("-")) selected = selected.slice(0, selected.lastIndexOf("-"));
  if (!catalogs.has(selected)) selected = DEFAULT_LOCALE;
  const catalog = catalogs.get(selected)!;
  const english = catalogs.get(DEFAULT_LOCALE)!;

  function t(key: keyof T["en"] & string, values?: TranslationValues): string {
    const text = Object.hasOwn(catalog, key) ? catalog[key] : Object.hasOwn(english, key) ? english[key] : key;
    if (!values) return text;
    return text.replace(/\{(\w+)\}/g, (original, name: string) =>
      Object.hasOwn(values, name) ? String(values[name]) : original);
  }

  return {
    locale: selected,
    t,
    formatCurrency: (amount: number | bigint, currency: string) => formatCurrency(amount, currency, selected),
  } as const;
}
