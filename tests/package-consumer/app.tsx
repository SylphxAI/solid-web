import { MetaProvider } from '@solidjs/meta';
import { createSignal, Show } from 'solid-js';
import { Seo } from '@sylphx/solid-web/seo';
import { createI18n } from '@sylphx/solid-web/locale';
import { Shell, Progressive } from '@sylphx/solid-web/shell';
import { RevisionEditor } from '@sylphx/solid-web/admin';
import { ConnectedConsentDock, ConsentDock, hasGlobalPrivacyControl, type ConsentDockChoice, type ConsentDockProps } from '@sylphx/solid-web/consent';

export function App() {
  const [connected, setConnected] = createSignal(true);
  const [open, setOpen] = createSignal(true);
  const [optionalOpen, setOptionalOpen] = createSignal(true);
  let opener!: HTMLButtonElement;
  let scope!: HTMLElement;
  let optionalScope!: HTMLDivElement;
  const { t } = createI18n({ en: { title: 'Fixture title' } });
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
      <Seo title={t('title')} origin="https://example.test" path="/fixture" description="Fixture description" />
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
      <Shell brand="Fixture" commands={[{id:'open',label:'Open',run:()=>setOpen(true)}]}>
        <Progressive>
          <RevisionEditor title="Admin" onDenied={() => {}} fields={() => null} diff={() => []} readOnly
            source={{read:async () => ({revision:'1',value:true}),history:async () => ({entries:[]}),
              publish:async () => { throw new Error('read only'); }}} />
        </Progressive>
      </Shell>
    </MetaProvider>
  );
}
