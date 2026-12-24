import { createConsent, mountConsent } from '@sylphx/sdk/consent';

// A Keel script runs in the document head, before the site's meta tags and
// optional analytics bridge. Both are available once parsing has finished.
function start() {
  const { appAnalytics } = window as Window & { appAnalytics?: { setConsent(granted: boolean): void } };
  const controller = createConsent();
  const unsubscribe = controller.subscribe(({ choices }) => appAnalytics?.setConsent(choices.analytics));
  const dispose = mountConsent({ controller });
  window.addEventListener('pagehide', function stop(event) {
    if (event.persisted) return; // the SDK refreshes on BFCache restore
    window.removeEventListener('pagehide', stop);
    dispose();
    unsubscribe();
    controller.dispose();
    appAnalytics?.setConsent(false);
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
