import { expect, test, type Page } from "@playwright/test";
import { renderToString } from "solid-js/web";
import { createServer } from "vite";
import solid from "vite-plugin-solid";

const fixture = "/tests/consent.fixture.html";
const dock = (page: Page) => page.getByRole("region", { name: "Available choices" });
const accept = (page: Page) => page.getByRole("button", { name: "Accept option" });
const reject = (page: Page) => page.getByRole("button", { name: "Reject option" });
const reopen = (page: Page) => page.getByRole("button", { name: "Open choices" });
const clearance = (page: Page) => page.locator("#scope").evaluate(node => ({
  own: Number.parseFloat(node.style.getPropertyValue("--consent-dock-space")) || 0,
  total: Number.parseFloat(getComputedStyle(node).paddingBlockEnd),
  scroll: Number.parseFloat(getComputedStyle(node).scrollPaddingBlockEnd),
}));

test("SSR renders open and closed without touching browser-only ports", async () => {
  const server = await createServer({ configFile: false, plugins: [solid()],
    server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, appType: "custom" });
  try {
    const { ConsentDock, hasGlobalPrivacyControl } = await server.ssrLoadModule("/src/consent.tsx");
    const notOnServer = () => { throw new Error("Client-only port called on server"); };
    const props = { focusOnOpen: true, clearanceScope: notOnServer, returnFocusTo: notOnServer,
      label: "Available choices", acceptLabel: "<Example>", rejectLabel: "Skip",
      onAccept: notOnServer, onReject: notOnServer };
    expect(renderToString(() => ConsentDock({ ...props, open: false }))).toBe("");
    const markup = renderToString(() => ConsentDock({ ...props, open: true }));
    expect(markup).toContain('aria-label="Available choices"');
    expect(markup).toContain('type="button">&lt;Example>');
    expect(markup).toContain('type="button">Skip');
    const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    try {
      Reflect.deleteProperty(globalThis, "navigator");
      expect(hasGlobalPrivacyControl()).toBe(false);
      Object.defineProperty(globalThis, "navigator", { configurable: true, get: notOnServer });
      expect(hasGlobalPrivacyControl()).toBe(false);
      expect(renderToString(() => ConsentDock({ ...props, open: true, suppressOnGpc: true }))).toBe("");
      expect(renderToString(() => ConsentDock({ ...props, open: true, choices: [
        { id: "custom", label: "Custom", onSelect: notOnServer },
      ] }))).toContain('type="button" id="custom">Custom');
    } finally {
      if (original) Object.defineProperty(globalThis, "navigator", original);
      else Reflect.deleteProperty(globalThis, "navigator");
    }
  } finally {
    await server.close();
  }
});

for (const width of [390, 1440]) {
  test(`nonmodal clearance and equally prominent choices at ${width}px under CSP`, async ({ page }, info) => {
    const violations: string[] = [];
    page.on("console", message => {
      if (message.type() === "error" && /Content Security Policy/i.test(message.text())) violations.push(message.text());
    });
    await page.setViewportSize({ width, height: 800 });
    await page.goto(fixture);
    await expect(dock(page)).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true);
    const a = (await accept(page).boundingBox())!;
    const b = (await reject(page).boundingBox())!;
    const panel = (await dock(page).boundingBox())!;
    const bar = (await page.locator(".fixture-tabs").boundingBox())!;
    expect(panel.y + panel.height).toBeCloseTo(bar.y, 1);
    expect([a.width, a.height, a.y]).toEqual([b.width, b.height, b.y]);
    expect(a.width).toBeGreaterThanOrEqual(44);
    expect(a.height).toBeGreaterThanOrEqual(44);
    const emphasis = (element: Element) => {
      const { backgroundColor, color, font, border, opacity } = getComputedStyle(element);
      return [backgroundColor, color, font, border, opacity];
    };
    expect(await accept(page).evaluate(emphasis)).toEqual(await reject(page).evaluate(emphasis));
    await expect.poll(() => clearance(page)).toEqual({ own: panel.height, total: panel.height + 48, scroll: panel.height + 48 });
    await page.locator("#scope").evaluate(node => { node.scrollTop = node.scrollHeight; });
    const last = (await page.getByRole("button", { name: "Last page action" }).boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(panel.y);
    await expect(page.locator("html[style], body[style]")).toHaveCount(0);
    expect(violations).toEqual([]);
    // Negative control: verify the policy blocks an unnonced script and inline CSS.
    if (width === 390) {
      expect(await page.evaluate(() => new Promise<string[]>(resolve => {
        const blocked: string[] = [];
        document.addEventListener("securitypolicyviolation", event => {
          blocked.push(event.effectiveDirective);
          if (blocked.length === 2) resolve(blocked.sort());
        });
        const script = document.createElement("script");
        script.textContent = "document.body.dataset.unexpected = 'true'";
        document.head.append(script);
        document.body.setAttribute("style", "padding: 345px");
      }))).toEqual(["script-src-elem", "style-src-attr"]);
      await expect(page.locator("body")).not.toHaveAttribute("data-unexpected");
    }
    await page.locator("#scope").evaluate(node => { node.scrollTop = 0; });
    await info.attach(`dock-${width}`, { body: await page.screenshot(), contentType: "image/png" });
  });
}

