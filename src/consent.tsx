import { mountConsent } from "@sylphx/sdk/consent";
import { createEffect, createSignal, For, onCleanup, onMount, Show, type JSX } from "solid-js";
import { isServer } from "solid-js/web";

export type ConnectedConsentDockProps = NonNullable<Parameters<typeof mountConsent>[0]>;

/** Mount the Platform preference center once for the lifetime of this Solid owner. */
export function ConnectedConsentDock(props: ConnectedConsentDockProps = {}) {
  onMount(() => onCleanup(mountConsent(props)));
  return null;
}

const space = "--consent-dock-space";
type Target = () => HTMLElement | null | undefined;

export interface ConsentDockChoice {
  /** Optional DOM id for the native button. */
  id?: string;
  /** Text or non-interactive content for the button. */
  label: JSX.Element;
  onSelect: () => void;
  emphasis?: "primary" | "secondary" | "subtle";
}

export type ConsentDockProps = {
  open: boolean;
  /** Request focus on this opening (or on a false → true change while open). */
  focusOnOpen?: boolean;
  /** Resolved after close if focus was in the dock or a dock action closed it. */
  returnFocusTo: Target;
  /** Stable caller-owned element; use one open dock per scope. */
  clearanceScope: Target;
  /** Accessible name of the nonmodal region. */
  label: string;
  children?: JSX.Element;
  /** Wait for the browser and hide the dock if it signals GPC. Defaults to false. */
  suppressOnGpc?: boolean;
  /** Called on an unmodified, uncanceled Escape while open. The host decides whether to close. */
  onEscape?: () => void;
  choices?: readonly ConsentDockChoice[];
} & ({
  choices: readonly ConsentDockChoice[];
} | {
  /** Use text or non-interactive nodes in the two native buttons. */
  acceptLabel: JSX.Element;
  rejectLabel: JSX.Element;
  onAccept: () => void;
  onReject: () => void;
});

/** True only when the browser explicitly signals Global Privacy Control. */
export function hasGlobalPrivacyControl(): boolean {
  return !isServer && typeof navigator !== "undefined"
    && (navigator as { globalPrivacyControl?: unknown }).globalPrivacyControl === true;
}

/**
 * Import `@sylphx/solid-web/consent.css` in the browser's stylesheet graph.
 * On the clearance scope, reserve `var(--consent-dock-space, 0px)` in padding
 * and scroll-padding, adding independent offsets with `calc()`. The measured
 * border box includes the dock's safe-area padding; it excludes any caller-set
 * `--consent-dock-bottom` (e.g. a separate fixed bar beneath the dock).
 * Mount outside transformed/contained ancestors that locally fix-position it.
 * The caller decides when to close and how to persist any decision.
 */
export function ConsentDock(props: ConsentDockProps): JSX.Element {
  // Keep opt-in docks out of SSR and the first hydration pass: the server cannot
  // know GPC, and a suppressed dock should never flash or take focus.
  const [clientReady, setClientReady] = createSignal(false);
  onMount(() => setClientReady(true));

  function OpenDock() {
    let dock!: HTMLElement;
    let focusAtAction: Element | null = null;

    function choices(): readonly ConsentDockChoice[] {
      if (!("onAccept" in props)) return props.choices;
      const legacy = props;
      return props.choices ?? [
        { get label() { return legacy.acceptLabel; }, onSelect: () => legacy.onAccept() },
        { get label() { return legacy.rejectLabel; }, onSelect: () => legacy.onReject() },
      ];
    }

    createEffect(() => {
      const scope = props.clearanceScope();
      if (!scope) return;
      const style = scope.style;
      const value = style.getPropertyValue(space);
      const priority = style.getPropertyPriority(space);
      let written = "";
      const measure = () => {
        const height = dock.getBoundingClientRect().height + "px";
        if (height !== written) {
          style.setProperty(space, height);
          written = height;
        }
      };
      measure();
      const Observer = dock.ownerDocument.defaultView?.ResizeObserver;
      const observer = Observer && new Observer(measure);
      observer?.observe(dock, { box: "border-box" });
      onCleanup(() => {
        observer?.disconnect();
        if (style.getPropertyValue(space) !== written || style.getPropertyPriority(space)) return;
        if (value) style.setProperty(space, value, priority);
        else style.removeProperty(space);
      });
    });

    createEffect(() => {
      if (props.focusOnOpen) dock.focus({ preventScroll: true });
    });

    createEffect(() => {
      const escape = props.onEscape;
      if (!escape) return;
      const view = dock.ownerDocument.defaultView;
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== "Escape" || event.defaultPrevented
            || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        act(escape);
      };
      // Listen after document-level delegated handlers so they can consume Escape.
      view?.addEventListener("keydown", onKeyDown);
      onCleanup(() => view?.removeEventListener("keydown", onKeyDown));
    });

    onCleanup(() => {
      if (!dock) return; // Solid SSR disposes owners without setting DOM refs.
      const doc = dock.ownerDocument;
      const before = doc.activeElement;
      if (!dock.contains(before) && before !== focusAtAction) return;
      queueMicrotask(() => {
        // Do not override a new focus move made during the same update.
        if (doc.activeElement !== before && doc.activeElement !== doc.body) return;
        const target = props.returnFocusTo();
        if (target?.isConnected) target.focus({ preventScroll: true });
      });
    });

    function act(callback: () => void) {
      // Escape and touch activation can close the dock without moving focus into it.
      focusAtAction = dock.ownerDocument.activeElement;
      callback();
    }

    return (
      <section ref={dock} class="consent-dock" aria-label={props.label} tabIndex={-1}>
        <div class="consent-dock__layout">
          <div class="consent-dock__content">{props.children}</div>
          <div class="consent-dock__choices">
            <For each={choices()}>{choice => (
              <button type="button" id={choice.id} data-emphasis={choice.emphasis}
                onClick={() => act(choice.onSelect)}>{choice.label}</button>
            )}</For>
          </div>
        </div>
      </section>
    );
  }

  return <Show when={props.open && (!props.suppressOnGpc || (clientReady() && !hasGlobalPrivacyControl()))}>
    <OpenDock />
  </Show>;
}
