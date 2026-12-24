import { expect, test } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import solid from "vite-plugin-solid";
import { createI18n, formatCurrency } from "../src/locale";

// Run the same Solid transform for the server and the hydrated browser entry.
let vite: ViteDevServer;
let renderDocument: typeof import("./metadata.server").renderDocument;
let seo: typeof import("../src/seo");
test.beforeAll(async () => {
  vite = await createServer({
    configFile: false,
    plugins: [solid({ ssr: true })],
    server: { host: "127.0.0.1", port: 0, watch: null, ws: false },
  });
  await vite.listen();
  ({ renderDocument } = await vite.ssrLoadModule("/tests/metadata.server.ts"));
  seo = await vite.ssrLoadModule("/src/seo.tsx") as typeof seo;
});
test.afterAll(async () => { await vite?.close(); });

test.use({ locale: "de-DE" });
if (process.env.CHROMIUM_PATH) test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH } });
const origin = "https://public.test";

test("Suspense SSR, hydration and SPA route changes share one safe, disposable head", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  const html = await renderDocument();
  const head = html.split("</head>")[0];
  expect(head).not.toMatch(/pending|ref=discard|#local|127\.0\.0\.1|de-DE|<meta name=unexpected|<\/ScRiPt>/);
  expect(head.match(/rel="canonical"/g)).toHaveLength(1);
  const raw = head.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/s)![1];
  expect(raw).not.toMatch(/[<>&\u2028\u2029]/);
  const url = new URL("/de-DE?region=DE", vite.resolvedUrls!.local[0]).href;
  await page.route(url, route => route.fulfill({
    contentType: "text/html; charset=utf-8", body: html,
    headers: { "Content-Security-Policy": "script-src 'self' 'nonce-fixture'" },
  }));
  await page.goto(url);
  const title = 'Plans </title><meta name="unexpected"> & terms';
  const description = 'View "Pro" & details </ScRiPt><meta name=unexpected>\u2028\u2029';
  const json = page.locator('head script[type="application/ld+json"]');
  const canonical = page.locator('head link[rel="canonical"]');
  const og = (property: string) => page.locator(`head meta[property="og:${property}"]`);
  async function checkPlans() {
    await expect(page).toHaveTitle(title);
    await expect(og("title")).toHaveAttribute("content", title);
    await expect(page.locator('head meta[name="description"]')).toHaveAttribute("content", description);
    await expect(og("description")).toHaveAttribute("content", description);
    await expect(og("type")).toHaveAttribute("content", "website");
    await expect(og("image")).toHaveAttribute("content", `${origin}/cover.png`);
    await expect(og("site_name")).toHaveAttribute("content", "Studio");
    await expect(og("url")).toHaveAttribute("content", `${origin}/plans`);
    await expect(canonical).toHaveAttribute("href", `${origin}/plans`);
    await expect(page.locator("head link[hreflang]")).toHaveCount(3);
    await expect(page.locator('[name="unexpected"]')).toHaveCount(0);
    await expect(page.locator("p")).toHaveText("€1,234.50");
    expect(await json.evaluate(node => (node as HTMLScriptElement).nonce)).toBe("fixture");
    expect(JSON.parse((await json.textContent())!)).toEqual({
      "@context": "https://schema.org", "@type": "WebPage", name: title, description,
      url: `${origin}/plans`, inLanguage: "en",
    });
  }
  await checkPlans();
  const original = await json.elementHandle();
  await page.addScriptTag({ type: "module", url: "/tests/metadata.client.tsx" });
  await expect(page.locator("head [data-page-meta]")).toHaveCount(0);
  await checkPlans();
  expect(await original!.evaluate(node => node.isConnected)).toBe(true);

  await page.getByRole("button", { name: "French" }).click();
  await expect(page).toHaveTitle("Offres");
  await expect(canonical).toHaveAttribute("href", `${origin}/fr`);
  await expect(og("url")).toHaveAttribute("content", `${origin}/fr`);
  await expect(og("title")).toHaveAttribute("content", "Offres");
  await expect(og("description")).toHaveAttribute("content", "Voir Pro");
  await expect(page.locator('head meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(og("image")).toHaveCount(0);
  await expect(page.locator("head link[hreflang]")).toHaveCount(0);
  expect(JSON.parse((await json.textContent())!)).toEqual({
    "@type": "Article", name: "Offres", text: "</ScRiPt><meta name=unexpected>&\u2028\u2029",
  });
  await expect(page.locator('[name="unexpected"]')).toHaveCount(0);
  await expect(page.locator("p")).toHaveText(formatCurrency(1234.5, "EUR", "fr"));
  await page.getByRole("button", { name: "No structured data" }).click();
  await expect(json).toHaveCount(0);
  await expect(page.locator('head meta[name="robots"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Unmount" }).click();
  await expect(page.locator("head title, head link, head meta[property], head meta[name=description]")).toHaveCount(0);
  await expect(page.locator('head meta[name="host"]')).toHaveAttribute("content", "keep");
  expect(errors).toEqual([]);
});

test("parallel documents cannot change another render's locale", async () => {
  const [fr, en] = await Promise.all([renderDocument("fr"), renderDocument()]);
  expect(fr).toContain('"inLanguage":"fr"');
  expect(fr).toContain('"name":"Offres"');
  expect(en).toContain('"inLanguage":"en"');
  expect(en).not.toContain("Offres");
});

test("canonical and reciprocal sitemap links agree, including XML metacharacters and unicode", async ({ page }) => {
  const alternates = { en: "/one&two's", "fr-ca": "/fr/café", "x-default": "/one&two's" };
  const paths = [alternates.en, alternates["fr-ca"]];
  const entries = paths.map(path => ({ path: `${path}?tracking=x#tab`, alternates, lastmod: "2024-02-29" }));
  const xml = seo.sitemapXml(origin, [...entries, { path: "/draft", noindex: true }]);
  expect(xml).not.toMatch(/tracking|#tab|draft/);
  expect(xml).toContain("one&amp;two&apos;s");
  expect(xml).toContain("caf%C3%A9");
  const parsed = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    return Array.from(doc.getElementsByTagNameNS("http://www.sitemaps.org/schemas/sitemap/0.9", "url"), node => ({
      loc: node.querySelector("loc")!.textContent,
      lastmod: node.querySelector("lastmod")!.textContent,
      links: Array.from(node.getElementsByTagNameNS("http://www.w3.org/1999/xhtml", "link"), link => ({
        href: link.getAttribute("href"), hreflang: link.getAttribute("hreflang"), rel: link.getAttribute("rel"),
      })),
    }));
  }, xml);
  expect(parsed).toHaveLength(2);
  for (const [i, entry] of entries.entries()) {
    const meta = seo.createSeoMeta({ ...entry, origin, title: "One", description: "Two" });
    expect(parsed[i]).toEqual({ loc: meta.links![0].href, lastmod: entry.lastmod, links: meta.links!.slice(1) });
    expect(parsed[i].links.map(link => link.hreflang)).toEqual(["en", "fr-CA", "x-default"]);
  }
});

test("rejects unsafe origins, routes, alternate languages, duplicate canonical URLs and invalid dates", () => {
  const meta = { title: "Test", description: "Example", origin, path: "/" };
  for (const invalid of ["javascript:foo", "https://example.test/other", "https://user@example.test", "//host"]) {
    expect(() => seo.createSeoMeta({ ...meta, origin: invalid })).toThrow();
  }
  for (const path of ["//host", "/\\host", "/\thost", "https://other.test", "data:text/html,hi"]) {
    expect(() => seo.createSeoMeta({ ...meta, path })).toThrow();
    expect(() => seo.createSeoMeta({ ...meta, image: path })).toThrow();
    expect(() => seo.sitemapXml(origin, [{ path: "/", alternates: { en: path } }])).toThrow();
  }
  expect(() => seo.sitemapXml(origin, [{ path: "/", alternates: { 'en"/>': "/" } }])).toThrow();
  expect(() => seo.sitemapXml(origin, [{ path: "/", alternates: { fr: "/fr", FR: "/FR" } }])).toThrow();
  expect(() => seo.sitemapXml(origin, [{ path: "/" }, { path: "/?query" }])).toThrow();
  expect(() => seo.sitemapXml(origin, [{ path: "/" + "a".repeat(2048) }])).toThrow();
  expect(() => seo.sitemapXml(origin, [{ path: "/", lastmod: "2023-02-29" }])).toThrow();
});

test("translations require explicit catalog selection; formats use the specified currency, not a region", () => {
  const catalogs = {
    en: { hello: "Hello {name}", items: "{count} items", empty: "Empty" },
    fr: { hello: "Bonjour {name}", empty: "" },
    "en-CA": { hello: "Hi {name}" },
  };
  for (const locale of [undefined, null, "", "bad_tag", "en-GB", "de"]) {
    const i18n = createI18n(catalogs, locale);
    expect(i18n.locale).toBe("en");
    expect(i18n.t("hello", { name: "A" })).toBe("Hello A");
  }
  expect(createI18n(catalogs, "EN-ca").locale).toBe("en-CA");
  expect(() => createI18n({ ...catalogs, FR: {} })).toThrow();
  expect(() => createI18n({ ...catalogs, bad_tag: {} })).toThrow();
  const fr = createI18n(catalogs, "fr-FR");
  expect(fr.locale).toBe("fr");
  expect(fr.t("hello", { name: "$&{count}" })).toBe("Bonjour $&{count}");
  expect(fr.t("items", { count: 0 })).toBe("0 items");
  expect(fr.t("empty")).toBe("");
  expect(fr.t("hello")).toBe("Bonjour {name}");
  for (const currency of ["JPY", "EUR", "KWD"]) {
    expect(fr.formatCurrency(42.246, currency)).toEqual(new Intl.NumberFormat("fr", { style: "currency", currency }).format(42.246));
    expect(formatCurrency(1234n, currency)).toEqual(new Intl.NumberFormat("en", { style: "currency", currency }).format(1234n));
  }
  expect(formatCurrency(1234, "USD", "zz-ZZ")).toBe("$1,234.00");
  expect(() => formatCurrency(Infinity, "USD")).toThrow();
  expect(() => formatCurrency(1, "not-a-code")).toThrow();
});
