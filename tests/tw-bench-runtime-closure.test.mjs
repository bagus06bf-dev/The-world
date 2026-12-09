import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openIntelligenceStore, sha256 } from '../local/intelligence-store.mjs';
import { createCollaborationRuntime } from '../local/collaboration-runtime.mjs';
import { assertIntentDispatch, directorIntentPlan, INTENT_RULES, validateChapterBlueprint, validateIntentGraph } from '../local/intelligence-planning-contract.mjs';
import { authorSelfReview, validateAuthorSelfReview, validateAuthorWordRange, validateContinuationInput, verifyAuthorRevision } from '../local/intelligence-author-contract.mjs';
import { createSyntheticKnowledgeStore } from '../worker/intelligence-fixtures.js';
import { createAiAgentService } from '../worker/ai-orchestrator.js';

const actorKey = 'test-closure-owner';
const options = { actorKey };
function anchor(text, start, end) { return { start, end, hash: sha256(text.slice(start, end)) }; }
const ref = ({ id, version, contentHash }) => ({ id, version, hash: contentHash });

async function startup(t, wrapper = (out) => out) {
  const db = openIntelligenceStore(':memory:');
  t.after(() => db.close());
  const knowledge = await createSyntheticKnowledgeStore();
  const service = createAiAgentService();
  const runtime = createCollaborationRuntime({ db, knowledge, service: { ...service, async runIntelligenceSimulationStage(args) {
    return wrapper(await service.runIntelligenceSimulationStage(args), args);
  } } });
  const task = (values = {}) => ({ taskId: crypto.randomUUID(), projectId: knowledge.projectId, targetChapter: 'N001',
    contextMode: 'FULL_PRODUCTION', operation: 'NEW_CHAPTER', ...values });
  return { runtime, task, db };
}

test('CLOSURE-DIR-INTENT validates INT-01 through INT-15 and dependencies without granting owner authority', () => {
  assert.deepEqual(Object.values(INTENT_RULES).map(({ code }) => code),
    Array.from({ length: 15 }, (_, i) => 'INT-' + String(i + 1).padStart(2, '0')));
  const nodes = validateIntentGraph([
    { intent: 'DISCUSS', dependencies: [] }, { intent: 'PLAN', dependencies: ['DISCUSS'] },
    { intent: 'WRITE', dependencies: ['PLAN'] }, { intent: 'VERIFY_CANON', dependencies: ['WRITE'] },
    { intent: 'APPROVE', dependencies: ['VERIFY_CANON'] }
  ]);
  assert.deepEqual(nodes.map(({ canDispatch }) => canDispatch), [false, false, true, true, false]);
  assert.equal(nodes.at(-1).authority, 'OWNER_ONLY');
  assert.equal(nodes.at(-1).risk, 'R4');
  assert.throws(() => validateIntentGraph([{ intent: 'PLAN', dependencies: ['WRITE'] }]), { code: 'INTENT_GRAPH_INVALID' });
  assert.throws(() => validateIntentGraph([{ intent: 'MADE_UP', dependencies: [] }]), { code: 'INTENT_GRAPH_INVALID' });
  assert.throws(() => validateIntentGraph([null]), { code: 'INTENT_GRAPH_INVALID' });
  assert.throws(() => assertIntentDispatch('AGT-01', 'PLAN'), { code: 'DIRECTOR_INTENT_DISPATCH_DENIED' });
  assert.doesNotThrow(() => assertIntentDispatch('AGT-02', 'CONTINUATION'));
  assert.equal(directorIntentPlan({ generationMode: 'CONTINUATION' }, ['AGT-01','AGT-02'])[1].intent, 'CONTINUE');
});

