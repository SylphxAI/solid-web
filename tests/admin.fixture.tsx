import { createSignal, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { RevisionEditor, type RevisionSource } from '../src/admin';
import { Shell } from '../src/shell';
import '../src/shell.css';
import '../src/admin.css';

function source(value: string): RevisionSource<string> {
  const values = ['old', value];
  function read() { return {value: values.at(-1)!, revision: String(values.length), hash: 'config-' + values.length}; }
  return {
    async read() { return read(); },
    async history() {
      return { entries: values.map((value, i) => ({revision: String(i+1), actor:'Editor', restore:{ value }})) };
    },
    async publish(active, next) {
      if (next === 'denied') throw { status: 403 };
      if (next === 'conflict' || active.revision !== read().revision) throw { status: 409 };
      values.push(next);
      return read();
    },
    async rollback(active, target) {
      values.push(values[Number(target.revision)-1]);
      return read();
    },
  };
}
function App() {
  const [scope, setScope] = createSignal(source('first'));
  const [locked, lock] = createSignal(false);
  return <Shell brand="Operations" actions={<button onClick={() => setScope(source('second'))}>Switch</button>}>
    <Show when={!locked()} fallback="Locked">
      <RevisionEditor source={scope()} title="Settings" onDenied={() => lock(true)} requireReason
        fields={edit => <label>Name<input value={edit.value} onInput={e => edit.update(e.currentTarget.value)} /></label>}
        diff={(before, after) => before === after ? [] : [{field:'Name', before, after}]} />
    </Show>
  </Shell>;
}
render(App, document.getElementById('root')!);
