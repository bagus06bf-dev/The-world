import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices } from 'playwright-core';
import { startLocalStudio } from './intelligence-server-fixture.mjs';

for (const [name, viewport] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['Android', devices['Pixel 7']]]) {
  test('Chromium offline Benchmark Center renders persisted backend controls on ' + name, { timeout: 25000 }, async (t) => {
    const state = mkdtempSync(join(tmpdir(), 'tw-bench-browser-'));
    t.after(() => rmSync(state, { recursive: true, force: true }));
    const origin = await startLocalStudio(t, { TW_OFFLINE_BENCHMARK_DB: join(state, 'bench.sqlite') });
    const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || chromium.executablePath(), args: ['--no-sandbox'] });
    t.after(() => browser.close());
    const page = await browser.newPage(viewport);
    page.setDefaultTimeout(7000);
    await page.route('**/*', (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => window.TWAiControlCenter.open('benchmark'));
    await page.getByText('TW-BENCH-001 · Laboratorium Offline', { exact: true }).waitFor();
    const observed = page.waitForResponse((response) => response.url().endsWith('/benchmark/offline') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Jalankan kontrol offline' }).click();
    assert.equal((await observed).status(), 200);
    const result = page.getByText('Kontrol positif lulus 132/132 · Kontrol negatif ditolak 132/132', { exact: true });
    await result.waitFor();
    assert.equal(await result.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.evaluate(() => window.TWAiControlCenter.open('benchmark'));
    await page.getByRole('button', { name: 'Muat inventaris lokal' }).click();
    await result.waitFor();
  });
}
