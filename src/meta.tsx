import { createRenderEffect, createUniqueId, onCleanup, type JSX } from "solid-js";
import { isServer, ssrElement, useAssets } from "solid-js/web";

export type PageMetaDescriptor =
  | { readonly name: string; readonly property?: never; readonly content: string }
  | { readonly property: string; readonly name?: never; readonly content: string };

export interface PageMetaLink {
  readonly rel: string;
  readonly href: string;
  readonly hreflang?: string | undefined;
}

type JsonLdObject = Readonly<Record<string, unknown>>;
export type JsonLd = JsonLdObject | readonly JsonLdObject[];

export interface PageMetaProps {
  readonly title?: string | undefined;
  readonly meta?: readonly PageMetaDescriptor[] | undefined;
  readonly links?: readonly PageMetaLink[] | undefined;
  /** Data only; this component never accepts executable scripts or raw HTML. */
  readonly jsonLd?: JsonLd | undefined;
  readonly nonce?: string | undefined;
}

type HeadTag = {
  tag: "title" | "meta" | "link" | "script";
  attributes: Record<string, string>;
  text?: string;
};

function readTags(props: PageMetaProps): HeadTag[] {
  const tags: HeadTag[] = [];
  const title = props.title;
  if (title !== undefined) tags.push({ tag: "title", attributes: {}, text: String(title) });
  for (const { name, property, content } of props.meta ?? []) {
    tags.push({ tag: "meta", attributes: name !== undefined ? { name, content } : { property, content } });
  }
  for (const { rel, href, hreflang } of props.links ?? []) {
    tags.push({ tag: "link", attributes: hreflang === undefined ? { rel, href } : { rel, href, hreflang } });
  }
  const data = props.jsonLd;
  if (data !== undefined) {
    // Script elements are raw text in HTML. Escape with JSON syntax, not HTML entities.
    const text = JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, char =>
      `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
    const attributes: Record<string, string> = { type: "application/ld+json" };
    const nonce = props.nonce;
    if (nonce !== undefined) attributes.nonce = nonce;
    tags.push({ tag: "script", attributes, text });
  }
  return tags;
}

const ownerAttribute = "data-page-meta";

/** Emit only this component's explicit head entries, in the supplied order. */
export function PageMeta(props: PageMetaProps): null {
  const id = createUniqueId();
  if (isServer) {
    // Read in the current Suspense owner; a replay disposes this pass before the head is emitted.
    const tags = readTags(props);
    let active = true;
    onCleanup(() => { active = false; });
    useAssets(() => {
      if (!active) return null;
      // Solid accepts its own SSR node objects as assets, though JSX.Element omits that shape.
      return tags.map(({ tag, attributes, text }) => {
        const node = ssrElement(tag, { ...attributes, [ownerAttribute]: id, children: text }, undefined, false);
        // Solid escapes attribute quotes and &, but not <. Keep user copy from
        // being mistaken for an SSR marker (e.g. <!--xs-->) before HTML parsing.
        if (tag === "meta" || tag === "link") node.t = "<" + node.t.slice(1).replaceAll("<", "&lt;");
        return node;
      }) as unknown as JSX.Element;
    });
    return null;
  }

  const head = document.head;
  // Claim only this instance's SSR nodes, leaving independent head owners alone.
  let nodes = Array.from(head.querySelectorAll<HTMLElement>(`[${ownerAttribute}]`))
    .filter(node => node.getAttribute(ownerAttribute) === id);
  for (const node of nodes) node.removeAttribute(ownerAttribute);
  onCleanup(() => nodes.forEach(node => node.remove()));

  createRenderEffect(() => {
    const tags = readTags(props);
    const next = tags.map(({ tag, attributes, text }, index) => {
      const current = nodes[index];
      const entries = Object.entries(attributes);
      // CSP hides the nonce content attribute on connected scripts. Compare its
      // IDL property so a matching SSR script survives hydration without churn.
      if (current?.localName === tag && current.textContent === (text ?? "") &&
          current.attributes.length === entries.length && entries.every(([key, value]) =>
            (key === "nonce" ? current.nonce : current.getAttribute(key)) === value)) return current;
      const desired = document.createElement(tag);
      for (const [key, value] of entries) desired.setAttribute(key, value);
      if (text !== undefined) desired.textContent = text;
      if (current) current.replaceWith(desired);
      else head.append(desired);
      return desired;
    });
    for (const node of nodes.slice(next.length)) node.remove();
    nodes = next;
  });
  return null;
}
