import { createMemo } from "solid-js";
import { DEFAULT_LOCALE } from "./locale.js";
import { PageMeta, type JsonLd, type PageMetaDescriptor, type PageMetaProps } from "./meta.js";

export type { JsonLd } from "./meta.js";

export interface SitemapEntry {
  /** Public route path, not an absolute URL. Query strings and fragments are stripped. */
  readonly path: string;
  /** Explicit language tag (or x-default) → public route path. */
  readonly alternates?: Readonly<Record<string, string>> | undefined;
  readonly noindex?: boolean | undefined;
  /** Actual content modification date, YYYY-MM-DD. */
  readonly lastmod?: string | undefined;
}

export interface SeoProps extends Omit<SitemapEntry, "lastmod"> {
  /** Trusted site configuration, never the incoming request's Host or Origin. */
  readonly origin: string;
  readonly title: string;
  readonly description: string;
  readonly siteName?: string | undefined;
  readonly image?: string | undefined;
  readonly type?: string | undefined;
  readonly locale?: string | undefined;
  /** Omit for a WebPage, pass data to replace it, or false to suppress it. */
  readonly jsonLd?: JsonLd | false | undefined;
  readonly nonce?: string | undefined;
}

function siteOrigin(origin: string): string {
  if (!/^https?:\/\/[^/?#\\\s]+\/?$/i.test(origin)) throw new TypeError("Expected an HTTP(S) site origin");
  const url = new URL(origin);
  if (url.username || url.password) throw new TypeError("Site origins cannot include credentials");
  return url.origin;
}

function publicUrl(origin: string, path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || /[\\\x00-\x1f\x7f]/.test(path)) {
    throw new TypeError("Expected a root-relative public path");
  }
  const url = new URL(path, origin);
  if (url.origin !== origin || url.pathname.startsWith("//")) throw new TypeError("Invalid public path");
  return origin + url.pathname;
}

function language(tag: string): string {
  const [locale] = Intl.getCanonicalLocales(tag);
  if (!locale) throw new RangeError("Expected a language tag");
  return locale;
}

function alternateLinks(origin: string, paths: SitemapEntry["alternates"]) {
  const languages = new Set<string>();
  return Object.entries(paths ?? {}).map(([tag, path]) => {
    const hreflang = tag === "x-default" ? tag : language(tag);
    if (languages.has(hreflang)) throw new RangeError("Duplicate alternate language");
    languages.add(hreflang);
    return { rel: "alternate", hreflang, href: publicUrl(origin, path) };
  });
}

/** Derive every URL from the same public origin for prerendering, SSR and navigation. */
export function createSeoMeta(props: SeoProps): PageMetaProps {
  const { title, description, image, siteName, jsonLd } = props;
  const origin = siteOrigin(props.origin);
  const url = publicUrl(origin, props.path);
  const meta: PageMetaDescriptor[] = [
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: props.type ?? "website" },
    { property: "og:url", content: url },
  ];
  if (siteName) meta.push({ property: "og:site_name", content: siteName });
  if (image) meta.push({ property: "og:image", content: publicUrl(origin, image) });
  if (props.noindex) meta.push({ name: "robots", content: "noindex" });
  return {
    title,
    meta,
    links: [{ rel: "canonical", href: url }, ...alternateLinks(origin, props.alternates)],
    jsonLd: jsonLd === false ? undefined : jsonLd ?? {
      "@context": "https://schema.org",
      "@type": "WebPage",
      url,
      name: title,
      description,
      inLanguage: language(props.locale ?? DEFAULT_LOCALE),
    },
    nonce: props.nonce,
  };
}

/** Own this route's head through Suspense, hydration, updates and unmount. */
export function Seo(props: SeoProps) {
  const metadata = createMemo(() => createSeoMeta(props));
  return <PageMeta {...metadata()} />;
}

function xml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

/** Supply public routes only; for localized pages share each reciprocal alternate map. */
export function sitemapXml(origin: string, entries: readonly SitemapEntry[]): string {
  const site = siteOrigin(origin);
  const seen = new Set<string>();
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
  ];
  for (const { path, noindex, alternates, lastmod } of entries) {
    if (noindex) continue;
    const loc = publicUrl(site, path);
    if (seen.has(loc)) throw new RangeError("Duplicate sitemap URL");
    if (seen.size >= 50_000 || loc.length >= 2048) throw new RangeError("Sitemap protocol limit exceeded");
    seen.add(loc);
    lines.push(`<url><loc>${xml(loc)}</loc>`);
    if (lastmod !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(lastmod) || new Date(lastmod).toISOString().slice(0, 10) !== lastmod) {
        throw new RangeError("Expected a YYYY-MM-DD modification date");
      }
      lines.push(`<lastmod>${lastmod}</lastmod>`);
    }
    for (const { hreflang, href } of alternateLinks(site, alternates)) {
      lines.push(`<xhtml:link rel="alternate" hreflang="${xml(hreflang)}" href="${xml(href)}"/>`);
    }
    lines.push("</url>");
  }
  lines.push("</urlset>");
  const result = lines.join("\n");
  // URL serializations, canonical language tags and validated dates are ASCII.
  if (result.length > 50 * 1024 * 1024) throw new RangeError("Split sitemaps larger than 50 MiB");
  return result;
}
