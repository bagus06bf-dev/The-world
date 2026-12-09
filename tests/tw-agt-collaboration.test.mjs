import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { openIntelligenceStore } from '../local/intelligence-store.mjs';
import { createCollaborationRuntime, validateTaskDependencies } from '../local/collaboration-runtime.mjs';
import { applyEditorialPatch, finalQualityGate, routeModel, simulationModel, SPECIALIZED_PROFILES } from '../local/specialized-agents.mjs';
import { BENCHMARK_PROTOCOL, createBlindEvaluation } from '../local/intelligence-benchmarks.mjs';
import { createAiAgentService } from '../worker/ai-orchestrator.js';
import { createKnowledgeStore, makeSourceRegistry, contentHash } from '../worker/intelligence-knowledge.js';
import { createSyntheticKnowledgeStore, SYNTHETIC_SOURCES, SYNTHETIC_PROJECT, SYNTHETIC_CANON_VERSION } from '../worker/intelligence-fixtures.js';
import { QUALITY_WEIGHTS } from '../worker/agent-profiles.js';

const actorKey = 'test-owner';
const authority = {};
const owner = (token) => token === authority ? { id: actorKey, type: 'SIMULATED_OWNER' } : null;
const task = (options = {}) => ({ taskId: crypto.randomUUID(), projectId: SYNTHETIC_PROJECT,
  contextMode: 'FULL_PRODUCTION', operation: 'NEW_CHAPTER', targetChapter: 'N001', ...options });
