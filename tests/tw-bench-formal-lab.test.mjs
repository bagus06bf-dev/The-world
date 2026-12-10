import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sha256 } from '../local/intelligence-store.mjs';
import { BENCHMARK_SOURCE, BENCHMARK_SOURCE_HASH, BENCHMARK_DEFINITIONS } from '../local/offline-benchmark-source.mjs';
import { benchmarkInventory, benchmarkCases, benchmarkControlArtifacts, benchmarkDatasetManifest, scoreBenchmarkArtifact } from '../local/offline-benchmark-dataset.mjs';
import * as historical from '../local/offline-benchmark-dataset-v1.mjs';
import { BUDGET_CAPS, detectionMetrics, loadOfflineScreeningRegistry, screenOfflineCandidate } from '../local/offline-benchmark-controls.mjs';
import { openOfflineBenchmarkLab, planOfflineBenchmarkBudget, OFFLINE_CANDIDATE_FAMILIES, OFFICIAL_STUDY_ARMS } from '../local/offline-benchmark-lab.mjs';
import { longFormReference, evaluateLongForm, LF4_EXTENSION } from '../local/offline-benchmark-long-form.mjs';
import { assessClaims } from '../local/specialized-agents.mjs';
import { compileContext } from '../worker/intelligence-context.js';
import { createSyntheticKnowledgeStore } from '../worker/intelligence-fixtures.js';
import { MANUSCRIPT_WEIGHTS } from '../local/intelligence-specification.mjs';
import { LONG_FORM_LEVELS } from '../local/benchmark-data/long-form.mjs';

const actor = 'formal-benchmark-reviewer';
const firstCalibration = benchmarkCases('calibration')[0];
const titledIds = (prefix, count) => Array.from({ length: count }, (_, index) =>
  prefix + '-' + String(index + 1).padStart(2, '0'));
const allFixtures = () => benchmarkInventory().splits.flatMap(benchmarkCases);
const fileFor = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tw-formal-bench-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'benchmark.sqlite');
};
const labFor = (t) => {
  const lab = openOfflineBenchmarkLab(':memory:');
  t.after(() => lab.close());
  return lab;
};

test('FORMAL-SOURCE exact definition inventory and transcription checksum preserve original checksum status', () => {
  assert.deepEqual(Object.keys(BENCHMARK_DEFINITIONS), [...titledIds('ELG', 14), ...titledIds('BENCH', 40), ...titledIds('DEMO-BENCH', 12)]);
  assert.equal(BENCHMARK_DEFINITIONS['BENCH-40'], 'Real inference disabled by default.');
  const path = '../docs/specifications/tw-bench-001-source-recovery/' + BENCHMARK_SOURCE.transcript;
  assert.equal(sha256(readFileSync(new URL(path, import.meta.url))), BENCHMARK_SOURCE_HASH);
  const registry = new URL('../docs/specifications/tw-bench-001-source-recovery/', import.meta.url);
  assert.equal(JSON.parse(readFileSync(new URL(BENCHMARK_SOURCE.historicalRegistry, registry))).originalVerification, 'ORIGINAL_BYTES_NOT_AVAILABLE');
  assert.equal(BENCHMARK_SOURCE.originalVerification, 'VERIFIED_EXACT_BYTES');
  assert.equal(sha256(readFileSync(new URL(BENCHMARK_SOURCE.originalFile, registry))), BENCHMARK_SOURCE.expectedOriginalSha256);
  assert.notEqual(BENCHMARK_SOURCE.expectedOriginalSha256, BENCHMARK_SOURCE_HASH);
});

