import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';
import { startLocalStudio } from './intelligence-server-fixture.mjs';

for (const mobile of [false, true]) {
  test('Chromium Context Inspector uses the live local backend on ' + (mobile ? 'Android viewport' : 'desktop'), { timeout: 25000 }, async (t) => {
    const origin = await startLocalStudio(t);
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_BIN || chromium.executablePath(), args: ['--no-sandbox']
    });
    t.after(() => browser.close());
    const page = await browser.newPage(mobile ? devices['Pixel 7'] : { viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(6000);
    await page.route('**/*', (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    if (mobile) {
      await page.locator('#radial-trigger').click();
      await page.locator('.radial-item[data-radial-view="writer"]').click();
    } else {
      await page.locator('.nav-item[data-view="writer"]').click();
    }
    await page.locator('#wr-ai-toggle-btn').click();
    const inspector = page.locator('#ai-context-inspector');
    await inspector.locator(':scope > summary').click();
    await inspector.getByText('AI Author · AGT-02', { exact: true }).waitFor();
    assert.equal(await inspector.locator('select[name="agentId"] option').count(), 5);
    assert.equal(await inspector.getByText('DEFERRED', { exact: true }).count(), 1);
    assert.match(await inspector.innerText(), /bible@v1\.19-synthetic#v1/);
    assert.doesNotMatch(await inspector.innerText(), /#lina-known|#audit-secret/);
    await inspector.getByLabel('Agent', { exact: true }).selectOption('AGT-03');
    await inspector.getByText('Canon Guardian · AGT-03', { exact: true }).waitFor();
    assert.match(await inspector.innerText(), /#lina-known.*AUDIT_ONLY/);
    assert.doesNotMatch(await inspector.innerText(), /#audit-secret/);
    await inspector.getByLabel('Agent', { exact: true }).selectOption('AGT-05');
    await inspector.getByText('AI Auditor · AGT-05', { exact: true }).waitFor();
    assert.match(await inspector.innerText(), /#audit-secret.*AUDIT_ONLY/);
    await inspector.getByRole('button', { name: 'Jalankan simulasi' }).click();
    await inspector.getByText('Output simulasi · AWAITING_HUMAN_APPROVAL', { exact: true }).waitFor();
    assert.match(await inspector.innerText(), /AGT-05 · COMPLETED/);
    assert.match(await inspector.innerText(), /Biaya aktual USD 0/);
    await inspector.getByLabel('Sumber', { exact: true }).selectOption('ACTUAL');
    await inspector.getByText('Snapshot resmi v1.19 belum diimpor.', { exact: true }).waitFor();
    assert.ok(await inspector.getByRole('button', { name: 'Jalankan simulasi' }).isDisabled());
    assert.equal(await inspector.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
  });
}
