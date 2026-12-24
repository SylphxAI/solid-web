import { createSignal, Show, type Component } from 'solid-js';
import { render } from 'solid-js/web';
import { EmptyState, Progressive, Shell, Toast, type Command } from '../src/shell';

function Workspace() {
  const [message, notify] = createSignal('');
  const [active, setActive] = createSignal(true);
  const [theme, setTheme] = createSignal<'auto' | 'light' | 'dark'>('auto');
  let editor!: HTMLInputElement;
  let finish!: () => void;
  const load = () => new Promise<{ default: Component }>(resolve => {
    finish = () => resolve({ default: () => <p>Loaded activity</p> });
  });
  const commands: Command[] = [
    { id: 'editor', label: 'Edit project', run: () => editor.focus() },
    { id: 'save', label: 'Save project', run: () => notify('Project saved') },
    ...Array.from({ length: 18 }, (_, i) => ({
      id: `env-${i}`, label: `View environment ${i + 1}`, run: () => notify(`Opened ${i + 1}`),
    })),
  ];
  return (
    <Show when={active()} fallback={<p>Signed out</p>}>
      <Shell theme={theme()} commands={commands} brand="Studio / Web / Production"
        nav={<><a href="#home" aria-current="page">Overview</a><a href="#activity">Aktivitätsbenachrichtigungseinstellungen</a></>}
        actions={<button class="sw-button" onClick={() => setTheme(theme() === 'light' ? 'dark' : 'light')}>Theme</button>}>
        <h1 id="home">Overview</h1>
        <label>Project <input ref={editor} /></label>
        <EmptyState title="No releases" description="Publish the first release to see it here."
          action={<button class="sw-button" data-primary onClick={() => notify('Changes saved')}>Save changes</button>} />
        <h2 id="activity">Recent activity</h2>
        <Progressive load={load} label="Loading activity" />
        <button class="sw-button" onClick={() => finish()}>Resolve activity</button>
        <button class="sw-button" onClick={() => setActive(false)}>Sign out</button>
        <Toast tone="success" message={message()} onDismiss={() => notify('')} />
      </Shell>
    </Show>
  );
}

render(() => <Workspace />, document.getElementById('fixture')!);
