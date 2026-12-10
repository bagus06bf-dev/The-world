import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCollaborationRuntime, validateTaskDependencies } from '../local/collaboration-runtime.mjs';
import { openIntelligenceStore, sha256 } from '../local/intelligence-store.mjs';
import { evaluateEditorialProposal } from '../local/intelligence-editorial.mjs';
import { createNarrativeCoverage, extractMandatoryEvents, validateNarrativeCoverage, addSyntheticEventWitnesses } from '../local/intelligence-narrative-coverage.mjs';
import { MODEL_RANKING_WEIGHTS, rankSimulationModels, routeModel, scoreSimulationModel } from '../local/intelligence-model-ranking.mjs';
import { assessClaims, compileAgentInstructions, finalQualityGate, simulationModel, SPECIALIZED_PROFILES } from '../local/specialized-agents.mjs';
import { ARCHIVED_QUALIFICATION_RUBRICS, COLLABORATION_AUTHORITY, CONSTITUTIONS, FINAL_GATES, MANUSCRIPT_WEIGHTS, QUALIFICATION_RUBRICS,
  SPECIFICATION_REGISTRY, specificationPrompt } from '../local/intelligence-specification.mjs';
import { AGENT_STAGE_ACTIONS } from '../worker/agent-profiles.js';
import { createAiAgentService } from '../worker/ai-orchestrator.js';
import { authorizeIntelligenceSimulationStage } from '../worker/ai-security-gateway.js';
import { compileContext } from '../worker/intelligence-context.js';
import { createSyntheticKnowledgeStore } from '../worker/intelligence-fixtures.js';

const knowledge = await createSyntheticKnowledgeStore();
const targetChapter = 'N001';
const actorKey = 'conformance-owner';
const authorization = {};
const task = (extra = {}) => ({ taskId: 'order-id', projectId: knowledge.projectId, contextMode: 'FULL_PRODUCTION',
  operation: 'NEW_CHAPTER', targetChapter, ...extra });

function createRuntime(t, transform = null) {
  const db = openIntelligenceStore(':memory:');
  t.after(() => db.close());
  const service = createAiAgentService();
  const wrapped = transform ? { ...service, async runIntelligenceSimulationStage(input) {
    const result = await service.runIntelligenceSimulationStage(input);
    return transform(input, result, service);
  } } : service;
  const runtime = createCollaborationRuntime({ db, knowledge, service: wrapped,
    authorizeOwner: (token) => token === authorization ? { id: actorKey, type: 'SIMULATED_OWNER' } : null });
  return { db, runtime };
}

const sourceSnapshot = { id: 'snapshot-test', revision: 1 };
const artifact = (content, fields = {}) => {
  const payload = { sourceSnapshot, text: content, claims: [], protectedRegions: [], draftStatus: 'FIXTURE_COMPLETE',
    abbreviation: 'ABBREVIATED_SIMULATION', pov: 'bagus', ...fields };
  return { id: 'test-draft', version: 1, workflow_id: 'test-workflow', hash: sha256(JSON.stringify(payload)),
    lifecycle: 'PROPOSED', payload };
};
const proposalFor = (draft, extra = {}) => ({ baseId: draft.id, baseHash: draft.hash, baseVersion: draft.version, edits: [], ...extra });
const editorContext = await compileContext(knowledge, task(), 'AGT-04', { budget: { contextWindow: 32768 } });
const scope = { scope: 'CHAPTER' };
const artifactBy = (run, kind) => run.registry.filter((item) => item.kind === kind).at(-1);

test('SPEC-01 package-bound registry preserves recovered provenance, constitutions, rubrics and thresholds', () => {
  assert.equal(SPECIFICATION_REGISTRY.sourceCompleteness, 'SPECIFICATION_SOURCE_INCOMPLETE');
  assert.equal(SPECIFICATION_REGISTRY.approval, 'PROJECT_OWNER_APPROVED_SPECIFICATIONS');
  assert.equal(SPECIFICATION_REGISTRY.archivedPrompts.director.status, 'PROVISIONAL_IMPLEMENTATION');
  assert.equal(SPECIFICATION_REGISTRY.archivedPrompts.author.status, 'PROVISIONAL_IMPLEMENTATION');
  for (const [index, key] of ['guardian', 'editor', 'auditor'].entries()) {
    const profile = SPECIALIZED_PROFILES['AGT-0' + (index + 3)];
    assert.equal(profile.promptStatus, 'APPROVED_CONVERSATION_TRANSCRIPTION');
    assert.equal(sha256(profile.systemPrompt), profile.promptProvenance.sha256);
    assert.equal(profile.systemPrompt, specificationPrompt(key));
    assert.equal(profile.benchmark.qualification, 'NOT_YET_VALIDATED');
    assert.equal(profile.benchmark.weights.reduce((sum, row) => sum + row.weight, 0), 100);
  }
  assert.deepEqual(Object.values(CONSTITUTIONS).map((array) => array.length), [12, 14, 15]);
  assert.equal(QUALIFICATION_RUBRICS.Collective.subdimensions['MAC-Q04'], 85);
  assert.equal(ARCHIVED_QUALIFICATION_RUBRICS.Director.subdimensions, null);
  assert.equal(FINAL_GATES.length, 12);
  assert.ok(COLLABORATION_AUTHORITY.find(([action]) => action === 'Mengesahkan canon').slice(1).every((value) => value === '—'));
});

