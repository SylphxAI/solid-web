import { createSignal, Show } from "solid-js";
import { render } from "solid-js/web";
import { ConsentDock, hasGlobalPrivacyControl, type ConsentDockChoice } from "../src/consent";

const params = new URLSearchParams(location.search);

const mount = document.querySelector<HTMLElement>("#fixture")!;
const dispose = render(() => {
  const [open, setOpen] = createSignal(!params.has("closed"));
  const [mounted, setMounted] = createSignal(true);
  const [requestFocus, setRequestFocus] = createSignal(params.has("focus"));
  const [suppressOnGpc, setSuppressOnGpc] = createSignal(params.has("suppress") ? true : undefined);
  const [expanded, setExpanded] = createSignal(false);
  const [result, setResult] = createSignal("Undecided");
  let scope!: HTMLDivElement;
  let settings!: HTMLButtonElement;
  const choose = (choice: string) => {
    setResult(choice);
    setOpen(false);
  };
  const choices: readonly ConsentDockChoice[] = [
    { id: "reject", label: "Reject", onSelect: () => choose("Rejected"), emphasis: "subtle" },
    { label: "Analytics", onSelect: () => choose("Analytics only"), emphasis: "secondary" },
    { label: <span>Analytics &amp; Ads</span>, onSelect: () => choose("Analytics and ads"), emphasis: "primary" },
  ];
  const cancelEscape = (event: KeyboardEvent) => {
    if (params.has("cancel-escape") && event.key === "Escape") event.preventDefault();
  };
  return <>
    <div ref={scope} id="scope">
      <button ref={settings} type="button" onClick={() => { setRequestFocus(true); setOpen(true); }}>Open choices</button>
      <button type="button" onClick={() => setExpanded(value => !value)}>Expand text</button>
      <button type="button" onClick={() => setMounted(false)}>Unmount dock</button>
      <output aria-label="Result">{result()}</output>
      <Show when={params.has("gpc")}><output aria-label="GPC signal">{String(hasGlobalPrivacyControl())}</output></Show>
      <Show when={params.has("toggle-suppression")}>
        <button type="button" onClick={() => setSuppressOnGpc(value => !value)}>Toggle suppression</button>
      </Show>
      <div class="fixture-spacer" />
      <button type="button">Last page action</button>
    </div>
    <footer class="fixture-tabs">Independent tab bar</footer>
    <Show when={mounted()}>
      <ConsentDock open={open()} focusOnOpen={requestFocus()} returnFocusTo={() => settings}
        choices={params.has("multi") ? choices : undefined} suppressOnGpc={suppressOnGpc()}
        onEscape={params.has("escape") ? () => choose("Dismissed") : undefined}
        clearanceScope={() => scope} label="Available choices"
        acceptLabel={<span>Accept option</span>} rejectLabel={<span>Reject option</span>}
        onAccept={() => choose("Accepted")} onReject={() => choose("Rejected")}>
        <p>Example message. <a href="#fixture" onKeyDown={cancelEscape}>Read details</a></p>
        <Show when={expanded()}><p class="fixture-extra">Synthetic expanded details.</p></Show>
      </ConsentDock>
    </Show>
    <button type="button" class="fixture-after">After choices</button>
  </>;
}, mount);
window.addEventListener("pagehide", dispose, { once: true });
