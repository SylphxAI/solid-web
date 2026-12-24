import {
  children, createEffect, createMemo, createSignal, createUniqueId, For, lazy,
  onCleanup, onMount, Show, Suspense, type Component, type JSX,
} from 'solid-js';

export interface Command {
  id: string;
  label: string;
  run: () => void;
}

export interface ShellLabels {
  skip: string;
  toggle: string;
  primary: string;
  commands: string;
  open: string;
  palette: string;
  search: string;
  close: string;
  hint: string;
  empty: string;
}

export interface ShellProps {
  labels?: Partial<ShellLabels>;
  brand: JSX.Element;
  commands?: readonly Command[];
  children: JSX.Element;
  nav?: JSX.Element;
  actions?: JSX.Element;
  theme?: 'light' | 'dark' | 'auto';
}

/** Import @sylphx/solid-web/shell.css once in the browser entry. */
export function Shell(props: ShellProps): JSX.Element {
  const id = createUniqueId();
  const nav = children(() => props.nav);
  const [expanded, setExpanded] = createSignal(false);
  let toggle!: HTMLButtonElement;
  let main!: HTMLElement;

  function closeNav(event: KeyboardEvent) {
    if (expanded() && event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      setExpanded(false);
      toggle.focus();
    }
  }

  return (
    <div class="sw-shell" data-theme={props.theme ?? 'auto'}>
      <a class="sw-skip" href={`#${id}-main`}>{props.labels?.skip ?? 'Skip to content'}</a>
      <header class="sw-bar">
        <Show when={nav()}>
          <button type="button" class="sw-button sw-menu" aria-label={props.labels?.toggle ?? 'Toggle navigation'}
            ref={toggle} aria-controls={`${id}-nav`} aria-expanded={expanded()}
            onClick={() => setExpanded(!expanded())} onKeyDown={closeNav}>
            <Icon path="M4 6h16M4 12h16M4 18h16" />
          </button>
        </Show>
        <div class="sw-brand">{props.brand}</div>
        <Show when={props.commands?.length}>
          <CommandPalette labels={props.labels} commands={props.commands!} />
        </Show>
        <div class="sw-actions">{props.actions}</div>
      </header>
      <div class="sw-layout">
        <Show when={nav()}>
          <nav id={`${id}-nav`} class="sw-nav" aria-label={props.labels?.primary ?? 'Primary'} data-expanded={expanded()}
            onKeyDown={closeNav} onClick={event => {
              if (expanded() && toggle.offsetWidth && (event.target as Element).closest('a[href]')) {
                setExpanded(false);
                main.focus({ preventScroll: true });
              }
            }}>
            {nav()}
          </nav>
        </Show>
        <main class="sw-main" ref={main} id={`${id}-main`} tabIndex={-1}>{props.children}</main>
      </div>
    </div>
  );
}

function Icon(props: { path: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"
      fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d={props.path} />
    </svg>
  );
}