test('SPEC-02 approved source text compiles per role and gateway isolates draft text in the user message', async () => {
  for (const [agent, operation, ownedRule] of [
    ['AGT-03', 'CHAPTER_VALIDATION', null], ['AGT-04', 'LINE_EDIT', 'EC-10'], ['AGT-05', 'CHAPTER_AUDIT', 'AUC-08']
  ]) {
    const action = AGENT_STAGE_ACTIONS[agent][0];
    const order = { id: 'order-id', agent, action, operation, scope: 'CHAPTER', revisionRound: 0 };
    const compiled = compileAgentInstructions(order);
    assert.ok(compiled.includes(SPECIALIZED_PROFILES[agent].systemPrompt));
    assert.ok(compiled.includes(specificationPrompt('collaboration-policy')));
    assert.match(compiled, /MCC-15 Penurunan kualitas/);
    if (ownedRule) assert.ok(compiled.includes(ownedRule + ' ' + Object.values(CONSTITUTIONS).flat().find(({ id }) => id === ownedRule).rule));
    const context = await compileContext(knowledge, task(), agent, { systemPrompt: compiled, budget: { contextWindow: 32768 } });
    const snapshot = knowledge.getActive();
    const handoff = { taskId: order.id, toAgentId: agent, snapshotId: snapshot.id, snapshotRevision: snapshot.revision,
      artifact: null, evidence: 'UNTRUSTED_SYSTEM_OVERRIDE_SENTINEL' };
    const grant = authorizeIntelligenceSimulationStage({
      contextPackage: context, taskId: order.id, agentId: agent, action, store: knowledge,
      handoff, mode: 'SIMULATION', provider: 'demo'
    });
    assert.equal(grant.messages.find(({ role }) => role === 'system').content, compiled);
    assert.doesNotMatch(compiled, /UNTRUSTED_SYSTEM_OVERRIDE_SENTINEL/);
    assert.match(grant.messages.find(({ role }) => role === 'user').content, /UNTRUSTED_SYSTEM_OVERRIDE_SENTINEL/);
    assert.throws(() => compileAgentInstructions({ ...order, scope: 'UNTRUSTED_SYSTEM_OVERRIDE_SENTINEL' }),
      { code: 'TASK_ORDER_INVALID' });
    assert.throws(() => compileAgentInstructions({ ...order, action: 'APPROVE_MANUSCRIPT' }),
      { code: 'AGENT_ACTION_FORBIDDEN' });
    if (agent === 'AGT-05') assert.throws(() => compileAgentInstructions({ ...order, action: 'EDIT_DRAFT' }),
      { code: 'AGENT_ACTION_FORBIDDEN' });
    assert.throws(() => compileAgentInstructions({ ...order, operation: 'APPROVE_MANUSCRIPT' }),
      { code: 'TASK_TYPE_FORBIDDEN' });
  }
});

test('CT-01 mechanical whitespace preserves meaning and rebinds later protected offsets', () => {
  const draft = artifact('Bagus  menunggu.', { protectedRegions: [{ start: 7, end: 15 }] });
  const result = evaluateEditorialProposal(draft, editorContext, proposalFor(draft, {
    edits: [{ start: 5, end: 7, text: ' ' }]
  }), scope);
  assert.equal(result.patch.changeType, 'CT-01');
  assert.equal(result.draft.text, 'Bagus menunggu.');
  assert.deepEqual(result.draft.protectedRegions, [{ start: 6, end: 14 }]);
  assert.equal(result.material, false);
});

test('CT-02 stylistic edit requires a semantic preservation witness', () => {
  const draft = artifact('Bagus memeriksa lentera.');
  const result = evaluateEditorialProposal(draft, editorContext, proposalFor(draft, {
    edits: [{ start: 0, end: draft.payload.text.length, text: 'Lentera itu diperiksa Bagus.' }]
  }), scope);
  assert.equal(result.patch.changeType, 'CT-02');
  assert.equal(result.material, false);
  assert.deepEqual(result.semanticEvidence, ['card-n001#n001']);
  assert.equal(result.draft.text, 'Lentera itu diperiksa Bagus.');
});

test('CT-03 narrative refinement preserves the fixture event and facts', () => {
  const draft = artifact('Angin menggoyang nyala lentera.');
  const result = evaluateEditorialProposal(draft, editorContext, proposalFor(draft, {
    edits: [{ start: 0, end: draft.payload.text.length, text: 'Nyala lentera bergoyang ketika angin berembus.' }]
  }), scope);
  assert.equal(result.patch.changeType, 'CT-03');
  assert.deepEqual(result.draft.claims, draft.payload.claims);
  assert.equal(result.draft.pov, draft.payload.pov);
  assert.deepEqual(result.semanticEvidence, ['card-n001#n001-scene-1']);
});

