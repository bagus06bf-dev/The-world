import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const TWStudioMeta = require('../js/studio-meta.js');

test('TW-UX-002 Unit: 6 theme presets resolve balanced light and dark tokens and custom overrides', () => {
  assert.deepEqual(TWStudioMeta.PRESET_ORDER, ['ivory', 'midnight', 'graphite', 'ocean', 'forest', 'lavender']);

  for (const presetId of TWStudioMeta.PRESET_ORDER) {
    for (const mode of ['light', 'dark']) {
      const resolved = TWStudioMeta.resolveAppearanceTokens({ colorMode: mode, themePreset: presetId }, false);
      assert.equal(resolved.presetId, presetId);
      assert.equal(resolved.effectiveMode, mode);
      assert.ok(resolved.contrastBg >= 4.5, `${presetId} (${mode}) contrast=${resolved.contrastBg} must meet WCAG AA >= 4.5`);
      assert.ok(resolved.cssVars['--bg-app']);
      assert.ok(resolved.cssVars['--accent-primary']);
      assert.ok(resolved.cssVars['--text-primary']);
    }
  }

  const customResolved = TWStudioMeta.resolveAppearanceTokens({
    colorMode: 'light',
    themePreset: 'ivory',
    customTheme: {
      enabled: true,
      accent: '#9A3412',
      bg: '#FFFBF5',
      surface: '#FFFFFF',
      text: '#1C1917',
      border: '#E7E5E4'
    }
  }, false);

  assert.equal(customResolved.isCustom, true);
  assert.equal(customResolved.cssVars['--accent-primary'], '#9A3412');
  assert.equal(customResolved.cssVars['--bg-app'], '#FFFBF5');
  assert.equal(customResolved.cssVars['--bg-surface'], '#FFFFFF');
  assert.equal(customResolved.cssVars['--text-primary'], '#1C1917');
  assert.equal(customResolved.cssVars['--border-default'], '#E7E5E4');
});

test('TW-UX-002 Unit: extensible localization defaults to Indonesian and supports English + runtime locales', () => {
  assert.equal(TWStudioMeta.DEFAULT_UI_PREFS.uiLanguage, 'id');
  assert.equal(TWStudioMeta.DEFAULT_UI_PREFS.manuscriptLanguage, 'id');

  assert.equal(TWStudioMeta.t('settings.cat.appearance', null, 'id'), 'Tampilan & Tema');
  assert.equal(TWStudioMeta.t('settings.cat.appearance', null, 'en'), 'Appearance');

  TWStudioMeta.registerLocale('ja', { code: 'ja', name: 'Japanese', nativeName: '日本語' }, {
    'settings.cat.appearance': '外観とテーマ'
  });
  assert.equal(TWStudioMeta.t('settings.cat.appearance', null, 'ja'), '外観とテーマ');
  // Missing keys in custom locale safely fall back to Indonesian default
  assert.equal(TWStudioMeta.t('settings.cat.language', null, 'ja'), 'Bahasa');
});

test('TW-UX-002 Unit: normalizeUiPrefs strips forbidden secrets/canon/manuscript and sanitizes invalid values', () => {
  const dirty = {
    token: 'secret-jwt',
    writerKey: '1234',
    pin: '9999',
    canon: 'forbidden bible text',
    manuscript: 'forbidden chapter prose',
    fontSize: 999,
    lineHeight: 0.2,
    uiScale: 500,
    manuscriptWidth: 10,
    customTheme: { enabled: true, accent: 'not-a-color', bg: '#123', surface: '#ffffff', text: '#000000', border: '#cccccc' },
    profile: { displayName: '  Bagus  ', bio: 'Author', picture: 'javascript:alert(1)' }
  };
  const clean = TWStudioMeta.normalizeUiPrefs(dirty);
  assert.equal('token' in clean, false);
  assert.equal('writerKey' in clean, false);
  assert.equal('pin' in clean, false);
  assert.equal('canon' in clean, false);
  assert.equal('manuscript' in clean, false);
  assert.equal(clean.fontSize, 18);
  assert.equal(clean.lineHeight, 1.85);
  assert.equal(clean.uiScale, 100);
  assert.equal(clean.manuscriptWidth, 720);
  assert.equal(clean.customTheme.accent, TWStudioMeta.DEFAULT_CUSTOM_THEME.accent);
  assert.equal(clean.customTheme.bg, '#112233');
  assert.equal(clean.profile.displayName, 'Bagus');
  assert.equal(clean.profile.picture, '');
});

