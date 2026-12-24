import { createMemo, createResource, createSignal, Show, Suspense } from "solid-js";
import { createI18n } from "../src/locale";
import { Seo } from "../src/seo";

const messages = {
  en: { title: `Plans </title><meta name="unexpected"> & terms`, description: 'View "{plan}" & details </ScRiPt><meta name=unexpected>\u2028\u2029' },
  fr: { title: "Offres", description: "Voir {plan}" },
};

export function MetadataFixture(props: { locale?: string | undefined }) {
  const [ready] = createResource(() => Promise.resolve(true));
  const [route, setRoute] = createSignal("plans");
  const french = () => route() === "fr";
  const i18n = createMemo(() => createI18n(messages, french() ? "fr" : props.locale));
  return (
    <>
      <Suspense fallback={<p>Loading</p>}>
        <Show when={route() !== "done"}>
          <Seo
            origin="https://public.test"
            path={!ready() ? "/pending" : french() ? "/fr" : "/plans?ref=discard#local"}
            title={i18n().t("title")}
            description={i18n().t("description", { plan: "Pro" })}
            locale={i18n().locale}
            siteName="Studio"
            image={french() ? undefined : "/cover.png"}
            alternates={french() ? undefined : { en: "/plans", fr: "/fr", "x-default": "/plans" }}
            noindex={french()}
            nonce="fixture"
            jsonLd={route() === "none" ? false : french() ? {
              "@type": "Article", name: "Offres", text: "</ScRiPt><meta name=unexpected>&\u2028\u2029",
            } : undefined}
          />
        </Show>
        <p>{i18n().formatCurrency(1234.5, "EUR")}</p>
      </Suspense>
      <button onClick={() => setRoute("fr")}>French</button>
      <button onClick={() => setRoute("none")}>No structured data</button>
      <button onClick={() => setRoute("done")}>Unmount</button>
    </>
  );
}