test("keyboard can traverse the dock, choose, and reopen with focus", async ({ page }) => {
  await page.goto(fixture);
  await page.keyboard.press("Tab");
  await expect(reopen(page)).toBeFocused();
  for (const label of ["Expand text", "Unmount dock", "Last page action", "Read details", "Accept option", "Reject option", "After choices"]) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole(label === "Read details" ? "link" : "button", { name: label })).toBeFocused();
  }
  await page.keyboard.press("Shift+Tab");
  await expect(reject(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Result")).toHaveText("Rejected");
  await expect(dock(page)).toHaveCount(0);
  await expect(reopen(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dock(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Read details" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Result")).toHaveText("Accepted");
  await expect(reopen(page)).toBeFocused();
  await expect.poll(() => clearance(page)).toEqual({ own: 0, total: 48, scroll: 48 });
});

test("three ordered native choices each fire their own handler and restore focus", async ({ page }) => {
  await page.goto(fixture + "?multi");
  const labels = ["Reject", "Analytics", "Analytics & Ads"];
  const buttons = dock(page).locator('button[type="button"]');
  await expect(buttons).toHaveText(labels);
  await expect(buttons.first()).toHaveAttribute("id", "reject");
  await expect(buttons.first()).toHaveAttribute("data-emphasis", "subtle");
  await expect(buttons.nth(1)).toHaveAttribute("data-emphasis", "secondary");
  await expect(buttons.last()).toHaveAttribute("data-emphasis", "primary");
  for (const [index, result] of ["Rejected", "Analytics only", "Analytics and ads"].entries()) {
    await buttons.nth(index).click();
    await expect(page.getByLabel("Result")).toHaveText(result);
    await expect(dock(page)).toHaveCount(0);
    await expect(reopen(page)).toBeFocused();
    await expect.poll(() => clearance(page)).toEqual({ own: 0, total: 48, scroll: 48 });
    await reopen(page).click();
  }
});

test("three choices wrap without overflow and keep measured clearance under CSP", async ({ page }, info) => {
  const violations: string[] = [];
  page.on("console", message => {
    if (/Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(fixture + "?multi");
  await expect(dock(page)).toBeVisible();
  for (const [width, height] of [[1440, 900], [390, 844], [320, 800]]) {
    await page.setViewportSize({ width, height });
    const panel = (await dock(page).boundingBox())!;
    const buttons = await dock(page).getByRole("button").all();
    expect(buttons).toHaveLength(3);
    const boxes = await Promise.all(buttons.map(button => button.boundingBox()));
    const [first, second, third] = boxes.map(box => box!);
    expect(first.y).toBe(second.y);
    if (width < 390) expect(third.y).toBeGreaterThan(second.y);
    else expect(third.y).toBe(second.y);
    for (const box of [first, second, third]) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(panel.x);
      expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
    }
    await expect.poll(() => clearance(page)).toEqual({ own: panel.height, total: panel.height + 48, scroll: panel.height + 48 });
    await info.attach(`multi-${width}`, { body: await page.screenshot(), contentType: "image/png" });
  }
  expect(violations).toEqual([]);
});

for (const [signal, suppress, hidden] of [
  [true, true, true], [false, true, false], [undefined, true, false],
  ["true", true, false], [true, false, false],
] as const) {
  test(`GPC signal ${JSON.stringify(signal)} with suppression ${suppress}`, async ({ page, context }) => {
    await page.addInitScript(value => {
      if (value !== undefined) Object.defineProperty(navigator, "globalPrivacyControl", { value });
    }, signal);
    await page.goto(fixture + "?gpc&focus" + (suppress ? "&suppress" : ""));
    await expect(page.getByLabel("GPC signal")).toHaveText(String(signal === true));
    if (hidden) {
      await expect(dock(page)).toHaveCount(0);
      await expect(page.locator("#scope")).not.toHaveAttribute("style", /--consent-dock-space/);
      await expect.poll(() => clearance(page)).toEqual({ own: 0, total: 48, scroll: 48 });
      await expect.poll(() => page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
      expect(await context.cookies()).toEqual([]);
      await reopen(page).click();
      await expect(dock(page)).toHaveCount(0);
      await expect(reopen(page)).toBeFocused();
    } else {
      await expect(dock(page)).toBeVisible();
      await expect(dock(page)).toBeFocused();
      await expect.poll(async () => (await clearance(page)).own).toBeGreaterThan(0);
    }
  });
}

test("enabling suppression while open removes the dock and its existing clearance", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true }));
  await page.goto(fixture + "?toggle-suppression");
  await expect(dock(page)).toBeVisible();
  await expect.poll(async () => (await clearance(page)).own).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Toggle suppression" }).click();
  await expect(dock(page)).toHaveCount(0);
  await expect(page.locator("#scope")).not.toHaveAttribute("style", /--consent-dock-space/);
  await expect.poll(() => clearance(page)).toEqual({ own: 0, total: 48, scroll: 48 });
});

