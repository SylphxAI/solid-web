import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import solid from 'vite-plugin-solid';

const run = (command: string, args: string[], cwd: string) =>
  execFileSync(command, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });

for (const solidVersion of ['1.9.0', '1.9.20']) {
  test(`packed consumer typechecks, server-renders and hydrates with Solid ${solidVersion}`, async ({ page, request }) => {
    test.setTimeout(90_000);
    const root = await mkdtemp(join(tmpdir(), 'solid-web-consumer-'));
    let server: PreviewServer | undefined;
    try {
      const candidate = process.env.SOLID_WEB_TARBALL;
      const [pack] = JSON.parse(run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', root,
        ...(candidate ? [resolve(candidate)] : [])], process.cwd()));
      const packed = join(root, pack.filename);
      if (candidate) expect(await readFile(packed)).toEqual(await readFile(candidate));
      const digest = createHash('sha256').update(await readFile(packed)).digest('hex');
      expect(run('tar', ['-xOf', packed, 'package/LICENSE'], root)).toBe(await readFile('LICENSE', 'utf8'));
      expect(JSON.parse(run('tar', ['-xOf', packed, 'package/package.json'], root)).license).toBe('MIT');
      console.log(`Packed Solid ${solidVersion} test input SHA-256: ${digest}`);
      expect(pack.files.map(({ path }: { path: string }) => path)).toEqual(expect.arrayContaining([
        'dist/browser/meta.js', 'dist/browser/consent.js', 'dist/browser/consent.css',
        'dist/server/meta.js', 'dist/server/consent.js', 'dist/meta.d.ts', 'dist/consent.d.ts', 'dist/keel/consent.js',
      ]));
      await cp('tests/package-consumer', root, { recursive: true });
      run('npm', ['init', '--yes'], root);
      run('npm', ['pkg', 'set', 'type=module'], root);
      run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund',
        `./${pack.filename}`, `solid-js@${solidVersion}`, '@solidjs/meta@0.29.4'], root);
      run('npm', ['ls', '--all'], root);
      run(process.execPath, [join(process.cwd(), 'node_modules/typescript/bin/tsc'),
        '--noEmit', '--strict', '--target', 'ES2022', '--module', 'ESNext', '--moduleResolution', 'Bundler',
        '--jsx', 'preserve', '--jsxImportSource', 'solid-js', 'app.tsx', 'browser.tsx'], root);
      await build({ configFile: false, root, plugins: [solid({ ssr: true })], build: { target: 'es2022' } });
      await build({ configFile: false, root, plugins: [solid({ ssr: true })],
        ssr: { external: ['@sylphx/solid-web', '@solidjs/meta', 'solid-js'] },
        build: { ssr: 'server.tsx', outDir: 'server', target: 'node22' },
      });
      run(process.execPath, ['server/server.js'], root);
      // Match Keel's classic head script ordering: the key and analytics bridge arrive later.
      const key = `sylphx_pk_${randomUUID()}`;
      await cp(join(root, 'node_modules/@sylphx/solid-web/dist/keel/consent.js'), join(root, 'dist/provider.js'));
      await writeFile(join(root, 'dist/keel.html'), `<!doctype html><head><script src="/provider.js"></script>
        <meta name="sylphx-publishable-key" content="${key}"></head><body>
        <script>window.appAnalytics = {setConsent(value) { document.body.dataset.analytics = value; }}</script>`);
      const app = await preview({ configFile: false, root, preview: { host: '127.0.0.1', port: 0 } });
      server = app;
      const url = app.resolvedUrls!.local[0];
      const html = await (await request.get(url)).text();
      expect(html).toContain('Fixture title');
      expect(html).toContain('https://example.test/fixture');
      expect(html).toContain('Accept');
      expect(html).not.toContain('Optional choice');
      expect(html).toMatch(/<link[^>]*rel="stylesheet"/);
      const css = html.match(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/);
      expect(css).not.toBeNull();
      const stylesheet = await request.get(new URL(css![1], url).href);
      expect(stylesheet.ok()).toBe(true);
      expect(stylesheet.headers()['content-type']).toContain('text/css');
      const errors: Error[] = [];
      page.on('pageerror', (error) => errors.push(error));
      await page.route('**/cdn-cgi/trace', route => route.fulfill({ body: 'loc=GB' }));
      const denied = { analytics: false, ads: false, marketing: false, push: false };
      let choices = denied;
      let revision = 0;
      let usedKey = false;
      await page.route('https://api.sylphx.com/v1/client/consent', route => {
        const req = route.request();
        const body = req.postDataJSON();
        usedKey = req.headers().authorization === `Bearer ${key}`;
        if (body.choices) {
          choices = body.choices;
          revision++;
        }
        return route.fulfill({ json: {
          choices: body.gpc ? denied : choices, gpc: body.gpc,
          receipt: revision ? String(revision).padStart(64, '0') : null,
        } });
      });
      await page.addInitScript(() => Object.defineProperty(navigator, 'globalPrivacyControl', { value: !location.search }));
      await page.goto(url);
      await expect(page).toHaveTitle('Fixture title');
      await expect(page.getByText("Live · Revision 1")).toBeVisible();
      await expect(page.locator('head link[rel="canonical"]')).toHaveCount(1);
      const dock = page.getByRole('region', { name: 'Choice', exact: true });
      const optional = page.getByRole('region', { name: 'Optional choice' });
      const opener = page.getByRole('button', { name: 'Open choices' });
      await expect(dock.getByRole('button')).toHaveText(['Reject', 'Analytics', 'Accept']);
      await expect(optional).toHaveCount(0);
      const signal = page.getByRole('button', { name: 'Read signal' });
      await signal.click();
      await expect(page.getByRole('button', { name: 'true', exact: true })).toBeVisible();
      await dock.getByRole('button', { name: 'Analytics' }).click();
      await expect(dock).toBeHidden();
      await expect(opener).toBeFocused();
      await opener.click();
      await expect(dock).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dock).toBeHidden();
      await expect(opener).toBeFocused();
      const privacy = page.getByRole('button', { name: /Privacy choices/ });
      const preferences = page.getByRole('dialog', { name: 'Privacy choices' });
      const analytics = preferences.getByRole('checkbox', { name: 'Analytics' });
      await expect(privacy).toContainText('GPC');
      await privacy.click();
      await expect(analytics).toBeDisabled();
      await page.keyboard.press('Escape');
      const toggle = page.getByRole('button', { name: 'Toggle connected' });
      await toggle.click();
      await expect(privacy).toHaveCount(0);
      await toggle.click();
      await expect(privacy).toContainText('GPC');
      expect(revision).toBe(0);
      await page.goto(url + '?no-gpc');
      await expect(optional).toBeVisible();
      await expect(dock).toBeVisible();
      await expect(page.getByText('After optional dock')).toHaveCount(1);
      const manage = page.getByRole('button', { name: 'Manage' });
      await manage.click();
      await analytics.check();
      await preferences.getByRole('button', { name: 'Save choices' }).click();
      await expect(preferences).toBeHidden();
      expect(choices).toEqual({ ...denied, analytics: true });
      await page.reload();
      await privacy.click();
      await expect(analytics).toBeChecked();
      await preferences.getByRole('button', { name: 'Reject all' }).click();
      await expect(preferences).toBeHidden();
      expect(choices).toEqual(denied);

      revision = 0;
      await page.goto(url + 'keel.html?no-gpc');
      const body = page.locator('body');
      await expect(manage).toBeVisible();
      expect(usedKey).toBe(true);
      await expect(body).toHaveAttribute('data-analytics', 'false');
      await page.getByRole('button', { name: 'Accept all' }).click();
      await expect(body).toHaveAttribute('data-analytics', 'true');
      await page.goto(url + 'keel.html');
      await expect(privacy).toContainText('GPC');
      await expect(body).toHaveAttribute('data-analytics', 'false');
      await expect(manage).toBeHidden();
      expect(errors).toEqual([]);
    } finally {
      await server?.close();
      await rm(root, { recursive: true, force: true });
    }
  });
}