function CommandPalette(props: { labels: ShellProps['labels']; commands: readonly Command[] }) {
  const id = createUniqueId();
  const [shortcut, setShortcut] = createSignal('Ctrl K');
  const [query, setQuery] = createSignal('');
  const [selectedId, select] = createSignal<string>();
  const [open, setOpen] = createSignal(false);
  let dialog!: HTMLDialogElement;
  let trigger!: HTMLButtonElement;
  let search!: HTMLInputElement;
  let dismiss!: HTMLButtonElement;
  let list!: HTMLUListElement;
  let previous: HTMLElement | undefined;

  const results = createMemo(() => {
    if (!open()) return [];
    const terms = query().toLowerCase().trim().split(/\s+/);
    return props.commands.filter(command => {
      const label = command.label.toLowerCase();
      return terms.every(term => label.includes(term));
    });
  });
  const index = createMemo(() => Math.max(0, results().findIndex(item => item.id === selectedId())));
  const optionId = (i: number) => `${id}-option-${i}`;

  function show() {
    if (dialog.open) return;
    const doc = dialog.ownerDocument;
    const focused = doc.activeElement;
    previous = focused instanceof HTMLElement && focused !== doc.body ? focused : trigger;
    setQuery('');
    select(undefined);
    setOpen(true);
    dialog.showModal();
    search.focus({ preventScroll: true });
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
    setOpen(false);
    const target = previous?.isConnected ? previous : trigger;
    if (target.isConnected) target.focus({ preventScroll: true });
    previous = undefined;
  }

  function run(command: Command) {
    if (!dialog.open) return;
    // Restore before invoking the host: commands may focus a new view or dialog.
    close();
    command.run();
  }

  onMount(() => {
    const view = dialog.ownerDocument.defaultView!;
    if (/Mac|iPhone|iPad/.test(view.navigator.platform)) setShortcut('⌘ K');
    const shortcutKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.shiftKey || event.altKey
          || event.ctrlKey === event.metaKey || event.key.toLowerCase() !== 'k') return;
      if (!dialog.open && dialog.ownerDocument.querySelector(':modal')) return;
      event.preventDefault();
      if (!event.repeat) dialog.open ? close() : show();
    };
    view.addEventListener('keydown', shortcutKey);
    onCleanup(() => {
      view.removeEventListener('keydown', shortcutKey);
      close();
    });
  });

  createEffect(() => {
    const active = index();
    if (open() && results().length) list.children[active]?.scrollIntoView({ block: 'nearest' });
  });

  function handleKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.key === 'Tab') {
      // There are two tab stops. Keep focus in the modal, including at the
      // browser chrome boundary; the active option stays a virtual descendant.
      event.preventDefault();
      (event.target === search ? dismiss : search).focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.target === search && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const items = results();
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!event.repeat && items.length) run(items[index()]);
      } else if (items.length && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        const step = event.key === 'ArrowUp' ? -1 : 1;
        select(items[(index() + step + items.length) % items.length].id);
      }
    }
  }

  return (
    <>
      <button type="button" ref={trigger} class="sw-button sw-trigger" aria-label={props.labels?.open ?? 'Open command palette'}
        aria-haspopup="dialog" aria-controls={id} aria-keyshortcuts="Control+K Meta+K" onClick={show}>
        <Icon path="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6" />
        <span>{props.labels?.commands ?? 'Commands'}</span><kbd>{shortcut()}</kbd>
      </button>
      <dialog id={id} ref={dialog} class="sw-palette" aria-label={props.labels?.palette ?? 'Command palette'}
        onKeyDown={handleKey} onCancel={event => { event.preventDefault(); close(); }}
        onClick={event => { if (event.target === dialog) close(); }}>
        <div class="sw-panel">
          <div class="sw-search">
            <input ref={search} role="combobox" aria-label={props.labels?.search ?? 'Search commands'} placeholder={props.labels?.search ?? 'Search commands…'}
              autocomplete="off" spellcheck={false} aria-autocomplete="list" aria-expanded={open()}
              aria-controls={`${id}-list`} aria-activedescendant={results().length ? optionId(index()) : undefined}
              value={query()} onInput={event => { setQuery(event.currentTarget.value); select(undefined); }} />
            <button type="button" ref={dismiss} class="sw-button" aria-label={props.labels?.close ?? 'Close command palette'} onClick={close}>Esc</button>
          </div>
          <ul role="listbox" ref={list} id={`${id}-list`} aria-label={props.labels?.commands ?? 'Commands'}>
            <For each={results()}>{(command, i) => (
              <li role="option" id={optionId(i())} aria-selected={index() === i()}
                onClick={() => run(command)}>
                <span>{command.label}</span>
                <Icon path="M20 5v10H4m5-5-5 5 5 5" />
              </li>
            )}</For>
          </ul>
          <div class="sw-hints" role="status">
            {results().length ? props.labels?.hint ?? '↑ ↓ to navigate · Enter to run' : props.labels?.empty ?? 'No matching commands'}
          </div>
        </div>
      </dialog>
    </>
  );
}

export interface SkeletonProps {
  size?: 'row' | 'panel' | 'page';
  label?: string;
}

export function Skeleton(props: SkeletonProps): JSX.Element {
  return (
    <div class="sw-skeleton" data-size={props.size ?? 'panel'} role="status" aria-label={props.label ?? 'Loading'}>
      <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
    </div>
  );
}

export type ProgressiveProps = SkeletonProps & {
  fallback?: JSX.Element;
} & (
  | { load: () => Promise<{ default: Component }>; children?: never }
  | { children: JSX.Element; load?: never }
);

/** Keep one stable slot for both pending and resolved content. */
export function Progressive(props: ProgressiveProps): JSX.Element {
  return (
    <div class="sw-progressive" data-size={props.size ?? 'panel'}>
      <Suspense fallback={props.fallback ?? <Skeleton size={props.size} label={props.label} />}>
        <div class="sw-ready">
          <Show when={props.load} keyed fallback={props.children}>
            {load => {
              const View = lazy(load);
              return <View />;
            }}
          </Show>
        </div>
      </Suspense>
    </div>
  );
}

export interface ToastProps {
  message: string;
  tone?: 'info' | 'success' | 'danger';
  dismissLabel?: string;
  onDismiss: () => void;
}

/** Keep mounted and set message to an empty string when dismissed. */
export function Toast(props: ToastProps): JSX.Element {
  return (
    <div class="sw-toast" data-tone={props.tone ?? 'info'}>
      <div role="status" aria-atomic="true">{props.message}</div>
      <Show when={props.message}>
        <button class="sw-button" type="button" aria-label={props.dismissLabel ?? 'Dismiss notification'} onClick={() => props.onDismiss()}>
          <Icon path="M6 6l12 12M6 18 18 6" />
        </button>
      </Show>
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description?: JSX.Element;
  action?: JSX.Element;
}

export function EmptyState(props: EmptyStateProps): JSX.Element {
  return (
    <div class="sw-empty">
      <Icon path="M3 13l4-9h10l4 9v7H3v-7Zm0 0h6l1 3h4l1-3h6" />
      <h2>{props.title}</h2>
      <div>{props.description}</div>
      <div>{props.action}</div>
    </div>
  );
}