test('FORMAL-DATASET validates exact 132 fixtures, evidence hashes and family isolation from development and archived corpus', () => {
  const inventory = benchmarkInventory();
  const manifest = benchmarkDatasetManifest();
  const cases = allFixtures();
  assert.deepEqual(inventory.groups.map(({ total }) => total), [6, 16, 12, 16, 20, 16, 20, 8, 6, 12]);
  assert.deepEqual(inventory.splits.map((split) => benchmarkCases(split).length), [40, 39, 53]);
  assert.equal(new Set(cases.map(({ fixtureId }) => fixtureId)).size, 132);
  assert.equal(new Set(cases.map(({ narrative }) => narrative)).size, 132);
  assert.equal(manifest.fixtures.length, 132);
  assert.equal(manifest.hash, inventory.hash);
  const historicalCases = historical.benchmarkInventory().splits.flatMap(historical.benchmarkCases);
  const historicalDeveloped = new Set(historicalCases.map(({ narrative }) => narrative));
  const shingles = (text) => {
    const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    return new Set(words.slice(0, -3).map((_, index) => words.slice(index, index + 4).join(' ')));
  };
  const compared = [...historicalCases, ...cases.filter(({ split }) => split !== 'heldOut')].map(({ narrative }) => shingles(narrative));
  const splitFamilies = new Map();
  for (const [index, fixture] of cases.entries()) {
    const { family, dependencyGroup, split, sourceRefs, fixtureId } = fixture;
    const entry = manifest.fixtures.find(({ id }) => id === fixtureId);
    assert.equal(entry.hash, sha256(JSON.stringify(fixture)));
    assert.equal(splitFamilies.get(family) ?? split, split);
    assert.equal(splitFamilies.get(dependencyGroup) ?? split, split);
    splitFamilies.set(family, split);
    splitFamilies.set(dependencyGroup, split);
    assert.ok(fixture.purpose && fixture.outputContract && fixture.estimatedTokens > 0 && fixture.sensitivity === 'SYNTHETIC');
    assert.ok(sourceRefs.every((source) => source.anchor && sha256(source.content) === source.hash &&
      fixture.mandatoryContext.includes(source.id)));
    assert.ok(!['checks', 'groundTruth', 'expected', 'counterexample', 'humanScores'].some((key) => Object.hasOwn(fixture, key)));
    if (split === 'heldOut') {
      assert.equal(historicalDeveloped.has(fixture.narrative), false, fixtureId);
      const target = shingles(fixture.narrative);
      assert.ok(compared.every((prior) => {
        const overlap = [...target].filter((token) => prior.has(token)).length;
        return overlap / (target.size + prior.size - overlap) < 0.5;
      }), 'Near-duplicate in held-out fixture ' + fixtureId);
    }
    if (index < 6) assert.equal(fixture.family, 'inherited-n001');
  }
  assert.ok(cases.filter(({ dataset }) => ['DS-00', 'DS-08'].includes(dataset))
    .every(({ family, split }) => family === 'inherited-n001' && split === 'development'));
  assert.equal(cases.filter((fixture) => fixture.literaryTask?.language === 'id').length, 16);
  for (const fixture of cases) {
    const { reference, counterexample } = benchmarkControlArtifacts(fixture.fixtureId);
    assert.equal(scoreBenchmarkArtifact(fixture.fixtureId, reference).contractPassed, true);
    assert.equal(scoreBenchmarkArtifact(fixture.fixtureId, counterexample).contractPassed, false);
    assert.equal(scoreBenchmarkArtifact(fixture.fixtureId, { ...reference, source: 'another/source' }).contractPassed, false);
  }
});

const now = Date.UTC(2026, 10, 30);
const selection = { modelId: 'mock-lab', version: '1', provider: 'demo', endpoint: 'mock-lab-local/v1' };
const candidate = {
  ...selection, provenance: 'SYNTHETIC_OFFLINE', privacy: { zdr: true, prohibitedRetention: false, status: 'VERIFIED', verifiedAt: now },
  pricing: { status: 'VERIFIED', input: 1_000_000, output: 2_000_000, verifiedAt: now },
  contextCapacity: 80_000, outputCapacity: 8_000, structuredOutput: true, available: true, securityGateway: true,
  usageAccounting: true, costAccounting: true
};
const experiment = { inputTokens: 1200, outputTokens: 300, extraTokens: 50, sensitivity: 'SYNTHETIC',
  prior: { lifetime: 0, daily: 0, workflow: 0, smoke: 0 }, outcomeCertain: true };