test('CLOSURE-DIR-BLUEPRINT runtime persists a verified intent graph, context-bound blueprint and zero-authority resource plan', async (t) => {
  const { runtime, task } = await startup(t);
  const requestedIntents = [
    { intent: 'DISCUSS', dependencies: [] }, { intent: 'PLAN', dependencies: ['DISCUSS'] },
    { intent: 'WRITE', dependencies: ['PLAN'] }, { intent: 'VERIFY_CANON', dependencies: ['WRITE'] },
    { intent: 'EDIT', dependencies: ['VERIFY_CANON'] }, { intent: 'AUDIT', dependencies: ['EDIT'] },
    { intent: 'APPROVE', dependencies: ['AUDIT'] }
  ];
  const bad = requestedIntents.map((node) => node.intent === 'APPROVE' ? { ...node, dependencies: ['PLAN'] } : node);
  assert.throws(() => runtime.start(task({ requestedIntents: bad }), options), { code: 'INTENT_GRAPH_SCOPE' });
  const run = await runtime.runSimulation(task({ requestedIntents }), { ...options, limit: 1 });
  assert.equal(run.status, 'READY');
  const context = run.stages[0].context;
  const blueprint = run.registry.find(({ kind }) => kind === 'CHAPTER_BLUEPRINT').payload;
  const execution = run.registry.find(({ kind }) => kind === 'EXECUTION_PLAN').payload;
  assert.deepEqual(execution.intentGraph.map(({ intent }) => intent), ['DISCUSS','PLAN','WRITE','VERIFY_CANON','EDIT','AUDIT','APPROVE']);
  assert.deepEqual(execution.intentGraph[3].dependencies, ['WRITE']);
  assert.deepEqual(execution.resourcePlan.allocationPercent, { director: 10, author: 35, guardian: 15, editor: 15, auditor: 10, revisionReserve: 15 });
  assert.equal(execution.resourcePlan.externalInferenceAuthorized, false);
  assert.equal(execution.resourcePlan.maximumUsd, 0);
  assert.ok(blueprint.canonConstraints.length && blueprint.relevantFlkr.length && blueprint.characterObjectives.length);
  assert.equal(validateChapterBlueprint(blueprint, context), blueprint);
  for (const broken of [{ ...blueprint, relevantFlkr: ['absent'] }, { ...blueprint, wordRange: [1, 2] },
    { ...blueprint, acceptanceCriteria: [] }, { ...blueprint, scenes: [{ ...blueprint.scenes[0], pov: 'other' }] }]) {
    assert.throws(() => validateChapterBlueprint(broken, context), { code: 'CHAPTER_BLUEPRINT_INVALID' });
  }
  assert.deepEqual(run.attempts.filter(({ reservation_ref }) => reservation_ref), []);
});

test('CLOSURE-DIR-ESCALATION revision-limit conflict records risk, evidence, alternatives and owner decision in runtime', async (t) => {
  const { runtime, task } = await startup(t);
  const run = await runtime.runSimulation(task(), { ...options, variant: 'REVISION_LIMIT' });
  assert.equal(run.status, 'HUMAN_DECISION_REQUIRED');
  assert.equal(run.revision, 2);
  const block = run.block;
  assert.equal(block.code, 'REVISION_LIMIT_REACHED');
  assert.equal(block.risk, 'R4');
  assert.equal(block.decisionRequired, 'OWNER_REVIEW');
  assert.ok(block.problem.length && block.evidence.length && block.alternatives.length && block.impact && block.recommendation);
});

test('CLOSURE-AUT-WORD validates both production boundaries and distinguishes abbreviated simulation', () => {
  const text = (count) => 'kata '.repeat(count);
  for (const size of [3000, 5000]) {
    assert.equal(validateAuthorWordRange(text(size), 'FULL_CHAPTER', 'PRODUCTION').rangeEnforced, true);
  }
  for (const size of [0, 2999, 5001]) {
    assert.throws(() => validateAuthorWordRange(text(size), 'FULL_CHAPTER', 'PRODUCTION'), { code: 'AUTHOR_CHAPTER_WORD_RANGE' });
  }
  assert.equal(validateAuthorWordRange('singkat', 'FULL_CHAPTER', 'SIMULATION').rangeEnforced, false);
  const report = authorSelfReview('adegan pendek', 'SCENE_BASED', 'SIMULATION');
  assert.equal(report.checks.length, 15);
  assert.equal(report.literaryAssessment, null);
  assert.throws(() => validateAuthorSelfReview({ ...report, words: 5000 }, 'adegan pendek', 'SCENE_BASED', 'SIMULATION'),
    { code: 'AUTHOR_SELF_REVIEW_INVALID' });
});

test('CLOSURE-AUT-MANIFEST actual Author stage rejects tampered output manifest before storing a manuscript', async (t) => {
  const { runtime, task } = await startup(t, (out, args) => args.agentId === 'AGT-02'
    ? { ...out, sceneManifest: [{ anchor: 'injected', pov: 'other', complete: true, start: 0, end: 1 }] } : out);
  const run = await runtime.runSimulation(task(), options);
  assert.equal(run.block.code, 'AUTHOR_SCENE_MANIFEST_INVALID');
  assert.equal(run.status, 'BLOCKED');
  assert.equal(run.artifacts.length, 0);
});

test('CLOSURE-AUT-REVIEW actual Author stage rejects missing ASR dimensions and simulated literary approval', async (t) => {
  const { runtime, task } = await startup(t, (out, args) => args.agentId === 'AGT-02'
    ? { ...out, selfReview: { literaryAssessment: 'APPROVED', checks: [] } } : out);
  const run = await runtime.runSimulation(task(), options);
  assert.equal(run.block.code, 'AUTHOR_SELF_REVIEW_INVALID');
  assert.equal(run.artifacts.length, 0);
});

