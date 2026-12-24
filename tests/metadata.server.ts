import { createComponent } from "solid-js";
import { HydrationScript, renderToStringAsync, ssr } from "solid-js/web";
import { MetadataFixture } from "./metadata.fixture";

export function renderDocument(locale?: string) {
  return renderToStringAsync(() => ssr([
    '<html lang="en"><head><meta charset="utf-8"><meta name="host" content="keep">',
    '</head><body><div id="app">', '</div></body></html>',
  ], HydrationScript(), createComponent(MetadataFixture, { locale })), { nonce: "fixture" });
}