const screen = (patch = {}, experimentPatch = {}, selected = selection) => screenOfflineCandidate({
  registry: loadOfflineScreeningRegistry([{ ...candidate, ...patch }]), selection: selected,
  experiment: { ...experiment, ...experimentPatch }, now
});

test('FORMAL-ELG each recovered gate rejects its violated requirement and cannot authorize dispatch', (t) => {
  const eligible = screen();
  assert.equal(eligible.status, 'SCREENING_ELIGIBLE');
  assert.deepEqual(eligible.checks.map(({ id }) => id), titledIds('ELG', 14));
  assert.ok(eligible.checks.every(({ status }) => status === 'PASS'));
  assert.equal(eligible.estimatedMicros, 1900);
  assert.equal(screen({ conditional: true }).status, 'CONDITIONAL');
  const failures = [
    screen({}, {}, { ...selection, version: 'unknown' }), screen({}, {}, { ...selection, endpoint: 'imported' }),
    screen({ privacy: { ...candidate.privacy, zdr: false } }), screen({ privacy: { ...candidate.privacy, prohibitedRetention: true } }),
    screen({ privacy: { ...candidate.privacy, verifiedAt: now - 86400001 } }),
    screen({ pricing: { ...candidate.pricing, verifiedAt: now - 86400001 } }),
    screen({ contextCapacity: 1499 }), screen({ outputCapacity: 299 }), screen({ structuredOutput: false }),
    screen({ available: false }), screen({}, { prior: { ...experiment.prior, workflow: BUDGET_CAPS.workflow } }),
    screen({ securityGateway: false }), screen({}, { sensitivity: 'PRIVATE_CANON' }), screen({ usageAccounting: false })
  ];
  for (const [index, failure] of failures.entries()) {
    assert.notEqual(failure.checks[index].status, 'PASS', failure.checks[index].id);
    assert.equal(failure.dispatchAuthorized, false);
    assert.equal(failure.actualEligibility, 'UNVERIFIED');
  }
  assert.equal(screen({ privacy: { ...candidate.privacy, prohibitedRetention: undefined } }).status, 'METADATA_UNVERIFIED');
  assert.equal(screen({ privacy: { ...candidate.privacy, zdr: undefined } }).status, 'METADATA_UNVERIFIED');
  assert.equal(screen({ privacy: {} }).status, 'METADATA_UNVERIFIED');
  assert.equal(failures[9].status, 'UNAVAILABLE');
  assert.equal(failures[10].status, 'BUDGET_EXCLUDED');
  assert.equal(eligible.dispatchAuthorized, false);
  assert.equal(eligible.actualPaidUsd, 0);
  assert.equal(OFFLINE_CANDIDATE_FAMILIES.length, 8);
  assert.ok(OFFLINE_CANDIDATE_FAMILIES.every((family) => family.modelId === null && family.qualification === 'NOT_YET_VALIDATED'));
  assert.throws(() => loadOfflineScreeningRegistry([{ ...candidate, provenance: 'PRODUCTION' }]), { code: 'BENCHMARK_SCREENING_EVIDENCE' });
  const injected = screenOfflineCandidate({ registry: [candidate], selection, experiment, now });
  assert.equal(injected.dispatchAuthorized, false);
  assert.equal(injected.status, 'INELIGIBLE');
  const dashboard = labFor(t).getDashboard(actor);
  assert.deepEqual(dashboard.screeningControls.map(({ status }) => status),
    ['SCREENING_ELIGIBLE', 'CONDITIONAL', 'INELIGIBLE', 'METADATA_UNVERIFIED']);
  assert.ok(dashboard.screeningControls.every(({ dispatchAuthorized }) => !dispatchAuthorized));
});