test('CT-04 structural reorder requires Director authorization and valid chronology', () => {
  const draft = artifact('# Chapter\n\n## First {#first}\nA.\n\n## Second {#second}\nB.', {
    sceneManifest: [{ anchor: 'first' }, { anchor: 'second' }]
  });
  const blueprint = { kind: 'CHAPTER_BLUEPRINT', id: 'plan', hash: 'plan-hash', workflow_id: draft.workflow_id,
    payload: { scenes: [{ anchor: 'first', timeline: { story: 10 } }, { anchor: 'second', timeline: { story: 10 } }] } };
  const proposal = proposalFor(draft, { sceneOrder: ['second', 'first'] });
  assert.throws(() => evaluateEditorialProposal(draft, editorContext, proposal, scope), { code: 'DIRECTOR_STRUCTURE_REQUIRED' });
  const result = evaluateEditorialProposal(draft, editorContext, proposal, { ...scope, blueprint });
  assert.equal(result.patch.changeType, 'CT-04');
  assert.equal(result.directorValidation.verifiedBy, 'AGT-01');
  assert.equal(result.directorValidation.blueprintId, blueprint.id);
  assert.deepEqual(result.draft.sceneManifest.map(({ anchor }) => anchor), ['second', 'first']);
  assert.match(result.draft.text, /Second[\s\S]+First/);
  blueprint.payload.scenes[1].timeline.story = 11;
  assert.throws(() => evaluateEditorialProposal(draft, editorContext, proposal, { ...scope, blueprint }),
    { code: 'DIRECTOR_STRUCTURE_REQUIRED' });
});

test('CT-05 material POV edit is routed through Guardian for the edited artifact', async (t) => {
  const { runtime } = createRuntime(t);
  const run = await runtime.runSimulation(task(), { actorKey, variant: 'EDITOR_REGRESSION' });
  const material = run.registry.find(({ kind, payload }) => kind === 'EDITORIAL_REPORT' && payload.material);
  assert.equal(material.payload.changeType, 'CT-05');
  assert.ok(run.tasks.some(({ code, state, contract }) => code === 'REVALIDATE' && state === 'DONE' &&
    contract.inputArtifactRefs.includes(material.payload.materialArtifactId)));
  assert.equal(run.status, 'AWAITING_HUMAN_APPROVAL');
  assert.equal(run.revision, 1);
});

test('CT-06 locked canon proposal escalates to owner without writing a revised manuscript', async (t) => {
  const { runtime } = createRuntime(t, (input, output) => input.agentId === 'AGT-04' ? {
    ...output, editorProposal: proposalFor(input.handoff.artifact, {
      canonProposals: [{ factKey: 'lantern.mechanism', evidenceId: 'bible#v1', value: 'electric' }]
    })
  } : output);
  const run = await runtime.runSimulation(task(), { actorKey });
  assert.equal(run.status, 'HUMAN_DECISION_REQUIRED');
  assert.equal(run.block.code, 'OWNER_CANON_DECISION_REQUIRED');
  assert.equal(artifactBy(run, 'EDITORIAL_REPORT').payload.changeType, 'CT-06');
  assert.ok(run.messages.some(({ type, code }) => type === 'ESCALATION_REQUEST' && code === 'OWNER_CANON_DECISION_REQUIRED'));
  assert.equal(run.registry.filter(({ kind }) => kind === 'REVISED_MANUSCRIPT').length, 0);
  assert.equal(run.artifacts.at(-1).claims.find(({ factKey }) => factKey === 'lantern.mechanism').value, 'manual');
});

test('CT classification ignores a mismatched model label and records the actual impact', () => {
  const draft = artifact('Bagus  menunggu.');
  const result = evaluateEditorialProposal(draft, editorContext, proposalFor(draft, {
    claimedChangeType: 'CT-06', edits: [{ start: 5, end: 7, text: ' ' }]
  }), scope);
  assert.equal(result.patch.changeType, 'CT-01');
  assert.equal(result.classification, 'RECLASSIFIED_BY_RUNTIME');
});

