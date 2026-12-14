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
    test.setTimeout(60_000);
    const errors: string[] = [];
    const failedAppRequests: string[] = [];
    const appOrigin = new URL(process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000').origin;
    page.on('pageerror', (err) => errors.push(String(err)));
    page.on('requestfailed', (request) => {
      if (new URL(request.url()).origin === appOrigin) {
        failedAppRequests.push(
          `${request.url()}: ${request.failure()?.errorText ?? 'unknown error'}`,
        );
      }
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Cloudflare Turnstile emits a benign CDP anti-devtools probe styled with transparent text.
        // Browser resource-load diagnostics are validated separately for same-origin requests.
        if (
          !text.includes('font-size:0;color:transparent') &&
          !text.startsWith('Failed to load resource:')
        ) {
          errors.push(text);
        }
      }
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

    await expect(page).toHaveTitle(/Chandraprakash/);
    await expect(page.locator('h1')).toContainText(/Chandraprakash/i);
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

    // Contact dropdown opens, allows selection, and closes cleanly once contact section animation settles
    await page
      .locator('.custom-select-trigger')
      .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForFunction(
      () => {
        const container = document.querySelector('#contact .contact-container');
        return container ? parseFloat(getComputedStyle(container).opacity) > 0.99 : true;
      },
      { timeout: 10_000 },
    );
    await page.locator('.custom-select-trigger').click({ timeout: 10_000 });
    await expect(page.locator('#customPurposeDropdown')).toHaveClass(/open/);
    await page.locator('#purposeListbox .custom-select-option').first().click();
    await expect(page.locator('#customPurposeDropdown')).toHaveClass(/has-value/);

    expect(errors).toEqual([]);
    expect(failedAppRequests).toEqual([]);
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
      '/feed.xml',
      '/.well-known/security.txt',
      '/api/health',
    ]) {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
    }
  });

  test('SEO metadata and subpages render cleanly with skip-link accessibility', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const title = await page.title();
    expect(title.length).toBeLessThanOrEqual(70);

    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect(description).toBeTruthy();
    expect(description!.length).toBeGreaterThanOrEqual(150);
    expect(description!.length).toBeLessThanOrEqual(160);

    const skipLink = page.locator('a.skip-link[href="#main-content"]');
    await expect(skipLink).toBeAttached();

    for (const route of ['/projects', '/privacy', '/accessibility']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#main-content')).toBeVisible();
      await expect(page.locator('h1').first()).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
  });
});
