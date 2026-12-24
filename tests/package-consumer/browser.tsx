import '@sylphx/solid-web/shell.css';
import '@sylphx/solid-web/admin.css';
import { hydrate } from 'solid-js/web';
import '@sylphx/solid-web/consent.css';
import { App } from './app';

const root = document.getElementById('app')!;
const opener = root.querySelector('main > button');
const afterOptional = root.querySelector('aside');
if (!opener || !afterOptional) throw new Error('SSR fixtures missing');
hydrate(() => <App />, root);
if (root.querySelector('main > button') !== opener || root.querySelector('aside') !== afterOptional) {
  throw new Error('Hydration replaced SSR fixtures');
}
