import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const base = process.env.HISAAB_TEST_URL;
test('login and setup survive blocked service workers and have usable mobile fields', { skip: !base }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'serviceWorker', { get() {
        throw new DOMException('Service workers blocked in this context', 'SecurityError');
      } });
    });
    await page.route('**/api/guilds', route => route.fulfill({ status: 401, json: { error: 'Not signed in' } }));
    await page.route('**/api/auth/activate', route => route.fulfill({ json: { name: 'Test member', username: 'test-member' } }));
    await page.goto(base);
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
    for (const label of ['Username', 'Password']) {
      const field = page.getByLabel(label, { exact: true });
      const bounds = await field.boundingBox();
      assert.ok(bounds.width > 250 && bounds.height >= 44, `${label} should have a full-width touch target`);
    }
    await page.goto(base + '/activate#' + 'a'.repeat(43));
    await page.getByRole('button', { name: 'Save password and sign in' }).waitFor();
    assert.equal(await page.getByLabel('Username', { exact: true }).inputValue(), 'test-member');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('signed-in home keeps space text and icons visible on mobile and desktop', { skip: !base }, async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 1024]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.route('**/api/guilds', route => route.fulfill({ json: {
        user: 'Hserwer', admin: true, guilds: [{ id: 'test-space', name: 'pepepopo', ready: true }],
      } }));
      await page.goto(base);
      const space = page.locator('a[href="/g/test-space"]');
      await space.waitFor();
      const title = await space.getByRole('heading', { name: 'pepepopo' }).boundingBox();
      assert.ok(title.width > 150 && title.height > 20, 'space name must not be squeezed out');
      const card = await space.boundingBox();
      assert.ok(card.height < 330, 'space card must remain compact');
      for (const icon of await page.locator('svg').all()) {
        const box = await icon.boundingBox();
        assert.ok(box.width <= 24 && box.height <= 24, 'navigation icons must not expand');
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('link', { name: /Member access/ }).waitFor();
      await page.close();
    }
  } finally { await browser.close(); }
});