test('TW-UX-002 E2E Browser: Settings Center (10 categories), Persistence, Simplification & Zero Overflow', async (t) => {
  const srv = spawn('node', ['server.js'], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, PORT: '3465', HOST: '127.0.0.1' },
    stdio: 'pipe'
  });
  t.after(() => srv.kill());

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server start timeout')), 10000);
    srv.stdout.on('data', (d) => {
      if (d.toString().includes('3465')) { clearTimeout(timer); resolve(); }
    });
  });

  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  t.after(() => browser.close());

  const context = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  // Prevent Playwright editor test typing from mutating repository data/chapters or data/workspace.json
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = req.url();
    if (req.method() !== 'GET' && (url.includes('/api/chapter') || url.includes('/api/workspace'))) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, id: 'N001', updatedAt: new Date().toISOString() })
      });
    }
    return route.continue();
  });

  // Inject corrupted UI prefs first to verify resilient fallback to safe defaults
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('corrupt_tested')) {
      sessionStorage.setItem('corrupt_tested', '1');
      localStorage.setItem('tw_studio_ui_prefs_v2', '{corrupted json!!!');
    }
  });

  await page.goto('http://127.0.0.1:3465', { waitUntil: 'networkidle' });
  await page.locator('#view-dashboard.active').waitFor();

  // Verify fallback worked cleanly
  const initialLang = await page.evaluate(() => document.documentElement.getAttribute('lang'));
  assert.equal(initialLang, 'id');

  // Open Profile Menu -> Settings Center and visit all 10 categories
  await page.locator('#btn-profile-menu').click();
  await page.locator('[data-pop-settings="profile"]').click();
  await page.locator('#view-settings.active').waitFor();

  const expectedCats = ['profile', 'language', 'appearance', 'typography', 'writing', 'layout', 'accessibility', 'ai', 'account', 'about'];
  for (const cat of expectedCats) {
    await page.locator(`[data-settings-tab="${cat}"]`).click();
    await page.locator(`[data-settings-tab="${cat}"].active`).waitFor();
  }

  // Test Profile display name update
  await page.locator('[data-settings-tab="profile"]').click();
  await page.locator('#pref-profile-name').fill('Bagus Setiawan');
  assert.ok((await page.locator('#topbar-profile-name').textContent()).includes('Bagus'));

  // Test Language switch (UI -> English, Manuscript stays Indonesian)
  await page.locator('[data-settings-tab="language"]').click();
  await page.locator('#pref-ui-language').selectOption('en');
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute('lang')), 'en');

  // Test Appearance: Dark mode + Ocean preset + Custom theme override + Reset
  await page.locator('[data-settings-tab="appearance"]').click();
  await page.locator('[data-color-mode="dark"]').click();
  await page.locator('[data-preset-choice="ocean"]').click();
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-preset')), 'ocean');
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-effective-mode')), 'dark');

  await page.locator('[data-custom-hex="accent"]').fill('#0F766E');
  await page.locator('[data-custom-hex="accent"]').dispatchEvent('change');
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-custom-theme')), 'true');

  // Test Typography: separate UI font & Manuscript font
  await page.locator('[data-settings-tab="typography"]').click();
  await page.locator('#pref-ui-font').selectOption('inter');
  await page.locator('#pref-editor-font').selectOption('newsreader');
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-ui-font')), 'inter');

  // Test Layout Density & Accessibility
  await page.locator('[data-settings-tab="layout"]').click();
  await page.locator('[data-density-choice="spacious"]').click();
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-density')), 'spacious');

  await page.locator('[data-settings-tab="accessibility"]').click();
  await page.locator('#pref-reduced-motion').check();
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-reduced-motion')), 'true');

  // Reload page and confirm preferences persisted in localStorage cleanly
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('#view-dashboard.active').waitFor();
  const afterReload = await page.evaluate(() => ({
    lang: document.documentElement.getAttribute('lang'),
    preset: document.documentElement.getAttribute('data-preset'),
    mode: document.documentElement.getAttribute('data-effective-mode'),
    density: document.documentElement.getAttribute('data-density'),
    uiFont: document.documentElement.getAttribute('data-ui-font'),
    reducedMotion: document.documentElement.getAttribute('data-reduced-motion'),
    rawPrefs: localStorage.getItem('tw_studio_ui_prefs_v2')
  }));

  assert.equal(afterReload.lang, 'en');
  assert.equal(afterReload.preset, 'ocean');
  assert.equal(afterReload.mode, 'dark');
  assert.equal(afterReload.density, 'spacious');
  assert.equal(afterReload.uiFont, 'inter');
  assert.equal(afterReload.reducedMotion, 'true');
  assert.ok(!/token|pin|writerKey|Final Master/i.test(afterReload.rawPrefs), 'No credentials or canon stored in UI prefs');

  // Verify existing core views and Writer canvas still work seamlessly
  await page.locator('button[data-view="cards"]').click();
  await page.locator('#view-cards.active').waitFor();
  await page.locator('#cards-toggle-filters').click();
  await page.locator('#cards-arc-filter').waitFor();

  await page.locator('button[data-view="writer"]').click();
  await page.locator('#view-writer.active').waitFor();
  await page.locator('#wr-editor').fill('Paragraf uji naskah editorial.');
  await page.locator('#wr-tools-btn').click();
  await page.locator('#wr-tools-popover:not(.hidden)').waitFor();

  // Verify Mobile (390px and 320px) zero horizontal overflow across views
  await page.setViewportSize({ width: 390, height: 844 });
  for (const v of ['dashboard', 'bible', 'cards', 'audit', 'writer']) {
    await page.locator('#radial-trigger').click();
    await page.locator(`.radial-item[data-radial-view="${v}"]`).click();
    await page.locator(`#view-${v}.active`).waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, `Mobile 390px view ${v} must not overflow horizontally`);
  }

  await page.setViewportSize({ width: 320, height: 568 });
  for (const v of ['dashboard', 'cards', 'writer']) {
    await page.locator('#radial-trigger').click();
    await page.locator(`.radial-item[data-radial-view="${v}"]`).click();
    await page.locator(`#view-${v}.active`).waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, `Narrow mobile 320px view ${v} must not overflow horizontally`);
  }

  assert.deepEqual(pageErrors, []);
});