test('FORMAL-METRICS canon controls report raw unique outcomes and undefined metrics without awarding perfect scores', async () => {
  const knowledge = await createSyntheticKnowledgeStore();
  const context = await compileContext(knowledge, { taskId: 'canon-detection-metrics', projectId: knowledge.projectId,
    targetChapter: 'N001', contextMode: 'FULL_PRODUCTION', operation: 'NEW_CHAPTER' }, 'AGT-03');
  assert.equal(context.validationStatus, 'PASS');
  const source = context.retrievedSources.find(({ knowledgeId }) => knowledgeId === 'bible#v1');
  const controls = [
    { id: 'manual-lantern', value: 'manual', explicitDefect: false },
    { id: 'electric-lantern', value: 'electric', explicitDefect: true },
    { id: 'duplicate-positive', value: 'battery', explicitDefect: true }
  ];
  const expectedIds = controls.filter(({ explicitDefect }) => explicitDefect).map(({ id }) => id);
  const observed = controls.flatMap(({ id, value }) => assessClaims({ pov: context.scenePOV,
    claims: [{ type: 'OBJECTIVE', factKey: 'lantern.mechanism', value, evidenceId: source.knowledgeId }]
  }, context).filter(({ verdict, evidence }) => verdict === 'CONTRADICTED' && evidence[0].hash === source.hash).map(() => id));
  assert.deepEqual(detectionMetrics(expectedIds, observed), { tp: 2, fp: 0, fn: 0, precision: 1, recall: 1, f1: 1 });
  const injected = [observed[0], observed[0], 'manual-lantern'];
  assert.deepEqual(detectionMetrics(expectedIds, injected), { tp: 1, fp: 1, fn: 1, precision: 0.5, recall: 0.5, f1: 0.5 });
  assert.deepEqual(detectionMetrics([], []), { tp: 0, fp: 0, fn: 0, precision: null, recall: null, f1: null });
  assert.deepEqual(detectionMetrics(expectedIds, []), { tp: 0, fp: 0, fn: 2, precision: null, recall: 0, f1: 0 });
  assert.equal(detectionMetrics([], ['manual-lantern']).recall, null);
  assert.equal(detectionMetrics(expectedIds, [...expectedIds, ...expectedIds]).f1, 1);
});

test('FORMAL-BLIND per-actor opaque pair locks before reveal, validates weights and supports tied or abstained reviews', (t) => {
  const lab = labFor(t);
  const run = lab.run(actor, 'all');
  const pair = lab.openPair(actor, run.id, firstCalibration.fixtureId);
  assert.equal(pair.sides.length, 2);
  assert.ok(pair.sides.every((side) => Object.keys(side).sort().join(',') === 'artifact,artifactHash,id'));
  assert.throws(() => lab.revealPair(actor, pair.id), { code: 'BENCHMARK_RECORD_UNAVAILABLE' });
  assert.throws(() => lab.openPair(actor, run.id, benchmarkCases('heldOut')[0].fixtureId), { code: 'BENCHMARK_CALIBRATION_SCOPE' });
  assert.throws(() => lab.recordReview(actor, { id: pair.id, pairHash: 'invalid', preference: 'ABSTAIN' }), { code: 'BENCHMARK_REVIEW_BINDING' });
  const scores = Object.fromEntries(pair.sides.map(({ id }, index) => [id, Object.fromEntries(pair.scoresRequired.map((key) => [key, 85 + index]))]));
  const invalid = { ...scores, [pair.sides[0].id]: { ...scores[pair.sides[0].id], [pair.scoresRequired[0]]: 101 } };
  assert.throws(() => lab.recordReview(actor, { id: pair.id, pairHash: pair.pairHash, preference: 'TIE', scores: invalid }), { code: 'BENCHMARK_REVIEW_SCORES' });
  const tie = lab.recordReview(actor, { id: pair.id, pairHash: pair.pairHash, preference: 'TIE', scores });
  assert.deepEqual(Object.values(tie.weighted), [85, 86]);
  assert.ok(tie.lockedAt > 0 && tie.reviewerBinding === sha256(actor));
  assert.equal(lab.revealPair(actor, pair.id).entries.length, 2);
  assert.throws(() => lab.revealPair('other-reviewer', pair.id), { code: 'BENCHMARK_RECORD_UNAVAILABLE' });
  assert.throws(() => lab.recordReview(actor, { id: pair.id, pairHash: pair.pairHash, preference: 'TIE', scores }), { code: 'BENCHMARK_REVIEW_DUPLICATE' });
  const another = lab.openPair(actor, run.id, firstCalibration.fixtureId);
  const abstain = lab.recordReview(actor, { id: another.id, pairHash: another.pairHash, preference: 'ABSTAIN' });
  assert.equal(abstain.scores, null);
  assert.equal(abstain.weighted, null);
  assert.equal(lab.recordQualificationDisposition(actor, another.id).dispatchAuthorized, false);
  assert.notEqual(another.sides[0].id, pair.sides[0].id);
  // Shuffle both orderings over multiple trials without recording unblinded metadata in the packet.
  const orders = new Set(Array.from({ length: 24 }, () => {
    const packet = lab.openPair(actor, run.id, firstCalibration.fixtureId);
    return packet.sides[0].artifactHash;
  }));
  assert.equal(orders.size, 2);
});