const registry = (run, kind) => run.registry.filter((item) => item.kind === kind);
const worker = ['tests/collaboration-process-fixture.mjs'];
const execute = promisify(execFile);
function child(path, action, id) {
  return spawnSync(process.execPath, [...worker, path, action, id], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
}

async function fixture(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tw-collab-'));
  const path = join(dir, 'workflow.sqlite');
  const db = openIntelligenceStore(path);
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  const knowledge = options.knowledge ?? await createSyntheticKnowledgeStore();
  const baseService = createAiAgentService();
  const service = options.wrap?.(baseService, db) ?? baseService;
  const runtime = createCollaborationRuntime({ db, knowledge, service, authorizeOwner: owner, env: options.env });
  return { db, path, runtime };
}

async function reindex(sources, version = SYNTHETIC_CANON_VERSION) {
  const registry = makeSourceRegistry({ projectId: SYNTHETIC_PROJECT, kind: 'SYNTHETIC', requiredCanonVersion: version,
    decisions: await Promise.all(sources.map(async (source) => ({ projectId: SYNTHETIC_PROJECT, kind: 'SYNTHETIC',
      sourceId: source.sourceId, sourceType: source.sourceType, version: source.version,
      decisionId: 'test-only:' + source.sourceId, digest: await contentHash(source) }))) });
  const knowledge = createKnowledgeStore(registry);
  await knowledge.activate(sources);
  return knowledge;
}

test('E2E-01 full N001 traverses five roles, two auditor passes and FQG at USD 0', async (t) => {
  const { db, runtime } = await fixture(t);
  const result = await runtime.runSimulation(task(), { actorKey });
  assert.equal(result.status, 'AWAITING_HUMAN_APPROVAL');
  assert.equal(result.actualPaidUsd, 0);
  assert.equal(result.quality.actualLiteraryQuality, 'NOT_YET_VALIDATED');
  assert.deepEqual(result.stages.map((stage) => stage.agentId), ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05']);
  assert.equal(result.tasks.filter((item) => item.state === 'DONE').length, 8);
  assert.equal(result.attempts.filter((item) => item.reservation_ref).length, 5);
  assert.equal(result.quality.checks.length, 12);
  assert.ok(result.quality.checks.every((check) => check.status === 'PASS'));
  assert.ok(registry(result, 'CHAPTER_BLUEPRINT')[0].payload.objective);
  assert.ok(registry(result, 'SCENE_STATE_DELTA').every((record) => record.lifecycle === 'VERIFIED_PROPOSED'));
  assert.equal(db.one('SELECT count(*) AS n FROM narrative_state').n, 0);
  assert.equal(db.one('SELECT count(*) AS n FROM snapshot_source').n, 8);
  assert.equal(db.one('PRAGMA user_version').user_version, 1);
  assert.equal(result.checkpoints.at(-1).version, result.version);
});

test('E2E-02 missing mandatory Volume 1 blocks before adapter invocation', async (t) => {
  const knowledge = await reindex(SYNTHETIC_SOURCES.filter(({ sourceId }) => sourceId !== 'bible'));
  const { runtime } = await fixture(t, { knowledge, wrap: (service) => ({ ...service,
    runIntelligenceSimulationStage() { assert.fail('dispatch must be rejected'); } }) });
  const result = await runtime.runSimulation(task(), { actorKey });
  assert.equal(result.status, 'BLOCKED');
  assert.match(result.block.reason, /CVG-04/);
  assert.ok(result.attempts.every((attempt) => !attempt.reservation_ref));
});

test('E2E-03 contradiction goes through Director correction and Guardian closes against a new version', async (t) => {
  const { runtime } = await fixture(t);
  const result = await runtime.runSimulation(task(), { actorKey, variant: 'CONTRADICTION' });
  assert.equal(result.status, 'AWAITING_HUMAN_APPROVAL', JSON.stringify(result.block));
  assert.equal(result.revision, 1);
  assert.equal(result.artifacts[0].claims[0].value, 'electric');
  assert.equal(result.artifacts.at(-1).claims[0].value, 'manual');
  assert.ok(result.artifacts.at(-1).version > result.artifacts[0].version);
  const fact = result.findings.find((finding) => finding.code === 'lantern.mechanism');
  assert.equal(fact.status, 'RESOLVED');
  assert.equal(fact.provenance[0].verdict, 'CONTRADICTED');
  assert.notEqual(fact.provenance[0].artifactId, fact.artifactId);
  assert.ok(result.messages.some((event) => event.type === 'REVISION_REQUEST' && event.sender === 'AGT-01'));
  assert.ok(result.verifications.some((event) => event.artifact_id === fact.artifactId && event.verdict === 'SUPPORTED'));
});

test('E2E-04 material editorial POV regression requires Guardian revalidation and reaches Auditor Pass 2', async (t) => {
  const { runtime } = await fixture(t);
  const result = await runtime.runSimulation(task(), { actorKey, variant: 'EDITOR_REGRESSION' });
  assert.equal(result.status, 'AWAITING_HUMAN_APPROVAL', JSON.stringify(result.block));
  assert.ok(result.tasks.some((item) => item.code === 'REVALIDATE' && item.state === 'DONE'));
  const report = registry(result, 'AUDIT_REPORT').at(-1);
  assert.ok(report.payload.regressions.some((item) => item.code === 'POV_REGRESSION' && item.status === 'RESOLVED'));
  assert.equal(result.artifacts.at(-1).pov, 'bagus');
});

test('E2E-05 two persistent revision rounds escalate unresolved facts', async (t) => {
  const { path, runtime } = await fixture(t);
  const id = runtime.start(task(), { actorKey, variant: 'REVISION_LIMIT' });
  await runtime.advance(id, { actorKey, limit: 3 });
  assert.equal(runtime.view(id, actorKey).revision, 1);
  const resumed = child(path, 'recover', id);
  assert.equal(resumed.status, 0, resumed.stdout + resumed.stderr);
  const result = JSON.parse(resumed.stdout);
  assert.equal(result.revision, 2);
  assert.equal(result.status, 'HUMAN_DECISION_REQUIRED');
  assert.equal(result.tasks.filter(({ code, state }) => code === 'AUTHOR' && state === 'DONE').length, 3);
  assert.ok(result.block.evidence.length);
});

test('E2E-06 two independent OS processes restore work, snapshots and owner decision without replay', async (t) => {
  const { path, db, runtime } = await fixture(t);
  const id = runtime.start(task(), { actorKey });
  const first = child(path, 'advance', id);
  assert.equal(first.status, 0, first.stdout + first.stderr);
  const before = JSON.parse(first.stdout);
  assert.equal(before.tasks.filter((item) => item.state === 'DONE').length, 2);
  const restored = child(path, 'recover', id);
  assert.equal(restored.status, 0, restored.stdout + restored.stderr);
  const after = JSON.parse(restored.stdout);
  assert.equal(after.status, 'AWAITING_HUMAN_APPROVAL');
  assert.equal(after.snapshotId, before.snapshotId);
  assert.ok(before.registry.every(({ id: ref, hash }) => after.registry.some((entry) => entry.id === ref && entry.hash === hash)));
  assert.equal(after.tasks.find((item) => item.code === 'AUTHOR').contract.attemptNumber, 1);
  runtime.decide({ ...after.approval, runId: id, actorKey, authorization: authority, expectedVersion: after.version,
    decision: 'ACCEPT_SIMULATION_REVIEW' });
  const inspected = child(path, 'advance', id);
  assert.equal(inspected.status, 0, inspected.stdout + inspected.stderr);
  const approved = JSON.parse(inspected.stdout);
  assert.equal(approved.status, 'COMPLETED');
  assert.equal(approved.approval.decisionType, 'SIMULATED_OWNER');
  assert.equal(db.one('SELECT project FROM narrative_state').project, SYNTHETIC_PROJECT);
});

test('E2E-07 an interrupted dispatch remains uncertain with zero reservation reference and no retry', async (t) => {
  const { path, runtime } = await fixture(t);
  const id = runtime.start(task(), { actorKey });
  const interrupted = child(path, 'uncertain', id);
  assert.equal(interrupted.status, 82, interrupted.stdout + interrupted.stderr);
  const restored = JSON.parse(child(path, 'recover', id).stdout);
  assert.equal(restored.status, 'RECOVERY_REQUIRED');
  const unknown = restored.attempts.find((attempt) => attempt.state === 'OUTCOME_UNKNOWN');
  assert.match(unknown.reservation_ref, /^synthetic-zero:/);
  assert.equal(unknown.actual_usd, 0);
  assert.throws(() => runtime.control(id, actorKey, 'RESUME', restored.version), { code: 'INVALID_WORKFLOW_TRANSITION' });
});

test('E2E-08 stale approval is rejected after creation of a new artifact', async (t) => {
  const { db, runtime } = await fixture(t);
  const first = await runtime.runSimulation(task(), { actorKey });
  runtime.control(first.id, actorKey, 'REVISE', first.version);
  const updated = await runtime.advance(first.id, { actorKey });
  assert.notEqual(updated.approval.artifactId, first.approval.artifactId);
  assert.throws(() => runtime.decide({ ...first.approval, runId: first.id, authorization: authority,
    expectedVersion: updated.version, actorKey, decision: 'ACCEPT_SIMULATION_REVIEW' }), { code: 'STALE_APPROVAL' });
  assert.equal(db.one('SELECT count(*) AS n FROM owner_decision').n, 0);
});

test('E2E-09 blind audit receives no prior reports and commits before cross-agent verification', async (t) => {
  const auditorInputs = [];
  const { runtime } = await fixture(t, { wrap: (service, db) => ({ ...service,
    async runIntelligenceSimulationStage(call) {
      if (call.agentId === 'AGT-05') {
        const prior = db.one("SELECT count(*) AS n FROM artifact WHERE kind='INDEPENDENT_ASSESSMENT'").n;
        auditorInputs.push({ prior, visible: call.handoff.findingReferences.length, keys: Object.keys(call.handoff) });
      }
      return service.runIntelligenceSimulationStage(call);
    } }) });
  const result = await runtime.runSimulation(task(), { actorKey });
  assert.equal(auditorInputs.length, 2);
  assert.deepEqual(auditorInputs.map(({ prior, visible }) => [prior, visible > 0]), [[0, false], [1, true]]);
  assert.ok(!auditorInputs[0].keys.includes('priorVerdicts'));
  assert.equal(registry(result, 'INDEPENDENT_ASSESSMENT').length, 1);
  assert.equal(registry(result, 'AUDIT_REPORT')[0].payload.independentRef, registry(result, 'INDEPENDENT_ASSESSMENT')[0].id);
});

test('E2E-10 a fixture score of 99 cannot compensate for a critical canon violation', async (t) => {
  const { runtime } = await fixture(t);
  const result = await runtime.runSimulation(task(), { actorKey });
  const output = finalQualityGate({ manuscript: { hash: result.artifacts.at(-1).contentHash, payload: result.artifacts.at(-1) },
    contexts: result.stages.map((stage) => stage.context), findings: [{ status: 'CONFIRMED', severity: 'CRITICAL', domain: 'canon' }],
    mode: 'FULL_PRODUCTION', completed: result.tasks.filter(({ state }) => state === 'DONE').map(({ code }) => code),
    independent: { coverage: 100, complete: true }, verification: { coverage: 100, noUnresolvedRegression: true },
    scores: Object.fromEntries(Object.keys(QUALITY_WEIGHTS).map((key) => [key, 99])) });
  assert.equal(output.weightedScore, 99);
  assert.equal(output.verdict, 'BLOCKED');
  assert.equal(output.checks.find(({ id }) => id === 'FQG-03').status, 'FAIL');
});

test('E2E-11 competing process updates preserve one revision and reject stale CAS', async (t) => {
  const { path, runtime } = await fixture(t);
  const first = await runtime.runSimulation(task(), { actorKey });
  const args = [...worker, path, 'revise', first.id, String(first.version)];
  const results = await Promise.allSettled([execute(process.execPath, args), execute(process.execPath, args)]);
  assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.match(results.find(({ status }) => status === 'rejected').reason.stdout, /WORKFLOW_VERSION_CONFLICT/);
  assert.equal(runtime.view(first.id, actorKey).revision, 1);
});

test('E2E-12 rejects foreign input, owner impersonation and cross-project promotion', async (t) => {
  const sources = structuredClone(SYNTHETIC_SOURCES);
  sources[0].sensitivity = 'PRIVATE';
  const isolated = await fixture(t, { knowledge: await reindex(sources) });
  assert.throws(() => isolated.runtime.start(task(), { actorKey }), { code: 'PROJECT_SCOPE_MISMATCH' });
  const { db, runtime } = await fixture(t);
  assert.throws(() => runtime.start(task({ projectId: 'the-world' }), { actorKey }), { code: 'PROJECT_SCOPE_MISMATCH' });
  const ready = await runtime.runSimulation(task(), { actorKey });
  assert.throws(() => runtime.view(ready.id, 'other-owner'), { code: 'WORKFLOW_NOT_FOUND' });
  const params = { ...ready.approval, runId: ready.id, actorKey, expectedVersion: ready.version, decision: 'ACCEPT_SIMULATION_REVIEW' };
  assert.throws(() => runtime.decide({ ...params, authorization: { type: 'SIMULATED_OWNER', id: actorKey } }), { code: 'OWNER_APPROVAL_REQUIRED' });
  const accepted = runtime.decide({ ...params, authorization: authority });
  assert.equal(accepted.artifacts.at(-1).status, 'SIMULATION_APPROVED');
  assert.equal(db.one("SELECT count(*) AS n FROM narrative_state WHERE project<>'tw-intelligence-synthetic'").n, 0);
  assert.throws(() => runtime.decide({ ...params, authorization: authority }), { code: 'STALE_APPROVAL' });
});

for (const [action, expectedArtifacts, expectedPlanAttempts] of [
  ['interrupt-artifact', 0, 2], ['interrupt-commit', 0, 2], ['interrupt-after', 3, 1]
]) {
  test('fault recovery keeps only committed artifacts for ' + action, async (t) => {
    const { db, path, runtime } = await fixture(t);
    const id = runtime.start(task(), { actorKey });
    const interrupted = child(path, action, id);
    assert.equal(interrupted.status, 81, interrupted.stdout + interrupted.stderr);
    assert.equal(runtime.view(id, actorKey).registry.length, expectedArtifacts);
    const restored = child(path, 'recover', id);
    assert.equal(restored.status, 0, restored.stdout + restored.stderr);
    const row = JSON.parse(restored.stdout);
    assert.equal(row.status, 'AWAITING_HUMAN_APPROVAL');
    assert.equal(row.tasks.find(({ code }) => code === 'PLAN').contract.attemptNumber, expectedPlanAttempts);
    assert.deepEqual(db.all('PRAGMA foreign_key_check'), []);
  });
}

test('fault recovery refuses incomplete workflow metadata and corrupt artifact content', async (t) => {
  const { db, runtime } = await fixture(t);
  const id = runtime.start(task(), { actorKey });
  db.run("UPDATE workflow SET data='{}' WHERE id=?", id);
  assert.throws(() => runtime.control(id, actorKey, 'RESUME', 1), { code: 'CHECKPOINT_INTEGRITY_FAILED' });
  const result = await runtime.runSimulation(task(), { actorKey, limit: 1 });
  db.run("UPDATE artifact SET payload='{}' WHERE id=?", result.registry[0].id);
  assert.throws(() => runtime.control(result.id, actorKey, 'RESUME', result.version), { code: 'ARTIFACT_INTEGRITY_FAILED' });
});

test('QUICK_ASSIST and STANDARD keep their scoped stages, and pause and cancellation use persistent CAS', async (t) => {
  const { runtime } = await fixture(t);
  const quick = await runtime.runSimulation(task({ contextMode: 'QUICK_ASSIST', quickAgent: 'AGT-04',
    operation: 'LINE_EDIT', materialChange: false }), { actorKey });
  assert.equal(quick.status, 'AWAITING_HUMAN_APPROVAL');
  assert.deepEqual(quick.stages.map(({ agentId }) => agentId), ['AGT-04']);
  const standard = await runtime.runSimulation(task({ contextMode: 'STANDARD' }), { actorKey });
  assert.deepEqual(standard.stages.map(({ agentId }) => agentId), ['AGT-01', 'AGT-02', 'AGT-03']);
  const started = await runtime.runSimulation(task(), { actorKey, defer: true });
  const paused = runtime.control(started.id, actorKey, 'PAUSE', started.version);
  assert.equal(paused.state, 'PAUSED');
  assert.equal((await runtime.advance(started.id, { actorKey })).attempts.length, 0);
  assert.equal(runtime.control(started.id, actorKey, 'CANCEL', paused.version).state, 'CANCELLED');
});

test('hard eligibility rejects stale, external and undersized models, and benchmark is blind', () => {
  const now = Date.now();
  assert.equal(routeModel('AGT-02', [simulationModel(now)], now).status, 'MOCK');
  for (const change of [{ provider: 'openai' }, { metadataVerifiedAt: 1 }, { maxOutputTokens: 200 }, { privacy: 'EXTERNAL' }]) {
    assert.throws(() => routeModel('AGT-02', [{ ...simulationModel(now), ...change }], now), { code: 'NO_ELIGIBLE_MODEL' });
  }
  assert.equal(BENCHMARK_PROTOCOL.collectiveMinimum, 90);
  assert.equal(SPECIALIZED_PROFILES['AGT-05'].benchmark.minimum, 92);
  const blind = createBlindEvaluation({ models: ['private-model'], artifacts: ['fixture'], role: 'AGT-05',
    studyArm: 'MULTI_AGENT', fixtureId: 'N001-GROUND-TRUTH' });
  assert.doesNotMatch(JSON.stringify(blind.review), /private-model/);
  assert.equal(blind.review.submissions[0].blindId, blind.privateKey[0].blindId);
});

test('editor refuses protected regions and stale patches, dependencies reject cycles', () => {
  const draft = { id: 'original', hash: 'expected', lifecycle: 'PROPOSED', payload: { text: 'one  two' } };
  const patch = { baseId: draft.id, baseHash: draft.hash, edits: [{ start: 3, end: 5, text: ' ' }] };
  assert.equal(applyEditorialPatch(draft, patch), 'one two');
  assert.throws(() => applyEditorialPatch(draft, patch, [{ start: 0, end: 5 }]), { code: 'EDITOR_PROTECTED_REGION' });
  assert.throws(() => applyEditorialPatch(draft, { ...patch, baseHash: 'stale' }), { code: 'STALE_OR_PROTECTED_PATCH' });
  assert.throws(() => validateTaskDependencies([{ id: 'a', dependencies: ['b'] }, { id: 'b', dependencies: ['a'] }]),
    { code: 'TASK_DEPENDENCY_INVALID' });
});

test('idempotency is stable, incomplete mock output is flagged, and emergency stop prevents dispatch', async (t) => {
  const { runtime } = await fixture(t);
  const requestKey = 'stable-fixture-id';
  const id = runtime.start(task(), { actorKey, requestKey, variant: 'TRUNCATED' });
  assert.equal(runtime.start(task(), { actorKey, requestKey, variant: 'TRUNCATED' }), id);
  assert.throws(() => runtime.start(task(), { actorKey, requestKey }), { code: 'IDEMPOTENCY_CONFLICT' });
  const draft = await runtime.advance(id, { actorKey });
  assert.equal(draft.status, 'BLOCKED');
  assert.equal(draft.artifacts.at(-1).draftStatus, 'INCOMPLETE_DRAFT');
  const stopped = await fixture(t, { wrap: (service) => {
    void service.setEmergencyStop(true);
    return service;
  } });
  await assert.rejects(stopped.runtime.runSimulation(task(), { actorKey }), { code: 'EMERGENCY_STOP_ACTIVE' });
});

test('approved synthetic delta is pinned for later chapters while pending and same-chapter state are excluded', async (t) => {
  const { runtime } = await fixture(t);
  const before = await runtime.runSimulation(task(), { actorKey });
  const delayed = await runtime.runSimulation(task({ targetChapter: 'N030' }), { actorKey, defer: true });
  runtime.decide({ ...before.approval, runId: before.id, actorKey, authorization: authority,
    decision: 'ACCEPT_SIMULATION_REVIEW', expectedVersion: before.version });
  const after = await runtime.runSimulation(task({ targetChapter: 'N030' }), { actorKey });
  assert.equal(after.approvedNarrativeState.length, 1);
  assert.equal(after.approvedNarrativeState[0].chapter, 'N001');
  assert.ok(after.stages.find((stage) => stage.agentId === 'AGT-02').context.approvedNarrativeState.length);
  assert.equal((await runtime.advance(delayed.id, { actorKey })).approvedNarrativeState.length, 0);
  const currentChapter = await runtime.runSimulation(task(), { actorKey });
  assert.equal(currentChapter.approvedNarrativeState.length, 0);
});

test('Author generation route binds claim evidence to selected scene or an owned immutable draft', async (t) => {
  const { runtime } = await fixture(t);
  const scene = await runtime.runSimulation(task({ generationMode: 'SCENE_BASED' }), { actorKey });
  const output = scene.artifacts.at(-1);
  assert.equal(output.generationMode, 'SCENE_BASED');
  assert.equal(output.sceneManifest[0].anchor, 'n001-scene-1');
  const noInput = await runtime.runSimulation(task({ generationMode: 'CONTINUATION' }), { actorKey });
  assert.equal(noInput.block.code, 'GENERATION_INPUT_REQUIRED');
  assert.ok(noInput.attempts.every((attempt) => !attempt.reservation_ref));
  const continued = await runtime.runSimulation(task({ generationMode: 'CONTINUATION', sourceWorkflowId: scene.id }), { actorKey });
  assert.equal(continued.status, 'AWAITING_HUMAN_APPROVAL');
  assert.equal(continued.artifacts[0].origin.artifactId, output.id);
  assert.ok(continued.artifacts.at(-1).text.startsWith(output.text));
  const alternative = await runtime.runSimulation(task({ generationMode: 'ALTERNATIVE_DRAFT', sourceWorkflowId: scene.id }), { actorKey });
  assert.match(alternative.artifacts.at(-1).text, /Usulan alternatif sintetis/);
  assert.equal(runtime.view(scene.id, actorKey).artifacts.at(-1).id, output.id);
});

test('persistent run detects snapshot changes before dispatch and runtime refuses illegal transitions', async (t) => {
  const knowledge = await createSyntheticKnowledgeStore();
  const { db, runtime } = await fixture(t, { knowledge });
  const started = await runtime.runSimulation(task(), { actorKey, limit: 1 });
  const sources = structuredClone(SYNTHETIC_SOURCES).filter(({ sourceId }) => sourceId !== 'diction');
  const decisions = await Promise.all(sources.map(async (source) => ({ projectId: SYNTHETIC_PROJECT, kind: 'SYNTHETIC',
    sourceId: source.sourceId, sourceType: source.sourceType, version: source.version, decisionId: 'change-test',
    digest: await contentHash(source) })));
  const next = makeSourceRegistry({ projectId: SYNTHETIC_PROJECT, kind: 'SYNTHETIC',
    requiredCanonVersion: SYNTHETIC_CANON_VERSION, decisions });
  await knowledge.activate(sources, { registry: next });
  const blocked = await runtime.advance(started.id, { actorKey });
  assert.equal(blocked.block.code, 'SNAPSHOT_OR_POLICY_CHANGED');
  assert.equal(blocked.status, 'BLOCKED');
  assert.ok(blocked.attempts.every((attempt) => !attempt.reservation_ref));
  assert.throws(() => db.tx(() => db.save(db.workflow(started.id, SYNTHETIC_PROJECT, actorKey), 'APPROVED')),
    { code: 'INVALID_WORKFLOW_TRANSITION' });
});