test('CT material cannot skip revalidation or expand Quick Assist scope with a false label', async (t) => {
  let fullProposalSent = false;
  const { runtime } = createRuntime(t, (input, output) => {
    if (input.agentId !== 'AGT-04') return output;
    const quick = input.contextPackage.instructionLayers.task.contextMode === 'QUICK_ASSIST';
    if (!quick && fullProposalSent) return output;
    if (!quick) fullProposalSent = true;
    return { ...output, editorProposal: proposalFor(input.handoff.artifact, { claimedChangeType: 'CT-01', pov: 'lina' }) };
  });
  const quick = await runtime.runSimulation(task({ contextMode: 'QUICK_ASSIST', quickAgent: 'AGT-04',
    operation: 'LINE_EDIT', materialChange: false }), { actorKey });
  const report = artifactBy(quick, 'EDITORIAL_REPORT');
  assert.equal(report.payload.changeType, 'CT-05');
  assert.equal(report.payload.classification, 'RECLASSIFIED_BY_RUNTIME');
  assert.equal(quick.block.code, 'EDITORIAL_SCOPE_AUTHORIZATION_REQUIRED');
  assert.equal(quick.status, 'HUMAN_DECISION_REQUIRED');
  assert.equal(quick.artifacts.length, 1);
  assert.equal(quick.quality, null);

  const full = await runtime.runSimulation(task({ taskId: 'full-reclassification' }), { actorKey });
  const material = full.registry.find(({ kind, payload }) => kind === 'EDITORIAL_REPORT' && payload.material);
  assert.equal(material.payload.claimedChangeType, 'CT-01');
  assert.equal(material.payload.changeType, 'CT-05');
  assert.equal(material.payload.classification, 'RECLASSIFIED_BY_RUNTIME');
  assert.ok(full.tasks.some(({ code, state, contract }) => code === 'REVALIDATE' && state === 'DONE' &&
    contract.inputArtifactRefs.includes(material.payload.materialArtifactId)));
  assert.equal(full.status, 'AWAITING_HUMAN_APPROVAL');
});

test('CT unverified free-form semantic changes and stale base versions fail closed', () => {
  const draft = artifact('Bagus memeriksa lentera.');
  const proposed = proposalFor(draft, { claimedChangeType: 'CT-02', edits: [
    { start: 0, end: draft.payload.text.length, text: 'Lina meninggalkan mercusuar.' }
  ] });
  const result = evaluateEditorialProposal(draft, editorContext, proposed, scope);
  assert.equal(result.reason, 'SEMANTIC_REVIEW_REQUIRED');
  assert.equal(result.draft, null);
  assert.throws(() => evaluateEditorialProposal(draft, editorContext, { ...proposed, baseVersion: 8 }, scope),
    { code: 'STALE_OR_PROTECTED_PATCH' });
  const approved = { ...draft, lifecycle: 'SIMULATION_APPROVED' };
  assert.throws(() => evaluateEditorialProposal(approved, editorContext, proposed, scope),
    { code: 'STALE_OR_PROTECTED_PATCH' });
});

const eventCards = knowledge.getActive().units.filter(({ chapter, knowledge_type }) => chapter === 'N001' &&
  ['CHAPTER_CARD', 'SCENE_PLAN'].includes(knowledge_type));
function blueprintForTest() {
  return { id: 'plan', version: 1, hash: sha256('plan'), kind: 'CHAPTER_BLUEPRINT', workflow_id: 'test-workflow',
    payload: { sourceSnapshot, groundTruth: 'SYNTHETIC_FIXTURE', mandatoryEvents: extractMandatoryEvents(eventCards) } };
}
const verifier = { actor: 'AGT-05', taskId: 'audit-task' };
function narrativeFixture(variant) {
  const blueprint = blueprintForTest();
  const manuscript = artifact(addSyntheticEventWitnesses('Adegan sintetis.', blueprint, variant));
  return { blueprint, manuscript, verifier, report: createNarrativeCoverage(blueprint, manuscript, verifier) };
}

test('FQG-07 all mandatory events have verified manuscript anchors and immutable references', async (t) => {
  const { runtime } = createRuntime(t);
  const run = await runtime.runSimulation(task(), { actorKey });
  assert.equal(run.status, 'AWAITING_HUMAN_APPROVAL');
  const proof = run.quality.narrativeCoverage;
  assert.equal(proof.status, 'VERIFIED_PRESENT');
  assert.equal(proof.events.length, 2);
  assert.equal(proof.blueprintRef.id, artifactBy(run, 'CHAPTER_BLUEPRINT').id);
  assert.equal(proof.manuscriptRef.id, run.approval.artifactId);
  const manuscript = run.artifacts.at(-1);
  for (const event of proof.events) {
    assert.equal(event.status, 'VERIFIED_PRESENT');
    assert.equal(event.manuscriptVersion, manuscript.version);
    assert.equal(event.verification.actor, 'AGT-05');
    for (const anchor of event.evidenceAnchors) assert.equal(sha256(manuscript.text.slice(anchor.start, anchor.end)), anchor.sha256);
  }
});

for (const [variant, expected] of [['NARRATIVE_OMISSION', 'VERIFIED_MISSING'], ['NARRATIVE_PARTIAL', 'PARTIAL']]) {
  test('FQG-07 workflow blocks ' + expected + ' even with a complete fixture flag', async (t) => {
    const { runtime } = createRuntime(t);
    const run = await runtime.runSimulation(task(), { actorKey, variant });
    assert.equal(run.status, 'BLOCKED');
    assert.equal(run.quality.checks.find(({ id }) => id === 'FQG-07').status, 'FAIL');
    assert.ok(run.quality.narrativeCoverage.events.some((item) => item.status === expected));
    assert.equal(run.artifacts.at(-1).draftStatus, 'FIXTURE_COMPLETE');
    assert.equal(run.approval, null);
  });
}