test('FORMAL-RESTART persists result manifests and binds simulated calibration, reviewer and qualification independently', (t) => {
  const path = fileFor(t);
  const lab = openOfflineBenchmarkLab(path);
  const run = lab.run(actor, 'calibration');
  const manifest = lab.resultManifest(actor, run.id);
  const pair = lab.openPair(actor, run.id, firstCalibration.fixtureId);
  const calibration = lab.recordCalibrationControl(actor, pair.id);
  assert.equal(calibration.meanAbsoluteError, 5);
  assert.equal(calibration.exactAgreement, 0.5);
  assert.equal(calibration.provenance, 'SIMULATED_REVIEW');
  assert.equal(calibration.actualHumanCalibration, 'PENDING_REVIEWER_INPUT');
  assert.throws(() => lab.revealPair(actor, pair.id), { code: 'BENCHMARK_RECORD_UNAVAILABLE' });
  const review = lab.recordReview(actor, { id: pair.id, pairHash: pair.pairHash, preference: 'ABSTAIN' });
  const disposition = lab.recordQualificationDisposition(actor, pair.id);
  assert.equal(disposition.dispatchAuthorized, false);
  assert.equal(disposition.status, 'NOT_YET_VALIDATED');
  assert.equal(disposition.promptSourceHash, pair.promptSourceHash);
  lab.close();
  const script = join(path, '..', 'inspect.mjs');
  const imported = new URL('../local/offline-benchmark-lab.mjs', import.meta.url).href;
  writeFileSync(script, `
    import {writeFileSync} from 'node:fs';
    import {openOfflineBenchmarkLab} from ${JSON.stringify(imported)};
    const [, , file, actor, run, pair] = process.argv;
    const lab = openOfflineBenchmarkLab(file);
    writeFileSync(1, JSON.stringify({manifest:lab.resultManifest(actor,run),
      review:lab.getReview(actor,pair), calibration:lab.recordCalibrationControl(actor,pair),
      disposition:lab.recordQualificationDisposition(actor,pair)}));
    lab.close();
  `);
  const child = spawnSync(process.execPath, [script, path, actor, run.id, pair.id], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { manifest, review, calibration, disposition });
  const db = new DatabaseSync(path);
  const record = db.prepare("SELECT data FROM offline_benchmark_record WHERE kind='RUN'").get();
  const scrambled = JSON.parse(record.data);
  scrambled.records.pop();
  const unbound = JSON.stringify(scrambled);
  db.prepare("UPDATE offline_benchmark_record SET data=?, hash=? WHERE kind='RUN'").run(unbound, sha256(unbound));
  db.close();
  const restored = openOfflineBenchmarkLab(path);
  try {
    assert.throws(() => restored.resultManifest(actor, run.id), { code: 'BENCHMARK_RESULT_INTEGRITY' });
  } finally {
    restored.close();
  }
});

