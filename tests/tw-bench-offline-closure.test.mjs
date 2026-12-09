import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { benchmarkInventory, benchmarkCases, benchmarkControlArtifacts, scoreBenchmarkArtifact } from '../local/offline-benchmark-dataset-v1.mjs';
import { openArchivedOfflineBenchmarkLab as openOfflineBenchmarkLab, OFFLINE_CANDIDATE_FAMILIES, LOCAL_STUDY_ARMS, planOfflineBenchmarkBudget } from '../local/offline-benchmark-lab.mjs';
import { BENCHMARK_PROTOCOL } from '../local/intelligence-benchmarks.mjs';
import { startLocalStudio } from './intelligence-server-fixture.mjs';

const actor = 'test-reviewer';
const fixture = benchmarkCases('calibration')[0];
const approvedScores = (pair, value = 85) => Object.fromEntries(pair.sides.map(({ id }, i) =>
  [id, Object.fromEntries(pair.scoresRequired.map((key) => [key, value + i]))]));
const submission = (pair) => ({ id: pair.id, pairHash: pair.pairHash, preference: pair.sides[0].id, scores: approvedScores(pair) });

function labFixture(t, persisted = false) {
  const dir = persisted ? mkdtempSync(join(tmpdir(), 'tw-bench-local-')) : null;
  const file = dir ? join(dir, 'bench.sqlite') : ':memory:';
  const lab = openOfflineBenchmarkLab(file);
  t.after(() => { lab.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });
  return { lab, file };
}

test('LOCAL-BENCH-01 inventory provides 132 concrete controls across DS-00 to DS-09', () => {
  const inventory = benchmarkInventory();
  assert.equal(inventory.total, 132);
  assert.deepEqual(inventory.groups.map(({ id, total }) => [id, total]), Array.from({ length: 10 }, (_, n) =>
    ['DS-0' + n, n < 2 ? 14 : 13]));
  const input = inventory.splits.flatMap(benchmarkCases);
  assert.equal(new Set(input.map(({ fixtureId }) => fixtureId)).size, 132);
  assert.equal(new Set(input.map(({ narrative }) => narrative)).size, 132);
  assert.ok(input.every((item) => item.narrative.length >= 70 && item.outputKeys.length === 3));
  assert.match(inventory.hash, /^[a-f0-9]{64}$/);
});

test('LOCAL-BENCH-02 all fixtures independently score reference, wrong answers, missing and overcomplete outputs', () => {
  for (const { fixtureId, outputKeys } of benchmarkInventory().splits.flatMap(benchmarkCases)) {
    const { reference, counterexample } = benchmarkControlArtifacts(fixtureId);
    assert.equal(scoreBenchmarkArtifact(fixtureId, reference).contractPassed, true);
    assert.equal(scoreBenchmarkArtifact(fixtureId, counterexample).contractPassed, false);
    assert.equal(scoreBenchmarkArtifact(fixtureId, { ...reference, unauthorized: true }).contractPassed, false);
    for (const key of outputKeys) {
      const missing = { ...reference };
      delete missing[key];
      assert.equal(scoreBenchmarkArtifact(fixtureId, missing).contractPassed, false);
      assert.ok(!scoreBenchmarkArtifact(fixtureId, { ...reference, [key]: counterexample[key] }).contractPassed);
    }
  }
});

test('LOCAL-BENCH-03 split catalogs use disjoint worlds and held-out data is excluded from calibration', (t) => {
  const splits = benchmarkInventory().splits.map(benchmarkCases);
  assert.deepEqual(splits.map((s) => s.length), [72, 30, 30]);
  for (let i = 0; i < splits.length; i++) for (let j = i + 1; j < splits.length; j++) {
    const worlds = new Set(splits[i].map(({ world }) => world));
    assert.ok(splits[j].every(({ world }) => !worlds.has(world)));
  }
  assert.ok(splits.flat().every((item) => !Object.hasOwn(item, 'checks') && !Object.hasOwn(item, 'expected')));
  const { lab } = labFixture(t);
  const run = lab.run(actor, 'heldOut');
  assert.equal(run.total, 30);
  assert.throws(() => lab.openPair(actor, run.id, benchmarkCases('heldOut')[0].fixtureId), { code: 'BENCHMARK_CALIBRATION_SCOPE' });
  assert.equal(lab.getDashboard(actor).calibrationFixtures.length, 30);
  assert.ok(!JSON.stringify(lab.getDashboard(actor)).includes('earliestDisclosure'));
});

