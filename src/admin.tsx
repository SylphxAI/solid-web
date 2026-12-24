import { createMemo, createSignal, For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { Skeleton, Toast } from './shell.js';

export interface Snapshot<T> {
  revision: string;
  value: T;
  /** Authoritative ruleset digest from the service, not a local checksum. */
  hash?: string;
}
export interface Change { field: string; before: unknown; after: unknown }
export interface AuditEntry<T> {
  revision: string;
  actor: string;
  detail?: string;
  time?: string;
  changes?: readonly Change[];
  /** Only include for revisions the backend can still restore to this resource. */
  restore?: { value: T };
}
export interface RevisionSource<T> {
  read(): Promise<Snapshot<T>>;
  history(active: Snapshot<T>, cursor?: string): Promise<{ entries: readonly AuditEntry<T>[]; next?: string }>;
  publish(active: Snapshot<T>, draft: T, reason: string): Promise<Snapshot<T>>;
  rollback?(active: Snapshot<T>, target: AuditEntry<T>, reason: string): Promise<Snapshot<T>>;
}
export interface RevisionEditorProps<T> {
  /** Stable adapter per principal, scope and resource. Changing it disposes all state. */
  source: RevisionSource<T>;
  title: string;
  fields: (editor: { readonly value: T; update(next: T): void }) => JSX.Element;
  diff: (before: T, after: T) => readonly Change[];
  validate?: (draft: T) => string | undefined;
  requireReason?: boolean;
  readOnly?: boolean;
  onDenied: () => void;
  /** Optional non-secret live notification (e.g. service ruleset etag). */
  liveHash?: string;
}

function display(value: unknown) {
  return typeof value === 'string' ? value : JSON.stringify(value) ?? '—';
}
function Comparison(p: { rows: readonly Change[] }) {
  return <table class="sw-comparison">
    <thead><tr><th>Setting</th><th>Before</th><th>After</th></tr></thead>
    <tbody><For each={p.rows}>{row => <tr>
      <th scope="row">{row.field}</th><td>{display(row.before)}</td><td>{display(row.after)}</td>
    </tr>}</For></tbody>
  </table>;
}

export function RevisionEditor<T>(props: RevisionEditorProps<T>) {
  return <Show when={props.source} keyed>{source => <Session {...props} source={source} />}</Show>;
}

function Session<T>(p: RevisionEditorProps<T>) {
  const api = p.source;
  const [active, setActive] = createSignal<Snapshot<T>>();
  const [draft, setDraft] = createSignal<T>();
  const [reason, setReason] = createSignal('');
  const [entries, setEntries] = createSignal<readonly AuditEntry<T>[]>([]);
  const [cursor, setCursor] = createSignal<string>();
  const [restore, setRestore] = createSignal<AuditEntry<T>>();
  const [busy, setBusy] = createSignal(false);
  const [conflict, setConflict] = createSignal(false);
  const [notice, setNotice] = createSignal('');
  const [error, setError] = createSignal('');
  const [auditError, setAuditError] = createSignal(false);
  let disposed = false;
  onCleanup(() => { disposed = true; });
  const stale = () => conflict() || !!(active()?.hash && p.liveHash && p.liveHash !== active()?.hash);
  const blocked = () => busy() || stale() || p.readOnly;
  const value = () => draft() as T;
  const proposed = () => restore()?.restore ? restore()!.restore!.value : value();
  const changes = createMemo(() => active() ? p.diff(active()!.value, proposed()) : []);
  const problem = () => p.validate?.(proposed());
  const invalid = () => !changes().length || !!problem() || (p.requireReason && !reason().trim());
  const editor = {
    get value() { return value(); },
    update(next: T) {
      if (blocked() || restore()) return;
      setNotice('');
      setDraft(() => next);
    },
  };
  function fail(e: unknown, stage: 'read' | 'write' | 'audit') {
    if (disposed) return;
    const status = typeof e === 'number' ? e : (e as {status?: number} | null)?.status;
    if (status === 401 || status === 403) {
      setActive(undefined);
      setEntries([]);
      setDraft(undefined);
      setReason('');
      setRestore(undefined);
      setError('Access denied. Check your permissions.');
      p.onDenied();
    } else if (stage === 'audit') setAuditError(true);
    else if (stage === 'write' && (status === 400 || status === 422)) {
      setError('Invalid settings. Check the values and try again.');
    } else {
      setConflict(true);
      setError(status === 409 || status === 412 ? 'Another update was published first.' :
        'Could not verify the active revision. Reload to check the latest state.');
    }
  }
  async function history() {
    setAuditError(false);
    try {
      const page = await api.history(active()!, cursor());
      if (disposed) return;
      setEntries(rows => [...rows, ...page.entries]);
      setCursor(page.next);
    } catch (e) { fail(e, 'audit'); }
  }
  async function more() {
    if (busy() || disposed) return;
    setBusy(true);
    try { await history(); } finally { setBusy(false); }
  }
  async function run(write = false) {
    if (busy() || disposed || (write && (blocked() || !active() || invalid()))) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const target = restore();
      const next = !write ? await api.read() : target ?
        await api.rollback!(active()!, target, reason().trim()) :
        await api.publish(active()!, value(), reason().trim());
      if (disposed) return;
      if (!next.revision) throw new Error('Missing revision');
      setDraft(() => next.value);
      setRestore(undefined);
      setActive(next);
      setReason('');
      setConflict(false);
      setEntries([]);
      setCursor(undefined);
      if (write) setNotice(`Published revision ${next.revision}${target ? ` from revision ${target.revision}` : ''}.`);
      await history();
    } catch (e) { fail(e, write ? 'write' : 'read'); }
    finally { setBusy(false); }
  }
  onMount(() => void run());
  let review!: HTMLElement;
  return <section class="sw-admin" aria-label={p.title}>
    <header class="sw-admin-line">
      <div><h2>{p.title}</h2>
        <Show when={active()}>{head => <>
          <strong>Live · Revision {head().revision}</strong>
          <Show when={head().hash}><p>Config hash <code>{head().hash}</code></p></Show>
        </>}</Show>
      </div>
      <button class="sw-button" type="button" disabled={busy()} onClick={() => void run()}>
        Reload latest{changes().length || reason() ? ' & discard edits' : ''}
      </button>
    </header>
    <Toast message={notice()} tone="success" onDismiss={() => setNotice('')} />
    <Show when={error()}><p role="alert">{error()}</p></Show>
    <Show when={active()} fallback={!error() && <Skeleton size="page" label="Loading configuration" />}>
      <Show when={stale()}><p role="alert">This view is stale. Reload before publishing.</p></Show>
      <Show when={p.readOnly}><p>Read only</p></Show>
      <div class="sw-admin-grid">
        <form onSubmit={event => { event.preventDefault(); void run(true); }}>
          <fieldset disabled={blocked() || !!restore()}>{p.fields(editor)}</fieldset>
          <section class="sw-admin-card" ref={review} tabindex="-1">
            <h3>{restore() ? `Restore revision ${restore()!.revision}` : 'Review changes'}</h3>
            <Show when={changes().length} fallback={<p>No unpublished changes.</p>}><Comparison rows={changes()} /></Show>
            <Show when={!p.readOnly}>
              <Show when={p.requireReason}><label>Reason for change
                <input required disabled={blocked()} value={reason()} onInput={e => setReason(e.currentTarget.value)} />
              </label></Show>
              <Show when={problem()}><p role="alert">{problem()}</p></Show>
              <div class="sw-admin-line">
                <button class="sw-button" data-primary type="submit" disabled={blocked() || invalid()}>
                  {restore() ? 'Confirm restore' : 'Publish changes'}
                </button>
                <Show when={restore()}><button class="sw-button" type="button" disabled={busy()}
                  onClick={() => setRestore(undefined)}>Cancel restore</button></Show>
              </div>
            </Show>
          </section>
        </form>
        <section class="sw-admin-card">
          <h3>Audit history</h3>
          <For each={entries()}>{row => <details>
            <summary>Revision {row.revision} · {row.actor}</summary>
            <Show when={row.time}><time>{row.time}</time></Show>
            <Show when={row.detail}><p>{row.detail}</p></Show>
            <Show when={row.changes?.length}><Comparison rows={row.changes!} /></Show>
            <Show when={api.rollback && row.restore && !p.readOnly && row.revision !== active()?.revision}>
              <button class="sw-button" type="button" disabled={blocked()} onClick={() => {
                setRestore(row);
                review.focus();
              }}>Review restore of revision {row.revision}</button>
            </Show>
          </details>}</For>
          <Show when={auditError()}><p role="alert">Audit history unavailable.</p></Show>
          <Show when={!busy() && !auditError() && !entries().length}><p>No recorded changes.</p></Show>
          <Show when={cursor() || auditError()}><button class="sw-button" type="button" disabled={busy()}
            onClick={() => void more()}>{auditError() ? 'Retry history' : 'Load more'}</button></Show>
        </section>
      </div>
    </Show>
  </section>;
}
