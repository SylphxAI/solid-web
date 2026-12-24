import { MetaProvider } from '@solidjs/meta';
import { createSignal, Show } from 'solid-js';
import { PageMeta, type PageMetaProps } from '@sylphx/solid-web/meta';
import { ConnectedConsentDock, ConsentDock, hasGlobalPrivacyControl, type ConsentDockChoice, type ConsentDockProps } from '@sylphx/solid-web/consent';

export function App() {
  const [connected, setConnected] = createSignal(true);
  const [open, setOpen] = createSignal(true);
  const [optionalOpen, setOptionalOpen] = createSignal(true);
  let opener!: HTMLButtonElement;
  let scope!: HTMLElement;
  let optionalScope!: HTMLDivElement;
  const meta: PageMetaProps = {
    title: 'Fixture title',
    meta: [{ name: 'description', content: 'Fixture description' }],
    links: [{ rel: 'canonical', href: 'https://example.test/fixture' }],
  };
  const choices: readonly ConsentDockChoice[] = [
    { label: 'Reject', onSelect: () => setOpen(false) },
    { label: 'Analytics', onSelect: () => setOpen(false) },
    { label: 'Accept', onSelect: () => setOpen(false) },
  ];
  const consent: ConsentDockProps = {
    get open() { return open(); },
    label: 'Choice',
    choices,
    onEscape: () => setOpen(false),
    returnFocusTo: () => opener,
    clearanceScope: () => scope,
  };
  return (
    <MetaProvider>
      <PageMeta {...meta} />
      <main ref={scope}>
        <button ref={opener} onClick={() => setOpen(true)}>Open choices</button>
        <div ref={optionalScope}>
          <ConsentDock open={optionalOpen()} suppressOnGpc label="Optional choice"
            returnFocusTo={() => opener} clearanceScope={() => optionalScope}
            acceptLabel="Allow optional" onAccept={() => setOptionalOpen(false)}
            rejectLabel="Decline optional" onReject={() => setOptionalOpen(false)} />
        </div>
        <button type="button" onClick={event => { event.currentTarget.textContent = String(hasGlobalPrivacyControl()); }}>Read signal</button>
        <button type="button" onClick={() => setConnected(!connected())}>Toggle connected</button>
        <Show when={connected()}><ConnectedConsentDock /></Show>
        <aside>After optional dock</aside>
        <ConsentDock {...consent} />
      </main>
    </MetaProvider>
  );
}