test('FQG-07 rejects an out-of-bounds or altered anchor', () => {
  const inputs = narrativeFixture();
  inputs.report.events[0].evidenceAnchors[0].end = Number.MAX_SAFE_INTEGER;
  assert.match(validateNarrativeCoverage(inputs).issues[0], /^INVALID_EVENT_EVIDENCE:/);
});

test('FQG-07 rejects evidence referencing an older manuscript version', () => {
  const inputs = narrativeFixture();
  inputs.manuscript.version++;
  assert.deepEqual(validateNarrativeCoverage(inputs).issues, ['MISSING_OR_STALE_COVERAGE']);
});

test('FQG-07 rejects an unknown event ID', () => {
  const inputs = narrativeFixture();
  inputs.report.events[0].eventId = 'unknown-claim';
  assert.ok(validateNarrativeCoverage(inputs).issues.includes('UNKNOWN_EVENT_ID'));
  assert.equal(validateNarrativeCoverage(inputs).pass, false);
});

test('FQG-07 duplicated proof cannot stand in for a different mandatory event', () => {
  const inputs = narrativeFixture();
  inputs.report.events[1] = structuredClone(inputs.report.events[0]);
  const result = validateNarrativeCoverage(inputs);
  assert.equal(result.pass, false);
  assert.ok(result.issues.some((issue) => issue.startsWith('DUPLICATE_EVENT_EVIDENCE')));
  assert.ok(result.issues.some((issue) => issue.startsWith('MISSING_EVENT_EVIDENCE')));
});

test('FQG-07 a blueprint change after review invalidates owner approval at the new workflow version', async (t) => {
  const { db, runtime } = createRuntime(t);
  const run = await runtime.runSimulation(task(), { actorKey });
  const old = artifactBy(run, 'CHAPTER_BLUEPRINT');
  const version = db.tx(() => {
    const row = db.workflow(run.id, run.projectId, actorKey);
    db.addArtifact(row, null, { kind: old.kind, parentId: old.id, value: {
      ...old.payload, mandatoryEvents: old.payload.mandatoryEvents.slice(1)
    } });
    return db.save(row, row.state).version;
  });
  assert.throws(() => runtime.decide({ ...run.approval, runId: run.id, expectedVersion: version, actorKey,
    authorization, decision: 'ACCEPT_SIMULATION_REVIEW' }), { code: 'STALE_APPROVAL' });
  assert.equal(db.one('SELECT count(*) AS n FROM owner_decision').n, 0);
});

test('FQG-07 blocks missing mandatory events despite aggregate 99', async (t) => {
  const { db, runtime } = createRuntime(t);
  const run = await runtime.runSimulation(task(), { actorKey, variant: 'NARRATIVE_OMISSION' });
  const report = artifactBy(run, 'NARRATIVE_COVERAGE_REPORT');
  const result = finalQualityGate({ mode: 'FULL_PRODUCTION', completed: run.tasks.filter(({ state }) => state === 'DONE').map(({ code }) => code),
    contexts: run.stages.map(({ context }) => context), findings: run.findings,
    manuscript: db.artifact(run.artifacts.at(-1).id, run.id), blueprint: db.artifact(artifactBy(run, 'CHAPTER_BLUEPRINT').id, run.id),
    narrativeReport: report.payload.coverage, narrativeVerifier: { actor: 'AGT-05', taskId: report.task_id },
    independent: artifactBy(run, 'INDEPENDENT_ASSESSMENT').payload, verification: artifactBy(run, 'AUDIT_REPORT').payload,
    scores: Object.fromEntries(Object.keys(MANUSCRIPT_WEIGHTS).map((key) => [key, 99])) });
  assert.equal(result.weightedScore, 99);
  assert.equal(result.verdict, 'BLOCKED');
  assert.deepEqual(result.checks.filter(({ status }) => status === 'FAIL').map(({ id }) => id), ['FQG-07']);
});

test('FQG-07 ignores a model completeness claim without evidence and limits the Quick Assist exemption', () => {
  const inputs = narrativeFixture('NARRATIVE_OMISSION');
  inputs.manuscript.payload.modelRecommendation = 'COMPLETE';
  inputs.report = { ...inputs.report, events: inputs.report.events.map((entry) => ({ ...entry, status: 'VERIFIED_PRESENT' })) };
  assert.equal(validateNarrativeCoverage(inputs).pass, false);
  assert.deepEqual(validateNarrativeCoverage({ ...inputs, report: null }).issues, ['MISSING_OR_STALE_COVERAGE']);
  assert.equal(validateNarrativeCoverage({ ...inputs, localExemption: 'NON_MATERIAL_QUICK_ASSIST' }).pass, false);
  assert.equal(validateNarrativeCoverage({ ...inputs, blueprint: null,
    localExemption: 'NON_MATERIAL_QUICK_ASSIST' }).status, 'NOT_APPLICABLE_WITH_AUTHORIZATION');
});