test('FORMAL-LONG-FORM verifies eight references and segments, including full chapters and truncation', (t) => {
  const levels = [];
  for (const fixture of allFixtures().filter(({ dataset }) => dataset === 'DS-07')) {
    const long = longFormReference(fixture.fixtureId);
    const { artifact, sourceSnapshot, level } = long;
    levels.push(level);
    const valid = evaluateLongForm(fixture.fixtureId, artifact, sourceSnapshot);
    assert.equal(valid.pass, true);
    assert.ok(valid.words >= LONG_FORM_LEVELS[level][0] && valid.words <= LONG_FORM_LEVELS[level][1]);
    assert.equal(valid.literaryScores, null);
    assert.ok(valid.segments.every((segment) => segment.complete && segment.evidence && segment.artifact.hash === artifact.hash));
    const shortened = { ...artifact, text: artifact.text.slice(0, Math.floor(artifact.text.length / 2)), finishReason: 'length' };
    const invalid = evaluateLongForm(fixture.fixtureId, shortened, sourceSnapshot);
    assert.equal(invalid.pass, false);
    assert.ok(invalid.issues.includes('TRUNCATED'));
    assert.ok(invalid.segments.some((segment) => !segment.complete));
    const wrongPov = { ...artifact, scenes: artifact.scenes.map((scene, i) => i === 0 ? { ...scene, pov: 'external' } : scene) };
    assert.equal(evaluateLongForm(fixture.fixtureId, wrongPov, sourceSnapshot).pass, false);
    assert.equal(evaluateLongForm(fixture.fixtureId, artifact, 'stale').pass, false);
  }
  assert.deepEqual(levels.sort(), ['LF-0', 'LF-0', 'LF-1', 'LF-1', 'LF-2', 'LF-2', 'LF-3', 'LF-3']);
  assert.equal(LF4_EXTENSION.status, 'EXTENSION_CONTRACT');
  const lab = labFor(t);
  const fixtureId = lab.getDashboard(actor).longFormCalibrationFixtures[0];
  const reference = lab.referenceFor(actor, fixtureId);
  assert.deepEqual(Object.fromEntries(reference.rubric.map(({ id, weight }) => [id, weight])), MANUSCRIPT_WEIGHTS);
  assert.ok(reference.artifact.text.length > 100 && reference.promptHash && reference.policy);
  assert.equal(reference.evaluation.literaryScores, null);
  const segment = reference.evaluation.segments[0];
  const scores = Object.fromEntries(reference.rubric.map(({ id }) => [id, 86]));
  const review = { fixtureId, segmentId: segment.id, artifactHash: reference.artifact.hash, sourceSnapshot: reference.sourceSnapshot, scores };
  assert.throws(() => lab.recordSegmentReview(actor, { ...review, artifactHash: 'stale' }), { code: 'BENCHMARK_SEGMENT_BINDING' });
  assert.throws(() => lab.recordSegmentReview(actor, { ...review, scores: {} }), { code: 'BENCHMARK_REVIEW_SCORES' });
  const stored = lab.recordSegmentReview(actor, review);
  assert.equal(stored.weighted, 86);
  assert.equal(stored.artifact.hash, reference.artifact.hash);
  assert.equal(stored.actualModelQualification, 'NOT_YET_VALIDATED');
  assert.throws(() => lab.recordSegmentReview(actor, review), { code: 'BENCHMARK_REVIEW_DUPLICATE' });
  assert.throws(() => lab.referenceFor(actor, 'DS-07-case-08'), { code: 'BENCHMARK_CALIBRATION_SCOPE' });
});

