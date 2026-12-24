# Solid Web

SolidJS 1.9 application primitives: [Shell, commands and loading](SHELL.md) · [Configuration editor](ADMIN.md) · [SEO, sitemap and locale](SEO.md). Import only the subpaths you use.

## Connected consent

```tsx
import { ConnectedConsentDock } from '@sylphx/solid-web/consent';

// Inside your root layout, once:
<ConnectedConsentDock />
```

The Platform SDK mounts its accessible dock and preference center in `document.body` after hydration and removes them on unmount. It owns styling, key resolution, Global Privacy Control suppression, choices and ledger updates. No stylesheet import, local store, or sign-in UI is needed. The SDK can use a `sylphx-publishable-key` meta tag, a recognized first-party host or a verified portal default. For an explicit integration, pass SDK options as props, e.g. `<ConnectedConsentDock publishableKey={publicKey} sessionToken={getSessionToken} />`. Supply a callback for the current session, not a token string. Never send a secret key to the browser.

## Keel web titles

```sh
npm install keel-consent-provider@npm:@sylphx/solid-web@0.4.0
```

Install in the title root and commit the manifest and lockfile. With Keel's web consent provider support, `keel pack` automatically ships the SDK on each site page and canvas shell, except in ephemeral packs. Don't also mount the Solid component. The provider reads the same runtime key metadata or host defaults as above, and feeds the SDK's effective analytics choice to Keel's optional analytics bridge. Neither a custom script nor a second consent store is necessary.

## Controlled components

```tsx
import { PageMeta } from '@sylphx/solid-web/meta';
import { ConsentDock, hasGlobalPrivacyControl, type ConsentDockChoice } from '@sylphx/solid-web/consent';
import '@sylphx/solid-web/consent.css'; // browser stylesheet entry only
```

The ESM subpaths ship browser and Node SSR builds and TypeScript declarations. Keep one SolidJS 1.9 runtime shared by the host and components. `PageMeta` needs no provider; it can coexist with `@solidjs/meta` 0.29.4 in a host app. Do not have two components manage the same head tags. Include the consent stylesheet through your host's browser build or stylesheet pipeline, not a native Node import.

`PageMeta` takes a `title`, `meta` descriptors (`name` or `property` with `content`), and `links` (`rel`, `href`, and optional `hreflang`). Pass absolute canonical and alternate URLs from the host when needed.

`ConsentDock` takes controlled `open` state and an accessible `label`. Pass `choices` as an ordered array of `{ label, onSelect, id?, emphasis? }` (e.g. Reject, Analytics, Analytics & Ads). Labels should be text or non-interactive content. `emphasis` can be `primary`, `secondary` (the default style), or `subtle`. If `choices` is omitted, use `acceptLabel`, `rejectLabel`, `onAccept`, and `onReject` for two equally styled buttons.

Use `focusOnOpen` to focus the dock on open or when that prop changes from false to true while open. Optional `onEscape` handles an unmodified, uncanceled Escape while open without trapping focus. The host closes the dock by setting `open` to false; pass `returnFocusTo` to restore focus after a choice or Escape closes it.

`hasGlobalPrivacyControl()` is true only for the browser signal `navigator.globalPrivacyControl === true`; it returns false on the server. With `suppressOnGpc`, the dock waits for the browser to mount and stays hidden without reserving space if the signal is true. Without this option the dock ignores the signal. Neither API writes storage or applies a consent decision.

Use one dock per `clearanceScope`. Consume `--consent-dock-space` in padding and scroll-padding on that scope or its descendants. To compose it with an independent offset, use `calc(var(--consent-dock-space, 0px) + var(--independent-offset, 0px))`.

## Verify from source

Requires Node.js 22.12+ and Chromium. Run `npm ci --ignore-scripts`, then `npx playwright install chromium` (or set `CHROMIUM_PATH` to an existing Chromium on a machine with its system dependencies). Run `npm run verify` to build both targets, check the declarations and exercise source and separately installed tarball consumers, including SSR and browser hydration.

## License and releases

The source and package are [MIT licensed](LICENSE). Verification runs on pull requests, merge groups, pushes to `main`, and manual dispatches; none of these events can publish. The separate release workflow accepts an explicit dispatch for the exact checked commit on protected `main`. It tests the packed artifact, then verifies its digest before publishing those same bytes with npm OIDC. It requires npm Trusted Publishing to be configured separately.