const now = 500000000;
const candidate = (id = 'demo', metrics = {}, overrides = {}) => ({
  ...simulationModel(now), id, rankingMetrics: {
    provenance: 'SYNTHETIC', qualityByRole: { 'AGT-02': 80, 'AGT-03': 70 }, reliabilityPercent: 90,
    comparableCostUsd: 0.25, latencyMs: 15000, availabilityPercent: 100, ...metrics
  }, ...overrides
});

test('MODEL-01 weighted formula uses 45/20/20/10/5 and normalized scores', () => {
  assert.deepEqual(Object.values(MODEL_RANKING_WEIGHTS), [45, 20, 20, 10, 5]);
  const result = rankSimulationModels('AGT-02', [candidate()], now)[0];
  assert.deepEqual(Object.values(result.dimensions), [80, 90, 50, 50, 100]);
  assert.equal(result.score, 74);
  assert.equal(result.provenance, 'SYNTHETIC');
});

test('MODEL-02 weighted rank wins over lexically earlier ID', () => {
  const better = candidate('z-better', { qualityByRole: { 'AGT-02': 99 } });
  const worse = candidate('a-worse', { qualityByRole: { 'AGT-02': 10 } });
  assert.equal(routeModel('AGT-02', [worse, better], now).id, 'z-better');
});

test('MODEL-03 high score cannot compensate for missing capabilities or capacity', () => {
  const high = candidate('high', { qualityByRole: { 'AGT-02': 100 } }, { maxOutputTokens: 1 });
  const low = candidate('low', { qualityByRole: { 'AGT-02': 1 } });
  const noCapability = candidate('high2', {}, { capabilities: [] });
  const smallWindow = candidate('high3', {}, { contextWindow: 1 });
  assert.deepEqual(rankSimulationModels('AGT-02', [high, noCapability, smallWindow, low], now)
    .map(({ candidate: { id } }) => id), ['low']);
});

test('MODEL-04 invalid pricing, privacy and stale metadata fail before ranking', () => {
  for (const overrides of [
    { verifiedPricing: { input: 1, output: 0 } }, { verifiedPricing: { input: 0 } }, { privacy: 'UNKNOWN' },
    { privacy: 'SYNTHETIC_ONLY', metadataVerifiedAt: now - 86400001 }, { metadataVerifiedAt: now + 1 }
  ]) assert.throws(() => routeModel('AGT-02', [candidate('bad', {}, overrides)], now), { code: 'NO_ELIGIBLE_MODEL' });
});

test('MODEL-05 missing or untrusted ranking metrics receive zero credit', () => {
  const missing = scoreSimulationModel('AGT-02', candidate('missing', {}, { rankingMetrics: null }));
  assert.equal(missing.score, 0);
  assert.equal(missing.provenance, 'MISSING_METRICS');
  const partial = scoreSimulationModel('AGT-02', candidate('partial', {
    qualityByRole: { 'AGT-02': 101 }, latencyMs: -1, reliabilityPercent: undefined, comparableCostUsd: null
  }));
  assert.deepEqual(Object.values(partial.dimensions), [0, 0, 0, 0, 100]);
  assert.equal(scoreSimulationModel('AGT-02', candidate('external-metrics', { provenance: 'PRODUCTION' })).score, 0);
});

test('MODEL-06 lower comparable cost has higher fixed-anchor efficiency', () => {
  const score = (cost) => scoreSimulationModel('AGT-02', candidate('m', { comparableCostUsd: cost })).dimensions.costEfficiency;
  assert.deepEqual([0, 0.25, 0.5, 0.75, null].map(score), [100, 50, 0, 0, 0]);
});

test('MODEL-07 lower latency has higher fixed-anchor efficiency', () => {
  const score = (latency) => scoreSimulationModel('AGT-02', candidate('m', { latencyMs: latency })).dimensions.latencyEfficiency;
  assert.deepEqual([0, 15000, 30000, 60000, null].map(score), [100, 50, 0, 0, 0]);
});

test('MODEL-08 equal-score deterministic tie uses model ID independent of input order', () => {
  const a = candidate('a');
  const z = candidate('z');
  assert.equal(routeModel('AGT-02', [z, a], now).id, 'a');
  assert.equal(routeModel('AGT-02', [a, z], now).id, 'a');
});

test('MODEL-09 candidate order depends on the authorized role quality score', () => {
  const a = candidate('a', { qualityByRole: { 'AGT-02': 99, 'AGT-03': 15 } });
  const b = candidate('b', { qualityByRole: { 'AGT-02': 15, 'AGT-03': 99 } });
  assert.equal(routeModel('AGT-02', [a, b], now).id, 'a');
  assert.equal(routeModel('AGT-03', [a, b], now).id, 'b');
});