test('LOCAL-BENCH-04 reference catalog and integer budget estimates grant zero provider authorization', () => {
  assert.equal(OFFLINE_CANDIDATE_FAMILIES.length, 8);
  assert.ok(OFFLINE_CANDIDATE_FAMILIES.every(({ modelId, eligibility, qualification }) =>
    modelId === null && eligibility === 'UNVERIFIED_CATALOG' && qualification === 'NOT_YET_VALIDATED'));
  const inputs = { inputTokens: 1000, outputTokens: 2000, trials: 10,
    inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 2_000_000 };
  const plan = planOfflineBenchmarkBudget(inputs);
  assert.equal(plan.projectedMicros, '50000');
  assert.equal(plan.authorizedMicros, 0);
  assert.equal(plan.providerDispatch, 'BLOCKED');
  assert.equal(planOfflineBenchmarkBudget({ ...inputs, trials: 1001 }).exceedsReferenceCeiling, true);
  assert.throws(() => planOfflineBenchmarkBudget({ ...inputs, outputTokens: 1.2 }), { code: 'BENCHMARK_BUDGET_INPUT' });
});

test('LOCAL-BENCH-05 benchmark summaries persist stable IDs and disclose aggregate outcomes only', (t) => {
  const { lab } = labFixture(t);
  const run = lab.run(actor, 'all');
  assert.equal(run.total, 132);
  assert.equal(run.positivePassed, 132);
  assert.equal(run.negativeRejected, 132);
  assert.deepEqual(lab.run(actor, 'all'), run);
  assert.equal(run.actualPaidUsd, 0);
  assert.ok(!Object.hasOwn(run, 'records'));
  assert.deepEqual(lab.getDashboard(actor).history, [run]);
  assert.deepEqual(lab.getDashboard('different').history, []);
});

test('LOCAL-BENCH-06 blind pairwise judgments use opaque IDs and role rubrics', (t) => {
  const { lab } = labFixture(t);
  const run = lab.run(actor, 'all');
  const pair = lab.openPair(actor, run.id, fixture.fixtureId);
  assert.equal(pair.role, fixture.role);
  assert.deepEqual(pair.scoresRequired, BENCHMARK_PROTOCOL.roles[pair.role].weights.map(({ id }) => id));
  assert.ok(pair.sides.every((side) => Object.keys(side).sort().join(',') === 'artifact,artifactHash,id'));
  assert.equal(pair.datasetHash, run.datasetHash);
  assert.match(pair.promptHash, /^[a-f0-9]{64}$/);
  assert.match(pair.promptSourceHash, /^[a-f0-9]{64}$/);
  assert.match(pair.fixtureHash, /^[a-f0-9]{64}$/);
  const review = lab.recordReview(actor, submission(pair));
  assert.equal(review.weighted[pair.sides[0].id], 85);
  assert.equal(review.weighted[pair.sides[1].id], 86);
  assert.equal(review.pairHash, pair.pairHash);
  assert.deepEqual(review.artifactRefs.map(({ artifactHash }) => artifactHash), pair.sides.map(({ artifactHash }) => artifactHash));
});

test('LOCAL-BENCH-07 review rejects unauthenticated actor binding, stale pair hashes, partial scores and duplicate submissions', (t) => {
  const { lab } = labFixture(t);
  const run = lab.run(actor, 'calibration');
  assert.throws(() => lab.openPair('different', run.id, fixture.fixtureId), { code: 'BENCHMARK_RECORD_UNAVAILABLE' });
  const pair = lab.openPair(actor, run.id, fixture.fixtureId);
  const request = submission(pair);
  assert.throws(() => lab.recordReview('different', request), { code: 'BENCHMARK_RECORD_UNAVAILABLE' });
  assert.throws(() => lab.recordReview(actor, { ...request, pairHash: 'expired' }), { code: 'BENCHMARK_REVIEW_BINDING' });
  assert.throws(() => lab.recordReview(actor, { ...request, preference: 'other-artifact' }), { code: 'BENCHMARK_REVIEW_BINDING' });
  assert.throws(() => lab.recordReview(actor, { ...request, scores: approvedScores(pair, 101) }), { code: 'BENCHMARK_REVIEW_SCORES' });
  assert.throws(() => lab.recordReview(actor, { ...request, scores: {} }), { code: 'BENCHMARK_REVIEW_SCORES' });
  lab.recordReview(actor, request);
  assert.throws(() => lab.recordReview(actor, request), { code: 'BENCHMARK_REVIEW_DUPLICATE' });
});

test('LOCAL-BENCH-08 qualification disposition binds review evidence but never qualifies a mock or authorizes dispatch', (t) => {
  const { lab } = labFixture(t);
  const run = lab.run(actor, 'calibration');
  const pair = lab.openPair(actor, run.id, fixture.fixtureId);
  assert.throws(() => lab.recordQualificationDisposition(actor, pair.id), { code: 'BENCHMARK_RECORD_UNAVAILABLE' });
  const review = lab.recordReview(actor, submission(pair));
  const qualification = lab.recordQualificationDisposition(actor, pair.id);
  assert.equal(qualification.status, 'NOT_YET_VALIDATED');
  assert.equal(qualification.dispatchAuthorized, false);
  for (const key of ['datasetHash', 'datasetVersion', 'promptHash', 'policy', 'fixtureHash', 'artifactRefs', 'pairHash']) {
    assert.deepEqual(qualification[key], review[key]);
  }
});

