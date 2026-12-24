import { expect, test, type Page } from '@playwright/test';
import { renderToString } from 'solid-js/web';
import { createServer } from 'vite';
import solid from 'vite-plugin-solid';

const fixture = '/tests/shell.fixture.html';
const trigger = (page: Page) => page.getByRole('button', { name: 'Open command palette' });
const search = (page: Page) => page.getByRole('combobox', { name: 'Search commands' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Command palette' });

test('SSR renders landmarks and pending content without browser globals', async () => {
  const server = await createServer({ configFile: false, plugins: [solid()], appType: 'custom',
    server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true } });
  try {
    const { Shell, Progressive } = await server.ssrLoadModule('/src/shell.tsx');
    const html = renderToString(() => Shell({
      brand: 'A & B', nav: 'Scope', theme: 'dark',
      commands: [{ id: 'x', label: 'Example', run: () => { throw new Error('Unexpected command'); } }],
      get children() { return Progressive({ load: () => new Promise(() => {}), label: 'Loading activity' }); },
    }));
    expect(html).toContain('data-theme="dark"');
    expect(html).toContain('A &amp; B');
    expect(html).toContain('<nav');
    expect(html).toContain('<main');
    expect(html).toContain('Open command palette');
    expect(html).toContain('Loading activity');
    const localized = renderToString(() => Shell({ brand: 'A', nav: 'Inicio', children: 'B',
      labels: { skip: 'Saltar al contenido', primary: 'Principal', search: 'Buscar' },
      commands: [{ id: 'help', label: 'Ayuda', run: () => {} }],
    }));
    expect(localized).toContain('Saltar al contenido');
    expect(localized).toContain('aria-label="Principal"');
    expect(localized).toContain('aria-label="Buscar"');
    expect(localized).not.toContain('Search commands');
    expect(renderToString(() => Shell({ brand: 'B', children: 'Ready' }))).not.toContain('Open command palette');
  } finally { await server.close(); }
});

test('shortcuts, combobox, keyboard loop, filtering and focus restoration', async ({ page }) => {
  await page.goto(fixture);
  const editor = page.getByRole('textbox', { name: 'Project' });
  await editor.focus();
  await page.keyboard.press('Control+k');
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveCSS('outline-width', '2px');
  await expect(search(page)).toHaveCSS('outline-offset', '2px');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close command palette' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(search(page)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  const selected = page.getByRole('option', { selected: true });
  await expect(selected).toHaveText('View environment 18');
  await expect(selected).toBeInViewport();
  await expect(search(page)).toHaveAttribute('aria-activedescendant', (await selected.getAttribute('id'))!);
  await page.keyboard.press('ArrowDown');
  await expect(selected).toHaveText('Edit project');
  await search(page).fill('missing');
  await expect(dialog(page).getByRole('status')).toHaveText('No matching commands');
  await expect(search(page)).not.toHaveAttribute('aria-activedescendant');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Meta+k');
  await expect(search(page)).toHaveValue('');
  await search(page).fill('PROJECT sa');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeHidden();
  await expect(editor).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'Project saved' })).toBeVisible();
});

test('trigger, backdrop, host focus, and shortcut disposal', async ({ page }) => {
  await page.goto(fixture);
  await trigger(page).click();
  await expect(search(page)).toBeFocused();
  await page.mouse.click(5, 5);
  await expect(trigger(page)).toBeFocused();
  await trigger(page).click();
  await page.getByRole('option', { name: 'Edit project' }).click();
  await expect(page.getByRole('textbox', { name: 'Project' })).toBeFocused();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('Signed out')).toBeVisible();
  expect(await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'k', ctrlKey: true, cancelable: true,
  })))).toBe(true);
});

test('immediate pending slot reserves layout without blocking other actions', async ({ page }) => {
  await page.goto(fixture);
  await expect(page.getByRole('status', { name: 'Loading activity' })).toBeVisible();
  const resolve = page.getByRole('button', { name: 'Resolve activity' });
  const before = await resolve.boundingBox();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(page.getByText('Changes saved')).toHaveCount(0);
  await resolve.click();
  await expect(page.getByText('Loaded activity')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Loading activity' })).toHaveCount(0);
  expect(await resolve.boundingBox()).toEqual(before);
});

test.describe('narrow touch screen', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, reducedMotion: 'reduce', colorScheme: 'dark' });
  test('navigation, auto and explicit themes, reduced motion and target sizes', async ({ page }) => {
    await page.goto(fixture);
    const toggle = page.getByRole('button', { name: 'Toggle navigation' });
    const nav = page.getByRole('navigation');
    const color = () => page.locator('.sw-shell').evaluate(el => getComputedStyle(el).backgroundColor);
    const dark = await color();
    await page.getByRole('button', { name: 'Theme' }).click();
    expect(await color()).not.toEqual(dark);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.getByRole('button', { name: 'Theme' }).click();
    expect(await color()).toEqual(dark);
    await expect(nav).toBeHidden();
    await toggle.tap();
    await expect(nav).toBeVisible();
    await nav.getByRole('link').last().focus();
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(nav).toBeHidden();
    await expect(trigger(page)).toHaveCSS('transition-duration', '0s');
    await trigger(page).tap();
    await expect(dialog(page)).toHaveCSS('animation-name', 'none');
    for (const target of [trigger(page), search(page), page.getByRole('option').first()]) {
      const box = await target.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(48);
      expect(box?.height).toBeGreaterThanOrEqual(48);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole('button', { name: 'Close command palette' }).tap();
    await expect(dialog(page)).toBeHidden();
  });
});