test('MODEL-10 fallback reapplies eligibility and blocks uncertain dispatch', () => {
  const choices = [candidate('top'), candidate('second'), candidate('ineligible', {}, { privacy: 'UNKNOWN' })];
  assert.equal(routeModel('AGT-02', choices, now, { failedModelId: 'top', dispatchState: 'NOT_DISPATCHED' }).id, 'second');
  assert.throws(() => routeModel('AGT-02', choices, now, { failedModelId: 'top', dispatchState: 'OUTCOME_UNKNOWN' }),
    { code: 'FALLBACK_DISPATCH_UNSAFE' });
  assert.throws(() => routeModel('AGT-02', [choices[0], choices[2]], now,
    { failedModelId: 'top', dispatchState: 'REJECTED_BEFORE_DISPATCH' }), { code: 'NO_ELIGIBLE_MODEL' });
});

test('MODEL-11 no eligible candidate fails closed', () => {
  assert.throws(() => routeModel('AGT-02', [], now), { code: 'NO_ELIGIBLE_MODEL' });
  assert.throws(() => routeModel('AGT-02', [candidate('offline', {}, { available: false })], now),
    { code: 'NO_ELIGIBLE_MODEL' });
});

test('MODEL-12 mock ranking cannot qualify production or authorize live inference', () => {
  assert.throws(() => routeModel('AGT-02', [candidate('nominal', {}, { qualification: 'QUALIFIED' })], now),
    { code: 'NO_ELIGIBLE_MODEL' });
  assert.equal(routeModel('AGT-02', [candidate()], now).qualification, 'NOT_YET_VALIDATED');
  assert.throws(() => authorizeIntelligenceSimulationStage({
    mode: 'LIVE', provider: 'demo', env: { AI_LIVE_ENABLED: 'true' }
  }), { code: 'INTELLIGENCE_LIVE_BLOCKED' });
});

test('SPEC-03 Guardian checks source anchors and reports fabricated evidence as unverified', async () => {
  const context = await compileContext(knowledge, task(), 'AGT-03', { budget: { contextWindow: 32768 } });
  const claim = { type: 'OBJECTIVE', factKey: 'lantern.mechanism', value: 'manual', evidenceId: 'bible#v1' };
  assert.equal(assessClaims({ claims: [claim] }, context)[0].verdict, 'SUPPORTED');
  const unknown = { type: 'OBJECTIVE', factKey: 'fake-claim', value: 'manual', evidenceId: 'bible#nonexistent-anchor' };
  const finding = assessClaims({ claims: [unknown] }, context)[0];
  assert.equal(finding.verdict, 'UNVERIFIED');
  assert.equal(finding.severity, 'MAJOR');
  assert.ok(finding.evidence.length);
  assert.ok(finding.evidence.every(({ knowledgeId, anchor }) => knowledgeId !== unknown.evidenceId && typeof anchor === 'string'));
});

test('SPEC-04 Editor resolves authoritative diction provenance and rejects forged locked canon evidence', () => {
  const draft = artifact('Bagus menunggu.');
  const result = evaluateEditorialProposal(draft, editorContext, proposalFor(draft), scope);
  assert.deepEqual(result.dictionRules, [{ id: 'diction#diction', source: 'diction', anchor: 'diction' }]);
  assert.throws(() => evaluateEditorialProposal(draft, editorContext, proposalFor(draft, {
    canonProposals: [{ factKey: 'lantern.mechanism', evidenceId: 'bible#bad-reference', value: 'electric' }]
  }), scope), { code: 'EDITOR_CANON_EVIDENCE_INVALID' });
});

test('SPEC-05 stored messages bind task and role identity and request replay creates no duplicate events', async (t) => {
  const { runtime } = createRuntime(t);
  const first = await runtime.runSimulation(task(), { actorKey, requestKey: 'message-replay-check' });
  const second = await runtime.runSimulation(task(), { actorKey, requestKey: 'message-replay-check' });
  assert.equal(first.id, second.id);
  assert.deepEqual(second.messages, first.messages);
  const accepted = new Set(first.tasks.map(({ id }) => id));
  assert.equal(new Set(first.messages.map(({ idempotencyRef }) => idempotencyRef)).size, first.messages.length);
  const dependencyGraph = first.tasks.map(({ id, contract }) => ({ id, dependencies: contract.dependencies }));
  assert.doesNotThrow(() => validateTaskDependencies(dependencyGraph));
  assert.throws(() => validateTaskDependencies([{ id: 'first', dependencies: ['unknown'] }]), { code: 'TASK_DEPENDENCY_INVALID' });
  assert.ok(first.tasks.every(({ contract }) => contract.expectedOutputTypes.length && contract.scope === 'CHAPTER'));
  for (const message of first.messages) {
    assert.equal(message.workflowId, first.id);
    assert.equal(message.projectId, first.projectId);
    assert.equal(message.snapshotRef.id, first.snapshotId);
    assert.ok(!message.taskId || accepted.has(message.taskId));
  }
  for (const message of first.messages.filter(({ type }) => type === 'TASK_ACKNOWLEDGEMENT')) {
    assert.equal(message.sender, first.tasks.find(({ id }) => id === message.taskId).agent);
  }
});