test('FORMAL-COLLECTIVE official arms isolate sessions and compare equivalent snapshots, constraints and metrics', async (t) => {
  const lab = labFor(t);
  const runs = [];
  for (const fixture of allFixtures().filter(({ dataset }) => dataset === 'DS-08')) {
    const study = await lab.runStudy(actor, fixture.fixtureId);
    assert.deepEqual(study.results.map(({ arm }) => arm), OFFICIAL_STUDY_ARMS);
    assert.equal(new Set(study.results.map(({ workflowId }) => workflowId)).size, 3);
    assert.equal(study.contract.maxActualUsd, 0);
    assert.ok(study.results.every((row) => row.experimentalScore === undefined &&
      row.experimentHash === study.contract.hash && row.actualPaidUsd === 0 &&
      row.contextConsistency && row.handoffIntegrity && row.revision.rounds <= study.contract.revisionsAllowed &&
      row.simulatedDispatches.length === row.calls && row.simulatedDispatches.every((dispatch) =>
        dispatch.snapshot === study.contract.snapshot && dispatch.profile === row.taskProfiles[dispatch.agent])));
    assert.ok(study.results[0].selfReview && study.results[0].independentEvaluation);
    assert.equal(new Set(Object.values(study.results[1].taskProfiles)).size, 1);
    assert.equal(new Set(Object.values(study.results[2].taskProfiles)).size, 4);
    assert.deepEqual(lab.studyResult(actor, study.id), study);
    assert.throws(() => lab.studyResult('other-actor', study.id), { code: 'BENCHMARK_RECORD_UNAVAILABLE' });
    runs.push(study);
  }
  assert.equal(runs.length, 6);
  const authorRevisions = runs.map(({ results }) => results[0].revision.rounds);
  assert.ok(authorRevisions.includes(1) && authorRevisions.includes(2));
  assert.ok(runs.some(({ results }) => results.some((row) => row.revision.resolved > 0)));
  assert.ok(runs.some(({ results }) => results.some((row) => row.independentEvaluation.verdict === 'SYNTHETIC_CHECKS_FAILED')));
});

test('FORMAL-BUDGET conservative estimate enforces all four caps and refuses uncertain outcomes', () => {
  const terms = { inputTokens: 1_000, outputTokens: 200, extraTokens: 50, trials: 2,
    inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 2_000_000 };
  const plan = planOfflineBenchmarkBudget(terms);
  assert.equal(plan.projectedMicros, '3000');
  assert.equal(plan.status, 'WITHIN_PLANNING_CEILINGS');
  assert.equal(plan.authorizedMicros, 0);
  for (const [key, cap] of Object.entries(BUDGET_CAPS)) {
    const denied = planOfflineBenchmarkBudget({ ...terms, smoke: true,
      prior: { ...experiment.prior, [key]: cap - 2999 } });
    assert.deepEqual(denied.violations, [key]);
    assert.equal(denied.status, 'BUDGET_EXCLUDED');
    assert.equal(denied.actualPaidMicros, 0);
    assert.equal(denied.providerDispatch, 'BLOCKED');
  }
  assert.equal(planOfflineBenchmarkBudget({ ...terms, outcomeCertain: false }).status, 'OUTCOME_UNKNOWN');
  assert.equal(planOfflineBenchmarkBudget({ ...terms, prior: {} }).status, 'ESTIMATE_UNVERIFIED');
  const flags = ['wrangler.jsonc', 'wrangler.testing.jsonc', 'wrangler.staging.jsonc'];
  for (const path of flags) {
    const configured = [...readFileSync(new URL('../' + path, import.meta.url), 'utf8').matchAll(/"AI_LIVE_[A-Z_]+"\s*:\s*"([^"]+)"/gu)];
    assert.equal(configured.length, 7);
    assert.ok(configured.every(([, value]) => value === 'false'));
  }
});
