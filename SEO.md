# Page metadata, sitemaps and explicit locales

Use one `Seo` per active page. Give it your configured public **origin**, the public **path** for the route, and the same **title** and **description** readers see. Never derive the origin from request headers, a preview host or `window.location`. Select a language explicitly, e.g. from a public language route. The default is `en`, not a country or currency.

```tsx
import { createMemo } from 'solid-js';
import { Seo, sitemapXml } from '@sylphx/solid-web/seo';
import { createI18n } from '@sylphx/solid-web/locale';

const origin = 'https://www.example.org';
const alternates = { en: '/plans', fr: '/fr/offres', 'x-default': '/plans' };
const messages = {
  en: { title: 'Plans', description: 'Compare plans for {product}.' },
  fr: { title: 'Offres', description: 'Comparer les offres pour {product}.' },
};

export function Plans(props: { language?: string }) {
  const i18n = createMemo(() => createI18n(messages, props.language));
  const title = () => i18n().t('title');
  const description = () => i18n().t('description', { product: 'Studio' });
  return (
    <>
      <Seo origin={origin} path={i18n().locale === 'fr' ? alternates.fr : alternates.en}
        title={title()} description={description()} locale={i18n().locale}
        siteName="Studio" image="/images/plans.png" alternates={alternates} />
      <h1>{title()}</h1>
      <p>{description()}</p>
      <p>{i18n().formatCurrency(12.50, 'EUR')}</p>
    </>
  );
}
```

## Rendering

`Seo` uses the `PageMeta` owner; no provider is required. Render a complete document with a `</head>` via Solid SSR (`renderToStringAsync` for pending data), then hydrate the same subtree with the same inputs. Resolve metadata before flushing a streaming head. Matching server nodes are claimed on hydration, reactive prop changes update them, and unmount removes only that owner's nodes. Don't also emit a static title, canonical or other competing tags. The host sets `<html lang>` to the selected language and keeps it current on navigation.

- `createSeoMeta(props: SeoProps)` returns the `PageMetaProps` snapshot used by `Seo`. It derives a title, description, canonical, `og:title`, `og:description`, `og:url`, `og:type` (`website` unless `type` is supplied), and optionally `og:site_name`, `og:image`, alternate links and `robots=noindex` (`noindex: true`).
- `origin` is an HTTP(S) origin without credentials or a base path. Use root-relative paths for `path`, `image` and all `alternates` values. Queries and fragments are stripped. Use distinct paths for distinct indexable content. Invalid origins, cross-origin paths and duplicate or malformed language tags throw.
- By default a JSON-LD `WebPage` describes the canonical URL, title, description and `inLanguage` (`locale` or `en`). Pass `jsonLd={false}` to omit it or supply a JSON-serializable object or array of objects to replace it. `PageMeta` also accepts `jsonLd` data directly. Pass **data**, not HTML, a script or pre-escaped JSON. Both support `nonce` for the structured-data script. The host owns the CSP and nonce for the document and Solid hydration scripts. Include only public, accurate data.

## Sitemaps

Build `/sitemap.xml` from the same public routes, e.g. in a server handler or static build:

```ts
const xml = sitemapXml(origin, [
  { path: alternates.en, alternates, lastmod: '2025-03-26' },
  { path: alternates.fr, alternates },
]);
const response = new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
```

`SitemapEntry` accepts `path`, optional `lastmod` (actual modification date, `YYYY-MM-DD`), `alternates` and `noindex`. Entries marked `noindex` are skipped. Supply only published alternate paths, including the page itself, in a reciprocal map on each translation. Use `x-default` for a language-neutral fallback. No language variants are invented. Never submit private routes; `noindex` is not access control. Duplicate canonical URLs and invalid dates throw. Split lists exceeding 50,000 URLs or 50 MiB; each location must be shorter than 2,048 characters.

## Locales and money

`createI18n(messages, language?)` returns `{ locale, t, formatCurrency }` for that selection. It reads no request, browser, storage or region settings and shares no mutable locale between renders. Supply a required `en` catalog and optional BCP 47 catalogs of plain strings. Tags are canonicalized; an explicit selection matches the exact catalog, then less-specific tags (`fr-CA` → `fr`), then `DEFAULT_LOCALE` (`en`). Missing or malformed selections use English. A missing translation falls back to the English key's text, then the key itself. `t(key, values?)` accepts English keys, replaces `{name}` placeholders once, and leaves missing placeholders intact. Render its return value as text.

The bound `formatCurrency(amount, currency)` uses the selected catalog's locale. Standalone `formatCurrency(amount, currency, locale?)` from `/locale` uses an explicit locale with an English fallback. Pass a finite number or bigint in **major units** and an explicit three-letter currency code. `Intl.NumberFormat` controls the display, including fraction digits. Neither helper selects a currency, converts amounts or determines prices.