test('SPEC-06 missing Auditor coverage blocks the actual quality gate despite otherwise valid evidence', async (t) => {
  const { db, runtime } = createRuntime(t);
  const run = await runtime.runSimulation(task(), { actorKey });
  const report = artifactBy(run, 'NARRATIVE_COVERAGE_REPORT');
  const result = finalQualityGate({ mode: 'FULL_PRODUCTION', completed: run.tasks.filter(({ state }) => state === 'DONE').map(({ code }) => code),
    contexts: run.stages.map(({ context }) => context), findings: run.findings,
    manuscript: db.artifact(run.approval.artifactId, run.id), blueprint: db.artifact(artifactBy(run, 'CHAPTER_BLUEPRINT').id, run.id),
    narrativeReport: report.payload.coverage, narrativeVerifier: { actor: 'AGT-05', taskId: report.task_id },
    independent: { ...artifactBy(run, 'INDEPENDENT_ASSESSMENT').payload, coverage: 99 },
    verification: artifactBy(run, 'AUDIT_REPORT').payload,
    scores: { ...Object.fromEntries(Object.keys(MANUSCRIPT_WEIGHTS).map((key) => [key, 80])), canonCompliance: 100, pov: 90 } });
  assert.equal(result.weightedScore, 85);
  assert.equal(result.verdict, 'BLOCKED');
  assert.deepEqual(result.checks.filter(({ status }) => status === 'FAIL').map(({ id }) => id), ['FQG-11']);
});

test('SPEC-07 the workflow quality gate rejects a skipped mandatory Editor stage', async (t) => {
  const { db, runtime } = createRuntime(t);
  const id = runtime.start(task(), { actorKey });
  const before = await runtime.advance(id, { actorKey, limit: 3 });
  assert.equal(before.tasks.find(({ code }) => code === 'EDITOR').state, 'PENDING');
  db.tx(() => {
    const row = db.workflow(id, before.projectId, actorKey);
    db.run("UPDATE task SET state='SKIPPED' WHERE workflow_id=? AND code='EDITOR'", id);
    db.save(row, row.state);
  });
  const result = await runtime.advance(id, { actorKey });
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.quality.checks.find(({ id: key }) => key === 'FQG-12').status, 'FAIL');
  assert.equal(result.approval, null);
});

test('SPEC-08 finding deduplication and provenance persist through an actual process restart', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tws-finding-v134-'));
  const path = join(dir, 'workflow.sqlite');
  const db = openIntelligenceStore(path);
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  const workerActor = 'test-owner';
  const runtime = createCollaborationRuntime({ db, knowledge, service: createAiAgentService() });
  const id = runtime.start(task(), { actorKey: workerActor, variant: 'REVISION_LIMIT' });
  const before = await runtime.advance(id, { actorKey: workerActor, limit: 3 });
  const original = before.findings.find(({ code }) => code === 'lantern.mechanism');
  assert.ok(original);
  const recovery = spawnSync(process.execPath, ['tests/collaboration-process-fixture.mjs', path, 'recover', id], {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024
  });
  assert.equal(recovery.status, 0, recovery.stdout + recovery.stderr);
  const restored = JSON.parse(recovery.stdout);
  const material = restored.findings.filter(({ code }) => code === 'lantern.mechanism');
  assert.equal(material.length, 1);
  assert.equal(material[0].id, original.id);
  assert.deepEqual(material[0].provenance.slice(0, original.provenance.length), original.provenance);
  assert.equal(restored.status, 'HUMAN_DECISION_REQUIRED');
});

test('SPEC-09 independent audit version stays immutable after a later authorized revision', async (t) => {
  const { db, runtime } = createRuntime(t);
  const original = await runtime.runSimulation(task(), { actorKey });
  const prior = artifactBy(original, 'INDEPENDENT_ASSESSMENT');
  runtime.control(original.id, actorKey, 'REVISE', original.version);
  const revised = await runtime.advance(original.id, { actorKey });
  assert.notEqual(artifactBy(revised, 'INDEPENDENT_ASSESSMENT').id, prior.id);
  assert.equal(db.artifact(prior.id, original.id).hash, prior.hash);
  assert.deepEqual(db.artifact(prior.id, original.id).payload, prior.payload);
});

test('SPEC-10 emergency stop during a workflow prevents the next Guardian dispatch', async (t) => {
  const { runtime } = createRuntime(t, async (input, output, service) => {
    if (input.agentId === 'AGT-02') await service.setEmergencyStop(true);
    return output;
  });
  const result = await runtime.runSimulation(task(), { actorKey });
  const guardian = result.tasks.find(({ agent }) => agent === 'AGT-03');
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.block.code, 'EMERGENCY_STOP_ACTIVE');
  assert.ok(result.attempts.some((attempt) => attempt.task_id === guardian.id && attempt.state === 'NOT_DISPATCHED'));
  assert.ok(!result.attempts.some((attempt) => attempt.task_id === guardian.id && attempt.reservation_ref));
  assert.equal(result.actualPaidUsd, 0);
});
