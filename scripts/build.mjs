import { execFileSync } from 'node:child_process';
import { copyFile, rm } from 'node:fs/promises';
import { build } from 'vite';
import solid from 'vite-plugin-solid';

await rm('dist', { recursive: true, force: true });
const entry = { meta: 'src/meta.tsx', consent: 'src/consent.tsx', shell: 'src/shell.tsx', admin: 'src/admin.tsx', seo: 'src/seo.tsx', locale: 'src/locale.ts' };
const external = /^(?:solid-js|@solidjs\/meta|@sylphx\/sdk)(?:\/|$)/;
for (const ssr of [false, true]) {
  await build({
    configFile: false,
    plugins: [solid({ ssr: true })],
    build: {
      target: 'es2022',
      outDir: ssr ? 'dist/server' : 'dist/browser',
      ssr,
      lib: ssr ? undefined : { entry, formats: ['es'] },
      rollupOptions: { input: entry, external, output: { entryFileNames: '[name].js' } },
    },
  });
}
// Keel packs a same-origin classic script. Bundle the SDK here, never Solid.
await build({
  configFile: false,
  build: {
    target: 'es2022',
    outDir: 'dist/keel',
    lib: { entry: 'src/keel.ts', formats: ['iife'], name: 'KeelConsent', fileName: () => 'consent.js' },
  },
});
await copyFile('src/consent.css', 'dist/browser/consent.css');
await copyFile('src/shell.css', 'dist/browser/shell.css');
await copyFile('src/admin.css', 'dist/browser/admin.css');
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--declaration', '--emitDeclarationOnly'], { stdio: 'inherit' });
