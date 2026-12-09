import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';
import { startLocalStudio } from './intelligence-server-fixture.mjs';

for (const mobile of [false, true]) {
  test('Chromium persistent workflow controls and evidence panels on ' + (mobile ? 'Android' : 'desktop'), { timeout: 25000 }, async (t) => {
    const origin = await startLocalStudio(t);
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_BIN || chromium.executablePath(), args: ['--no-sandbox']
    });
    t.after(() => browser.close());
    const page = await browser.newPage(mobile ? devices['Pixel 7'] : { viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(7000);
    await page.route('**/*', (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    if (mobile) {
      await page.locator('#radial-trigger').click();
      await page.locator('.radial-item[data-radial-view="writer"]').click();
    } else {
      await page.locator('.nav-item[data-view="writer"]').click();
    }
    await page.locator('#wr-ai-toggle-btn').click();
    const panel = page.locator('#ai-context-inspector');
    await panel.locator(':scope > summary').click();
    await panel.getByText('AI Author · AGT-02', { exact: true }).waitFor();
    await panel.getByRole('button', { name: 'Mulai bertahap' }).click();
    await panel.getByText('Output simulasi · RECEIVED', { exact: true }).waitFor();
    await panel.getByRole('button', { name: 'Jeda', exact: true }).click();
    await panel.getByText('Output simulasi · PAUSED', { exact: true }).waitFor();
    await panel.getByRole('button', { name: 'Lanjutkan satu tahap' }).click();
    await panel.getByText('Output simulasi · READY', { exact: true }).waitFor();
    await panel.getByText('Director Center · Chapter Blueprint', { exact: true }).click();
    await panel.getByText('memeriksa lentera', { exact: true }).waitFor();
    await panel.getByRole('button', { name: 'Lanjutkan workflow' }).click();
    await panel.getByText('Output simulasi · AWAITING_HUMAN_APPROVAL', { exact: true }).waitFor();
    await panel.getByText('Auditor Quality Workspace', { exact: true }).click();
    await panel.getByText('Pass 1 tersimpan · cakupan 100%', { exact: true }).waitFor();
    await panel.getByText('Pass 2 tersimpan · cakupan 100%', { exact: true }).waitFor();
    await panel.getByText('Final Quality Gate', { exact: true }).click();
    await panel.getByText('FQG-12 · PASS', { exact: true }).waitFor();
    await panel.getByText('Approval Inbox', { exact: true }).click();
    assert.match(await panel.innerText(), /Review sintetis memerlukan akun pemilik/);
    assert.equal(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
  });
}
