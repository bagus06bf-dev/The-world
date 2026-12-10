import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright-core';
import { startLocalStudio } from './intelligence-server-fixture.mjs';
import { longFormReference } from '../local/offline-benchmark-long-form.mjs';
import { MANUSCRIPT_WEIGHTS } from '../local/intelligence-specification.mjs';

const endpoint = '/api/ai-agent/benchmark/offline';
const fixtureId = 'DS-07-case-03';
const preloader = fileURLToPath(new URL('./local-benchmark-google-fixture.mjs', import.meta.url));

async function newPage(browser, viewport, origin) {
  const page = await browser.newPage(viewport);
  page.setDefaultTimeout(7000);
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  return page;
}

async function openBenchmark(page, { origin, stderr }) {
  const login = await page.request.get(origin + '/api/auth/google/login', { maxRedirects: 0 });
  assert.equal(login.status(), 302);
  const authorize = new URL(login.headers().location);
  assert.equal(authorize.origin, 'https://accounts.google.com');
  const callback = new URL(authorize.searchParams.get('redirect_uri'));
  assert.equal(callback.origin, origin);
  callback.searchParams.set('state', authorize.searchParams.get('state'));
  callback.searchParams.set('code', authorize.searchParams.get('nonce'));
  const callbackResult = await page.request.get(callback.href, { maxRedirects: 0 });
  assert.equal(callbackResult.status(), 302, await callbackResult.text() + '\n' + stderr());
  assert.equal(callbackResult.headers().location, '/?auth_login=google');
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  const status = await page.request.get(origin + '/api/status');
  assert.equal((await status.json()).user.email, 'reviewer@example.test');
  await page.waitForFunction(() => !!window.TWAiControlCenter);
  await page.evaluate(() => window.TWAiControlCenter.open('benchmark'));
  await page.getByRole('button', { name: 'Muat inventaris lokal' }).click();
  const reference = page.getByLabel('Referensi prosa sintetis');
  await reference.selectOption(fixtureId);
  const response = page.waitForResponse((result) => result.url().endsWith(endpoint) && result.request().method() === 'POST');
  await page.getByRole('button', { name: 'Buka rubrik naskah' }).click();
  const opened = await response;
  assert.equal(opened.status(), 200);
  return opened.json();
}

for (const [name, viewport] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['Android', devices['Pixel 7']]]) {
  test('TARGETED-DEMO04 authenticated Chromium scores, isolates and restores literary review on ' + name, { timeout: 35000 }, async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'tw-bench-review-'));
    const db = join(directory, 'bench.sqlite');
    t.after(() => rm(directory, { recursive: true, force: true }));
    const env = { TW_OFFLINE_BENCHMARK_DB: db, REQUIRE_AUTH: 'true', GOOGLE_CLIENT_ID: 'tw-offline-browser-fixture',
      GOOGLE_CLIENT_SECRET: 'browser-fixture-only', GOOGLE_ALLOWED_EMAILS: 'reviewer@example.test' };
    const options = { withHandle: true, nodeArgs: ['--import', preloader] };
    const first = await startLocalStudio(t, env, options);
    const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || chromium.executablePath(), args: ['--no-sandbox'] });
    t.after(() => browser.close());
    const page = await newPage(browser, viewport, first.origin);
    const headers = (origin) => ({ origin, 'x-requested-with': 'TWStudio' });
    const unauthorized = await page.request.post(first.origin + endpoint, { headers: headers(first.origin), data: { action: 'literary-reference', fixtureId } });
    assert.equal(unauthorized.status(), 401);

    const reference = await openBenchmark(page, first);
    assert.deepEqual(reference.segmentReviews, []);
    assert.equal(await page.locator('.aicc-literary-manuscript').textContent(), longFormReference(fixtureId).artifact.text);
    await page.getByText('Master Manuscript Quality Rubric. Kalibrasi manusia masih menunggu.').waitFor();
    for (const [criterion, weight] of Object.entries(MANUSCRIPT_WEIGHTS)) {
      await page.getByText(criterion + ' · ' + weight + '%', { exact: true }).waitFor();
    }
    assert.equal(await page.locator('.aicc-literary-manuscript').evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);

    const call = async (data) => page.request.post(first.origin + endpoint, { headers: headers(first.origin), data });
    const run = await (await call({ action: 'run', split: 'calibration' })).json();
    const blind = await (await call({ action: 'pair', runId: run.id, fixtureId })).json();
    assert.equal(blind.sides.length, 2);
    assert.ok(blind.sides.every(({ id, artifactHash }) => id && artifactHash));
    assert.ok(!JSON.stringify(blind).includes('PAIR_MAPPING'));
    assert.ok(blind.sides.every((side) => !Object.hasOwn(side, 'control')));
    assert.equal((await call({ action: 'reveal', id: blind.id })).status(), 404);
    assert.equal((await call({ action: 'literary-reference', fixtureId: 'DS-07-case-08' })).status(), 404);
    const scores = Object.fromEntries(Object.keys(MANUSCRIPT_WEIGHTS).map((key, index) => [key, 70 + index * 2]));
    const segmentId = reference.evaluation.segments[0].id;
    const candidate = { action: 'segment-review', fixtureId, artifactHash: reference.artifact.hash,
      artifactVersion: reference.artifact.version, rubricVersion: reference.rubricVersion,
      sourceSnapshot: reference.sourceSnapshot, segmentId, reviewMode: 'SIMULATED_REVIEW', scores };
    assert.equal((await call({ ...candidate, rubricVersion: 'old-rubric' })).status(), 409);
    assert.equal((await call({ ...candidate, artifactVersion: reference.artifact.version + 1 })).status(), 409);
    const form = page.locator('#aicc-offline-segment-review');
    for (const [id, score] of Object.entries(scores)) await form.locator('input[name="' + id + '"]').fill(String(score));
    await form.getByLabel('Jenis review').selectOption('SIMULATED_REVIEW');
    const submission = page.waitForResponse((result) => result.url().endsWith(endpoint) && result.request().method() === 'POST');
    await form.getByRole('button', { name: 'Simpan skor segmen' }).click();
    const storedResponse = await submission;
    assert.equal(storedResponse.status(), 200);
    const stored = await storedResponse.json();
    const weighted = Object.entries(MANUSCRIPT_WEIGHTS).reduce((sum, [id, weight]) => sum + scores[id] * weight / 100, 0);
    assert.ok(Math.abs(stored.weighted - weighted) < 1e-10);
    assert.equal(stored.rubricVersion, reference.rubricVersion);
    assert.deepEqual(stored.artifact, { id: reference.artifact.id, version: reference.artifact.version, hash: reference.artifact.hash });
    assert.equal(stored.reviewMode, 'SIMULATED_REVIEW');
    await page.getByText('Skor berbobot ' + weighted.toFixed(2) + '/100', { exact: false }).waitFor();

    await first.stop();
    const second = await startLocalStudio(t, env, options);
    const reopened = await newPage(browser, viewport, second.origin);
    const recovered = await openBenchmark(reopened, second);
    assert.deepEqual(recovered.segmentReviews, [stored]);
    await reopened.getByText('Skor berbobot ' + weighted.toFixed(2) + '/100', { exact: false }).waitFor();
  });
}