test('CLOSURE-AUT-SCOPE targeted revision only writes within the anchored region and refuses protected edits', async (t) => {
  const { runtime, task } = await startup(t, (out, args) =>
    args.agentId === 'AGT-02' ? { ...out, proposedText: '# Judul  Lindung\nIsi  dua dan  tiga.' } : out);
  const source = await runtime.runSimulation(task(), { ...options, limit: 2 });
  const draft = source.artifacts.at(-1);
  const base = { sourceWorkflowId: source.id, generationMode: 'TARGETED_REVISION', revisionBase: ref(draft) };
  const text = draft.text;
  const firstBody = text.indexOf('Isi');
  const normal = await runtime.runSimulation(task({ ...base, authorAnchor: anchor(text, firstBody, firstBody + 8) }),
    { ...options, limit: 2 });
  assert.equal(normal.status, 'READY', JSON.stringify(normal.block));
  assert.match(normal.artifacts.at(-1).text, /Isi dua dan  tiga/);
  const blocked = await runtime.runSimulation(task({ ...base, authorAnchor: anchor(text, 0, text.indexOf('\n')) }),
    { ...options, limit: 2 });
  assert.equal(blocked.block.code, 'AUTHOR_PROTECTED_REGION');
  assert.equal(blocked.artifacts.length, 1);
  assert.equal(blocked.artifacts[0].text, text);
  assert.throws(() => verifyAuthorRevision({ payload: { text: 'abcdef' } }, { text: 'axcdey' }, [{ start: 0, end: 2 }], 'TARGETED_REVISION'),
    { code: 'AUTHOR_REVISION_SCOPE' });
});

test('CLOSURE-AUT-STALE stale base and absent target anchors cannot authorize an Author scope', async (t) => {
  const { runtime, task } = await startup(t);
  const source = await runtime.runSimulation(task(), { ...options, limit: 2 });
  const draft = source.artifacts.at(-1);
  const seed = { sourceWorkflowId: source.id, generationMode: 'TARGETED_REVISION' };
  assert.throws(() => runtime.start(task({ ...seed, revisionBase: { ...ref(draft), version: 99 } }), options),
    { code: 'AUTHOR_REVISION_BASE_STALE' });
  assert.throws(() => runtime.start(task(seed), options), { code: 'AUTHOR_REVISION_BASE_STALE' });
  const result = await runtime.runSimulation(task({ ...seed, revisionBase: ref(draft),
    authorAnchor: { start: 0, end: 1, hash: '0'.repeat(64) } }), options);
  assert.equal(result.block.code, 'AUTHOR_REVISION_SCOPE');
  assert.equal(result.attempts.filter(({ reservation_ref }) => reservation_ref).length, 0);
});

test('CLOSURE-AUT-CONTINUATION rejects stale snapshot and text, and preserves valid draft lineage', async (t) => {
  const { runtime, db, task } = await startup(t);
  const source = await runtime.runSimulation(task(), { ...options, limit: 2 });
  const draft = source.artifacts.at(-1);
  const record = db.artifact(draft.id, source.id);
  const context = source.stages.find(({ agentId }) => agentId === 'AGT-02').context;
  assert.doesNotThrow(() => validateContinuationInput(record, context));
  assert.throws(() => validateContinuationInput({ ...record, payload: { ...record.payload, text: record.payload.text + ' tampered' } }, context),
    { code: 'AUTHOR_CONTINUATION_UNVERIFIED' });
  assert.throws(() => validateContinuationInput(record, { ...context, sourceSnapshot: { ...context.sourceSnapshot, revision: -1 } }),
    { code: 'AUTHOR_CONTINUATION_UNVERIFIED' });
  const continued = await runtime.runSimulation(task({ generationMode: 'CONTINUATION', sourceWorkflowId: source.id }), { ...options, limit: 2 });
  assert.equal(continued.status, 'READY', JSON.stringify(continued.block));
  assert.ok(continued.artifacts.at(-1).text.startsWith(draft.text));
  assert.equal(continued.artifacts[0].origin.artifactId, draft.id);
  assert.equal(continued.artifacts.at(-1).continuation.predecessor.id, continued.artifacts[0].id);
});

test('CLOSURE-AUT-CREATIVE blocked material CF-03 cannot be accepted or write a manuscript', async (t) => {
  const { runtime, task } = await startup(t, (out, args) => args.agentId === 'AGT-02'
    ? { ...out, creativeAdditions: [{ zone: 'CF-03', description: 'Ubah aturan artefak sintetis', material: true, evidenceRefs: [] }] } : out);
  const run = await runtime.runSimulation(task(), options);
  assert.equal(run.block.code, 'AUTHOR_CREATIVE_REVIEW_REQUIRED');
  assert.equal(run.status, 'BLOCKED');
  assert.equal(run.artifacts.length, 0);
});
