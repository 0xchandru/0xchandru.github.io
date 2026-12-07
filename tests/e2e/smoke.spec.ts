import fs from 'node:fs';
import { expect, test } from '@playwright/test';

const chromeExe =
  process.platform === 'win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    : undefined;

if (chromeExe && fs.existsSync(chromeExe)) {
  test.use({
    launchOptions: {
      executablePath: chromeExe,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
    },
  });
}

test.describe('Phase 4 Public Web Parity & Functional Checks', () => {
  test.skip(
    !process.env.PLAYWRIGHT_RUN_LIVE,
    'Set PLAYWRIGHT_RUN_LIVE=1 against running @portfolio/web to execute browser E2E checks',
  );

  test('renders portfolio shell, preloader completion, WebGL starfield, and interactions without errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await page.waitForFunction(
      () => {
        const btns = [...document.querySelectorAll('.hero-buttons .btn-resume')];
        return (
          !document.getElementById('preloader') &&
          btns.length > 0 &&
          btns.every((b) => parseFloat(getComputedStyle(b).opacity) > 0.98)
        );
      },
      { timeout: 10_000 },
    );

    await expect(page).toHaveTitle(/Chandraprakash C/);
    await expect(page.locator('.availability-pill')).toHaveCount(0);
    await expect(page.locator('#experience')).toHaveCount(0);
    await expect(page.locator('#bg-canvas')).toBeVisible();

    // Skill filtering: Frontend shows only frontend cards cleanly
    await page.locator('#skills').scrollIntoViewIfNeeded();
    await page.locator('.filter-btn[data-filter="frontend"]').click();
    await page.waitForFunction(
      () => {
        const visible = [...document.querySelectorAll('.skill-card')].filter(
          (c) => !c.classList.contains('d-none'),
        );
        return visible.length > 0 && visible.length < 15;
      },
      { timeout: 6_000 },
    );

    // Contact dropdown opens, allows selection, and closes
    await page.locator('#contact').scrollIntoViewIfNeeded();
    await page.locator('.custom-select-trigger').click();
    await expect(page.locator('#customPurposeDropdown')).toHaveClass(/open/);
    await page.locator('#purposeListbox .custom-select-option').first().click();
    await expect(page.locator('#customPurposeDropdown')).toHaveClass(/has-value/);

    expect(errors).toEqual([]);
  });

  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 360, height: 800 },
    { width: 300, height: 700 },
  ]) {
    test(`zero horizontal overflow at ${vp.width}x${vp.height}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.goto('/');
      await page.waitForFunction(() => !document.getElementById('preloader'), { timeout: 10_000 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    });
  }

  test('auxiliary and SEO routes respond HTTP 200', async ({ request }) => {
    for (const path of [
      '/projects',
      '/privacy',
      '/accessibility',
      '/llms.txt',
      '/robots.txt',
      '/sitemap.xml',
      '/api/health',
    ]) {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
    }
  });
});