test("focusOnOpen responds to an initial open and a focus request while already open", async ({ page }) => {
  await page.goto(fixture + "?focus");
  await expect(dock(page)).toBeFocused();
  await page.goto(fixture);
  await expect(dock(page)).not.toBeFocused();
  const original = await dock(page).elementHandle();
  await reopen(page).click();
  await expect(dock(page)).toBeFocused();
  expect(await dock(page).evaluate((node, previous) => node === previous, original)).toBe(true);
});

test("Escape dismisses while focus is outside the nonmodal dock and restores it on close", async ({ page }) => {
  await page.goto(fixture + "?multi&escape");
  const after = page.getByRole("button", { name: "After choices" });
  await after.focus();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Result")).toHaveText("Dismissed");
  await expect(dock(page)).toHaveCount(0);
  await expect(reopen(page)).toBeFocused();
  await expect.poll(() => clearance(page)).toEqual({ own: 0, total: 48, scroll: 48 });
  await after.focus();
  await page.keyboard.press("Escape");
  await expect(after).toBeFocused();
  await reopen(page).click();
  await expect(dock(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dock(page)).toHaveCount(0);
  await expect(reopen(page)).toBeFocused();
});

test("modified or canceled Escape does not dismiss the dock", async ({ page }) => {
  await page.goto(fixture + "?escape&cancel-escape");
  await reject(page).focus();
  for (const modifier of ["Shift", "Alt", "Control", "Meta"]) {
    await page.keyboard.press(modifier + "+Escape");
    await expect(reject(page)).toBeFocused();
  }
  const link = page.getByRole("link", { name: "Read details" });
  await link.focus();
  await page.keyboard.press("Escape");
  await expect(link).toBeFocused();
  await expect(page.getByLabel("Result")).toHaveText("Undecided");
  await reject(page).focus();
  await page.keyboard.press("Escape");
  await expect(dock(page)).toHaveCount(0);
});

test("Escape without a handler leaves the two-button dock and focus alone", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  await page.goto(fixture);
  await reject(page).focus();
  await page.keyboard.press("Escape");
  await expect(dock(page)).toBeVisible();
  await expect(reject(page)).toBeFocused();
  await expect(page.getByLabel("Result")).toHaveText("Undecided");
  expect(errors).toEqual([]);
});

test.describe("touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("real safe-area geometry, ResizeObserver updates, touch choices and unmount cleanup", async ({ page, context }) => {
    await page.goto(fixture);
    const cdp = await context.newCDPSession(page);
    const initial = (await dock(page).boundingBox())!.height;
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 80, left: 24, right: 28 } });
    await expect.poll(() => clearance(page)).toEqual({ own: initial + 32, total: initial + 80, scroll: initial + 80 });
    await expect(dock(page)).toHaveCSS("padding-left", "24px");
    await expect(dock(page)).toHaveCSS("padding-right", "28px");
    const before = await clearance(page);
    await page.getByRole("button", { name: "Expand text" }).tap();
    await expect.poll(async () => (await clearance(page)).own).toBeGreaterThan(before.own);
    const enlarged = (await dock(page).boundingBox())!.height;
    await expect.poll(() => clearance(page)).toEqual({ own: enlarged, total: enlarged + 48, scroll: enlarged + 48 });
    expect((await accept(page).boundingBox())!.y + (await accept(page).boundingBox())!.height).toBeLessThanOrEqual(844 - 80);
    await accept(page).tap();
    await expect(page.getByLabel("Result")).toHaveText("Accepted");
    await expect(reopen(page)).toBeFocused();
    await expect.poll(() => clearance(page)).toEqual({ own: 0, total: 48, scroll: 48 });
    await reopen(page).tap();
    await expect(dock(page)).toBeFocused();
    const unmount = page.getByRole("button", { name: "Unmount dock" });
    await unmount.tap();
    await expect(dock(page)).toHaveCount(0);
    await expect(unmount).toBeFocused();
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 100 } });
    await expect.poll(() => clearance(page)).toEqual({ own: 0, total: 48, scroll: 48 });
    await expect(page.locator("#scope")).not.toHaveAttribute("style", /--consent-dock-space/);
  });
});
