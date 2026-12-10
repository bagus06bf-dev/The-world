import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { startLocalStudio } from './intelligence-server-fixture.mjs';
import { CHAPTER_MODELS } from '../local/chapter-model-config.mjs';
import { createSyntheticKnowledgeStore } from '../worker/intelligence-fixtures.js';

const route = '/api/ai-agent/intelligence';
const chapterId = 'N030';
const original = 'Draf pembanding rekaan. Teks ini harus tetap persis.';

test('one Studio command produces and reopens a full synthetic chapter through all five roles', { timeout: 45000 }, async t => {
  const state = await mkdtemp(join(tmpdir(), 'tw-chapter-command-'));
  t.after(() => rm(state, { recursive: true, force: true }));
  const data = join(state, 'data');
  await mkdir(join(data, 'chapters'), { recursive: true });
  const biblePath = join(data, 'bible.md');
  const chapterPath = join(data, 'chapters', chapterId + '.json');
  const bible = '# Story Bible rekaan\n\n# Volume 8 — Kartu sintetis\n\n## A. Kartu Bab\n\n' +
    '### N030 — Pintu yang Belum Dibuka\n\nLina bertemu kembali dengan Bagus.';
  const draft = JSON.stringify({ id: chapterId, title: 'Draf pembanding', content: original });
  await Promise.all([writeFile(biblePath, bible), writeFile(chapterPath, draft),
    writeFile(join(data, 'workspace.json'), JSON.stringify({ lastChapter: chapterId }))]);
  const env = { TW_TEST_DATA_DIR: data, TW_INTELLIGENCE_DB: join(state, 'workflow.sqlite'),
    AI_LIVE_ENABLED: 'false', AI_LIVE_OPENROUTER: 'false', AI_LIVE_SMOKE_ENABLED: 'false',
    OPENROUTER_API_KEY: '', OPENROUTER_MANAGEMENT_KEY: '', OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '', GEMINI_API_KEY: '' };
  const studio = await startLocalStudio(t, env, { withHandle: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || chromium.executablePath(), args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => t.diagnostic(error.message));
  page.setDefaultTimeout(10000);
  let origin = studio.origin;
  const writes = [];
  const commands = [];
  await page.route('**/*', context => {
    const request = context.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return context.abort();
    if (request.method() !== 'GET' && /^\/api\/(?:chapters\/|bible)/.test(url.pathname)) writes.push(url.pathname);
    if (url.pathname === route + '/run' && request.method() === 'POST') commands.push(request.postDataJSON());
    return context.continue();
  });
  const openPanel = async () => {
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('.nav-item[data-view="writer"]').click();
    await page.locator('#wr-ai-toggle-btn').click();
    return page.locator('#ai-chat-input');
  };
  const api = async (path, query) => {
    const url = new URL(route + '/' + path, origin);
    url.search = new URLSearchParams(query);
    const res = await fetch(url);
    const result = await res.json();
    assert.equal(res.status, 200, JSON.stringify(result));
    return result;
  };
  const field = await openPanel();
  const started = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === route + '/run');
  await field.fill('Mulai menulis Bab 30');
  await page.getByRole('button', { name: 'Kirim', exact: true }).click();
  const accepted = await started;
  assert.equal(accepted.status(), 202);
  const receipt = await accepted.json();
  assert.equal(receipt.status, 'RECEIVED');
  assert.equal(receipt.chapter, chapterId);
  const finalResult = page.waitForResponse(async response => {
    if (new URL(response.url()).pathname !== route + '/chapter-progress' || !response.ok()) return false;
    return !(await response.json()).active;
  });
  const progress = await (await finalResult).json();
  assert.equal(progress.status, 'AWAITING_HUMAN_APPROVAL', JSON.stringify(progress));
  assert.equal(progress.actualPaidUsd, 0);
  assert.ok(progress.proposal.words >= 3000 && progress.proposal.words <= 5000);
  const resolved = page.locator('[data-chapter-draft]');
  await resolved.waitFor();
  const chapterText = await resolved.textContent();
  assert.match(chapterText, /Lina bertemu kembali dengan Bagus\./);
  assert.match(chapterText, /Lina menagih janji Bagus\./);
  const details = await api('detail', { runId: receipt.id });
  const byCode = Object.fromEntries(details.tasks.map(task => [task.code, task]));
  const ref = code => byCode[code].contract.outputArtifactRef;
  const ledger = new DatabaseSync(env.TW_INTELLIGENCE_DB, { readOnly: true });
  const dependency = ledger.prepare('SELECT 1 FROM artifact_dependency WHERE artifact_id=? AND input_id=?');
  const used = (code, artifact) => assert.ok(dependency.get(ref(code), artifact), code);
  t.after(() => ledger.close());
  assert.equal(details.tasks.length, 5);
  assert.equal(details.attempts.length, 5);
  for (const stage of CHAPTER_MODELS) {
    const task = byCode[stage.code];
    assert.equal(task.state, 'DONE', stage.code);
    assert.ok(ref(stage.code), stage.code);
    const proof = details.registry.find(item => item.id === ref(stage.code)).payload;
    assert.equal(proof.receipt.model, stage.model);
    assert.equal(proof.receipt.endpoint, stage.tag);
    assert.equal(proof.receipt.costUsd, 0);
    assert.match(proof.receipt.requestHash, /^[0-9a-f]{64}$/);
    assert.ok(progress.tasks.some(item => item.agent === stage.id && item.model === stage.model && item.endpoint === stage.tag));
  }
  used('AUTHOR', ref('PLAN'));
  used('GUARDIAN', ref('AUTHOR'));
  used('EDITOR', ref('AUTHOR'));
  used('EDITOR', ref('GUARDIAN'));
  used('AUDIT_BLIND', progress.proposal.id);
  used('AUDIT_BLIND', ref('EDITOR'));
  const payload = code => details.registry.find(item => item.id === ref(code)).payload;
  const guardian = payload('GUARDIAN');
  assert.deepEqual(guardian.checks.map(({ status, evidenceRef }) => [status, evidenceRef]), [
    ['COCOK', 'bible#v1'], ['BERTENTANGAN', 'bible#v1'], ['BELUM_TERCATAT', null]
  ]);
  assert.match(guardian.checks[2].message, /bukti belum cukup/i);
  const activeCanon = (await createSyntheticKnowledgeStore()).getActive().units;
  for (const check of guardian.checks.slice(0, 2)) {
    const evidence = activeCanon.find(unit => unit.knowledge_id === check.evidenceRef);
    assert.equal(evidence.authority_status, 'LOCKED_CANON');
    assert.ok(evidence.text.includes(check.evidenceQuote));
  }
  assert.deepEqual(payload('EDITOR').reviewedCases, guardian.checks.map(item => item.caseId));
  assert.deepEqual(payload('EDITOR').contextSources, []);
  for (const source of ['card-n030#n030', 'bible#v1', 'archive-n029#N029']) assert.ok(payload('AUTHOR').contextSources.includes(source), source);
  assert.equal(details.quality.verdict, 'PASS');
  assert.equal(details.approval.artifactId, progress.proposal.id);
  const originalAuthor = details.artifacts.find(item => item.id === ref('AUTHOR')).text;
  assert.equal(payload('EDITOR').finalDraftHash, payload('AUDIT_BLIND').finalDraftHash);
  assert.equal(chapterText, originalAuthor.replace('Lentera mercusuar memakai listrik.', 'Lentera mercusuar memakai mekanisme manual.'));
  assert.notEqual(chapterText, originalAuthor);
  assert.ok(!chapterText.includes('dibuat oleh Sari'));
  await page.getByText('Hasil pemeriksaan kanon', { exact: true }).click();
  await page.getByText('KANON-BELUM · BELUM_TERCATAT · bukti belum cukup', { exact: true }).waitFor();
  assert.equal(await page.locator('#wr-editor').inputValue(), original);
  await studio.stop();
  origin = (await startLocalStudio(t, env)).toString();
  await openPanel();
  await page.getByRole('button', { name: 'Buka draf usulan Bab 030' }).click();
  await resolved.waitFor();
  assert.equal(await resolved.textContent(), chapterText);
  assert.equal(await page.locator('#wr-editor').inputValue(), original);
  assert.equal(await readFile(chapterPath, 'utf8'), draft);
  assert.equal(await readFile(biblePath, 'utf8'), bible);
  assert.deepEqual(writes, []);
  assert.deepEqual(commands, [{ command: 'Mulai menulis Bab 30' }]);
  t.diagnostic(`${progress.proposal.words} words; five roles; ${details.quality.verdict}; same artifact after Studio restart; USD ${progress.actualPaidUsd}`);
});
