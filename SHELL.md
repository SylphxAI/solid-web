# Application shell

```tsx
import { Shell, Progressive, Skeleton, Toast, EmptyState, type Command } from '@sylphx/solid-web/shell';
import '@sylphx/solid-web/shell.css'; // browser entry only
```

Mount one shell per application. Supply the active scope in `brand`, links in `nav`, account or context controls in `actions`, and page content (including an `h1`) as children. The shell supplies the skip link and `header`, `nav` and `main` landmarks. Omit `nav` for a single column; the sidebar otherwise becomes an in-flow disclosure on narrow screens. Escape within the disclosure closes it and returns focus to its toggle.

```tsx
import { createSignal, ErrorBoundary } from 'solid-js';

function Workspace() {
  const [notice, setNotice] = createSignal('');
  const commands: readonly Command[] = [
    { id: 'projects', label: 'View projects', run: () => location.assign('/projects') },
    { id: 'refresh', label: 'Refresh activity', run: () => setNotice('Refresh requested') },
  ];
  return (
    <Shell brand="Studio / Web / Production" theme="auto" commands={commands}
      nav={<><a href="/" aria-current="page">Overview</a><a href="/projects">Projects</a></>}
      actions={<a class="sw-button" href="/settings">Settings</a>}>
      <h1>Overview</h1>
      <ErrorBoundary fallback={<p role="alert">Activity unavailable. Reload to try again.</p>}>
        <Progressive load={() => import('./Activity')} label="Loading activity" />
      </ErrorBoundary>
      <Toast message={notice()} onDismiss={() => setNotice('')} />
    </Shell>
  );
}
```

Translate built-in controls with `labels` (`Partial<ShellLabels>`). Supply `skip`, `toggle`, `primary`, `commands`, `open`, `palette`, `search`, `close`, `hint` and `empty` from the same locale as the server-rendered page. Missing entries fall back to English. Supply `label` on pending content and `dismissLabel` on `Toast` for localized assistive text.

## Commands

`commands?: readonly Command[]` takes unique, stable `id` strings, plain text `label` strings and `run: () => void`. Pass only actions available in the current scope. An empty or omitted list registers no shortcut and renders no trigger. The shell neither fetches commands nor performs authorization, confirmation, routing or persistence. Handle errors from asynchronous actions in the host.

- Click **Commands** or press **⌘K** / **Ctrl+K** to open and focus the search field. The shortcut also closes the palette. The listener respects consumed events, IME composition and other native modals, and is removed on disposal.
- Filtering matches all space-separated terms anywhere in the label, ignoring case. **↑/↓** wrap; **Enter** or a click runs the selected command. No matches means no action.
- The native modal keeps the rest of the app inert. **Tab** and **Shift+Tab** cycle between the combobox and close button. **Escape**, backdrop click and close return focus to the previous control. Commands run *after* restoration, so a command can explicitly move focus into its destination.

## Loading and feedback

- `<Skeleton size="row" label="Loading projects" />` is a static, immediately visible loading status. `size` is `row`, `panel` (default) or `page`, reserving the row minimum, 12rem or 24rem respectively. Set `--sw-reserve` on the surrounding section to the expected block size when these presets do not match.
- `Progressive` accepts **either** `load` (a promise factory for a module with a default, no-required-props Solid component) **or** children that suspend in Solid, e.g. `<Progressive size="page"><Reports /></Progressive>`. A lazy import starts on render, not on viewport intersection. `fallback` overrides the skeleton; `size` and `label` configure the default skeleton. The same minimum size remains after resolution. Taller content can grow; choose an accurate reserve. Wrap fallible loads in an `ErrorBoundary` and keep navigation outside loading boundaries.
- Keep `Toast` mounted to preserve its polite live region. Set `message` to a nonempty string to show it, and clear the message in `onDismiss`. `tone` is `info` (default), `success` or `danger`. The host controls lifetime and queuing. Describe the outcome in text; do not rely on color or a toast alone for errors that need action. Set `--sw-toast-offset` to clear fixed bottom controls.
- `<EmptyState title="No projects" description="Create a project to begin." action={<a class="sw-button" data-primary href="/new">Create project</a>} />` supplies an `h2`, optional explanatory content and an optional next action. Use it for a confirmed empty result, not a pending or failed request.

## CSS contract

All rules live under `.sw-shell`. Use its inherited semantic aliases for the host's UI:

| Role | CSS variables |
| --- | --- |
| Page, card, quiet fill | `--sw-bg`, `--sw-surface`, `--sw-raised` |
| Content, secondary copy | `--sw-text`, `--sw-muted` |
| Primary button fill / text | `--sw-action`, `--sw-on-action` |
| Link, soft selection fill, focus | `--sw-accent`, `--sw-selected`, `--sw-focus` |
| Labelled outcomes | `--sw-success`, `--sw-danger` |
| Control edge, decorative divider, width | `--sw-border`, `--sw-line`, `--sw-hairline` |
| Spacing (4/8/12/16/24), radius | `--sw-tight`, `--sw-gap`, `--sw-inset`, `--sw-pad`, `--sw-group`, `--sw-radius` |
| Minimum sizes | `--sw-control`, `--sw-row`, `--sw-touch`, `--sw-ring` |
| Type sizes, mono family | `--sw-caption`, `--sw-label`, `--sw-body`, `--sw-mono` |

Use `.sw-button` for neutral controls and `.sw-button[data-primary]` for the one primary action. Set `aria-current="page"` on the active nav link. The host owns the document margin reset, fonts and initial theme.

Load the stylesheet once, separately from the JS entry. It does not reset `body` or load fonts. `theme="auto"` (default) tracks the system through `color-scheme`; `light` and `dark` override it without browser reads during SSR. Use matching server/client props when hydrating. The stylesheet expects modern browsers with `light-dark()`, `color-mix()`, `:has()` and native modal dialogs.

The aliases consume the semantic roles from `sylphx/web/src/design/tokens.css` when inherited (for example `--tse-color-canvas`, `--tse-color-text`, `--tse-color-focus`, `--tse-gap-block`); otherwise they use local defaults. No global tokens are written. Pass light base tokens; the shell derives dark surfaces and contrast colors. For application overrides, set `--sw-*` on `.sw-shell` after the import. Keep `--sw-line` decorative and use `--sw-border` for controls. Recheck both schemes after customizations (4.5:1 text, 3:1 control boundaries).

Use native controls with accessible names and visible focus. The shell sets a 2px minimum focus ring and offset, and raises control and row minimums to at least 48px for touch or small screens. Apply the same hit area to host-supplied custom controls and checkbox/radio labels. Motion is limited to 120ms press feedback and 180ms entry, using transform/opacity only and omitted for reduced motion.