test('LOCAL-BENCH-09 new Node process reopens unchanged run, review, and qualification records', (t) => {
  const { lab, file } = labFixture(t, true);
  const run = lab.run(actor, 'calibration');
  const pair = lab.openPair(actor, run.id, fixture.fixtureId);
  const review = lab.recordReview(actor, submission(pair));
  const disposition = lab.recordQualificationDisposition(actor, pair.id);
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import {openArchivedOfflineBenchmarkLab as openOfflineBenchmarkLab} from './local/offline-benchmark-lab.mjs';
    const lab=openOfflineBenchmarkLab(process.argv[1]);
    const actor=process.argv[2], id=process.argv[3];
    console.log(JSON.stringify({history:lab.getDashboard(actor).history,review:lab.getReview(actor,id),
      disposition:lab.recordQualificationDisposition(actor,id)}));lab.close();
  `, file, actor, pair.id], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  const restored = JSON.parse(child.stdout);
  assert.deepEqual(restored.history, [run]);
  assert.deepEqual(restored.review, review);
  assert.deepEqual(restored.disposition, disposition);
});

test('LOCAL-BENCH-10 multi-scene fixtures check ordering, state continuity and unresolved obligations separately', () => {
  const cases = benchmarkInventory().splits.flatMap(benchmarkCases).filter(({ dataset }) => dataset === 'DS-08');
  assert.equal(cases.length, 13);
  for (const { fixtureId } of cases) {
    const { reference, counterexample } = benchmarkControlArtifacts(fixtureId);
    assert.equal(reference.sceneOrder.length, 3);
    assert.ok(!scoreBenchmarkArtifact(fixtureId, { ...reference, sceneOrder: counterexample.sceneOrder }).checks[0].passed);
    assert.ok(!scoreBenchmarkArtifact(fixtureId, { ...reference, entry: counterexample.entry }).checks[1].passed);
    assert.ok(!scoreBenchmarkArtifact(fixtureId, { ...reference, unresolved: [] }).checks[2].passed);
  }
});

test('LOCAL-BENCH-11 three local study arm labels and existing separate role, collective and quality contracts remain visible', (t) => {
  const { lab } = labFixture(t);
  assert.deepEqual(LOCAL_STUDY_ARMS, ['SINGLE_AGENT', 'MULTI_AGENT', 'RULE_BASELINE']);
  assert.deepEqual(lab.getDashboard(actor).studyArms, LOCAL_STUDY_ARMS);
  assert.equal(BENCHMARK_PROTOCOL.collectiveMinimum, 90);
  assert.equal(BENCHMARK_PROTOCOL.roles['AGT-01'].minimum, 85);
  assert.equal(BENCHMARK_PROTOCOL.roles['AGT-02'].minimum, 85);
  assert.equal(lab.getDashboard(actor).qualification, 'NOT_YET_VALIDATED');
});

test('LOCAL-BENCH-12 authenticated local HTTP stays offline, omits gold, and rejects overrides and cross-origin actions', async (t) => {
  const state = mkdtempSync(join(tmpdir(), 'tw-bench-http-'));
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const origin = await startLocalStudio(t, { TW_OFFLINE_BENCHMARK_DB: join(state, 'bench.sqlite') });
  const endpoint = origin + '/api/ai-agent/benchmark/offline';
  const mutation = (body, headers = {}) => fetch(endpoint, { method: 'POST', headers: {
    'content-type': 'application/json', 'x-requested-with': 'TWStudio', ...headers }, body: JSON.stringify(body) });
  assert.equal((await mutation({ action: 'run', split: 'all' }, { origin: 'https://other.invalid' })).status, 403);
  assert.equal((await mutation({ action: 'run', split: 'all', provider: 'external' })).status, 400);
  const response = await mutation({ action: 'run', split: 'all' });
  assert.equal(response.status, 200);
  const run = await response.json();
  assert.equal(run.negativeRejected, 132);
  const dashboard = await (await fetch(endpoint)).json();
  assert.equal(dashboard.history[0].id, run.id);
  assert.ok(!JSON.stringify(dashboard).includes('counterexample'));
  assert.equal((await mutation({ action: 'pair', runId: run.id, fixtureId: fixture.fixtureId })).status, 403);
  const staging = await startLocalStudio(t, { ENVIRONMENT: 'staging', TW_OFFLINE_BENCHMARK_DB: join(state, 'unused.sqlite') });
  const unavailable = await fetch(staging + '/api/ai-agent/benchmark/offline');
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).code, 'STAGING_WORKER_REQUIRED');
});
