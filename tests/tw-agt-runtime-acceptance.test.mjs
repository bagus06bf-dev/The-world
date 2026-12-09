import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openIntelligenceStore, sha256 } from '../local/intelligence-store.mjs';
import { createCollaborationRuntime } from '../local/collaboration-runtime.mjs';
import { simulationModel, POLICY_VERSION } from '../local/specialized-agents.mjs';
import { dependencyEvidence, guardianDependencies } from '../local/intelligence-dependencies.mjs';
import { bindDeterministicFindings, guardianFindingBinding, manuscriptAnchor, validateGuardianFinding } from '../local/intelligence-guardian.mjs';
import { guardianAuditCoverage, calculateCoverage, coverageApplies } from '../local/intelligence-audit-coverage.mjs';
import { bindDraftCompleteness, editorialCoverage, editorialFindingHandoff, prepareEditorialInput } from '../local/intelligence-editor-contract.mjs';
import { independentTextDiff, verifyEditorialRevision } from '../local/intelligence-revision-audit.mjs';
import { verifyQualifiedRouting, verifyRoleQualification } from '../local/intelligence-model-qualification.mjs';
import { QUALIFICATION_RUBRICS } from '../local/intelligence-specification.mjs';
import { createSyntheticKnowledgeStore, SYNTHETIC_SOURCES, SYNTHETIC_PROJECT, SYNTHETIC_CANON_VERSION } from '../worker/intelligence-fixtures.js';
import { makeSourceRegistry, contentHash, createKnowledgeStore } from '../worker/intelligence-knowledge.js';
import { createAiAgentService } from '../worker/ai-orchestrator.js';

const actorKey = 'test-owner';
const task = (changes = {}) => ({ taskId: crypto.randomUUID(), contextMode: 'FULL_PRODUCTION', targetChapter: 'N001',
  operation: 'NEW_CHAPTER', projectId: SYNTHETIC_PROJECT, ...changes });
const latest = (run, kind) => run.registry.findLast((item) => item.kind === kind);
const byId = (db, run, kind) => db.artifact(latest(run, kind)?.id, run.id);
const scopeRef = ({ id, revision }) => ({ id, revision });
const opts = { actorKey };
async function fixture(t, { knowledge, transform, persistent = false, offlineQualificationFixture } = {}) {
  const directory = persistent ? mkdtempSync(join(tmpdir(), 'tw-closure-')) : null;
  const path = persistent ? join(directory, 'workflow.sqlite') : ':memory:';
  const db = openIntelligenceStore(path);
  t.after(() => { db.close(); if (directory) rmSync(directory, { force: true, recursive: true }); });
  knowledge ??= await createSyntheticKnowledgeStore();
  const service = createAiAgentService();
  const runtime = createCollaborationRuntime({ db, knowledge, offlineQualificationFixture, service: transform ? { ...service,
    async runIntelligenceSimulationStage(args) {
      return transform(args, await service.runIntelligenceSimulationStage(args), db);
    }
  } : service });
  return { db, runtime, knowledge, path };
}

function graphSources({ missing = false, conflicted = false, cycle = false, cross = false, derived = false } = {}) {
  const sources = structuredClone(SYNTHETIC_SOURCES);
  const relationship = (to, type = 'DEPENDS_ON', extra = {}) => ({ from: 'lantern', to: 'bagus', type, toEvidenceId: to, ...extra });
  const volume = (number, options) => ({
    ...sources[0], sourceId: 'fixture-volume-' + number, title: 'Volume sintetis ' + number, content: '# F' + number + ' {#fact}\nFakta uji sintetis.',
    ...(options.status === 'DERIVED' ? { sourceType: 'DERIVED_INDEX' } : {}),
    annotations: { fact: { type: options.kind ?? 'WORLD_FACT', domain: options.domain ?? 'canon', memoryCategory: 'CANON',
      status: options.status ?? 'LOCKED_CANON', volume: number,
      entities: number === 2 ? ['bagus', 'lantern'] : ['lantern'], temporal: { story: { from: 1, until: 20 } },
      fact: { key: options.factKey ?? 'fixture.fact.' + number, value: options.value ?? number },
      scope: options.scope ?? 'WORLD', ...(options.scope ? { knowers: ['bagus'] } : {}),
      ...options.meta, relationships: options.edges ?? [] } }
  });
  sources[0].annotations.v1.relationships = [relationship(missing ? 'fixture-volume-2#missing' : 'fixture-volume-2#fact',
    'DEPENDS_ON', cross ? { projectId: 'other-project' } : {})];
  sources.push(
    volume(2, { kind: 'CHARACTER_STATE', domain: 'character', status: derived ? 'DERIVED' : undefined,
      edges: [relationship('fixture-volume-3#fact')] }),
    volume(3, { kind: 'EVENT', domain: 'timeline', edges: cycle ? [relationship('bible#v1')] : [] }),
    volume(4, { edges: [relationship('bible#v1')] }),
    volume(5, { domain: 'character', scope: 'CHARACTER_KNOWN', meta: { chapter: 'N001', temporal: { story: { from: 1, until: 20 }, acquired: { from: 2 } } }, edges: [relationship('fixture-volume-4#fact')] }),
    volume(6, { edges: [relationship('bible#v1')] }),
    volume(7, { edges: [relationship('fixture-volume-4#fact'), relationship('fixture-volume-6#fact')] })
  );
  sources[0].annotations.v1.relationships.push(relationship('fixture-volume-8#fact', 'CAUSES'));
  sources.push(volume(8, { edges: [] }));
  if (conflicted) sources.push(volume(9, { factKey: 'fixture.fact.2', value: 'contradicts volume 2' }));
  return sources;
}

async function indexGraph(options) {
  const sources = graphSources(options);
  const decisions = await Promise.all(sources.map(async (source) => ({
    projectId: SYNTHETIC_PROJECT, kind: 'SYNTHETIC', sourceId: source.sourceId, version: source.version,
    sourceType: source.sourceType, decisionId: 'closure-fixture:' + source.sourceId, digest: await contentHash(source)
  })));
  const registry = makeSourceRegistry({ projectId: SYNTHETIC_PROJECT, kind: 'SYNTHETIC', requiredCanonVersion: SYNTHETIC_CANON_VERSION, decisions });
  const knowledge = createKnowledgeStore(registry);
  await knowledge.activate(sources);
  return knowledge;
}

const dependencyRequest = (snapshot, options = {}) => ({ projectId: SYNTHETIC_PROJECT, sourceSnapshot: scopeRef(snapshot),
  clocks: { story: 10, acquired: 10 }, references: [{ knowledgeId: 'bible#v1' }], ...options });

test('E2E-CLOSURE-01 Guardian consumes Volume 2 and 3 evidence in the persisted N001 finding', async (t) => {
  const knowledge = await indexGraph();
  const { runtime, db } = await fixture(t, { knowledge });
  const id = runtime.start(task(), opts);
  const run = await runtime.advance(id, { ...opts, limit: 3 });
  assert.equal(run.status, 'READY', JSON.stringify(run.block));
  const guardian = latest(run, 'CANON_FINDINGS_REPORT');
  const evidence = db.artifact(guardian.payload.dependencyEvidenceRef, run.id);
  assert.equal(guardian.task_id, evidence.task_id);
  const finding = guardian.payload.findings.find(({ code }) => code === 'lantern.mechanism');
  assert.deepEqual(finding.evidence.filter(({ volume }) => volume > 1).map(({ volume }) => volume), [2, 3]);
  const refs = finding.evidenceReferences.filter(({ evidenceId }) => evidenceId.startsWith('fixture-volume'));
  for (const item of refs) {
    const unit = knowledge.getActive().units.find(({ knowledge_id }) => knowledge_id === item.evidenceId);
    assert.equal(item.sourceAnchor, unit.source_anchor);
    assert.equal(item.contentHash, unit.content_hash);
    assert.equal(item.sourceVersion, unit.source_version);
    assert.equal(item.authorityStatus, 'LOCKED_CANON');
    assert.deepEqual(item.temporalValidity, { story: { from: 1, until: 20 } });
    assert.equal(item.verifiedByRuntime, true);
    assert.equal(item.supportRelation, 'CONTEXT');
  }
  assert.deepEqual(evidence.payload.dependencies.entries.map(({ path }) => path.length), [1, 2]);
});

test('E2E-CLOSURE-02 Guardian persists deterministic multi-hop and branching impact without editing artifacts', async (t) => {
  const knowledge = await indexGraph();
  const original = knowledge.getActive();
  const { runtime, db } = await fixture(t, { knowledge });
  const id = runtime.start(task(), opts);
  const before = await runtime.advance(id, { ...opts, limit: 2 });
  const run = await runtime.advance(id, { ...opts, limit: 1 });
  const impact = latest(run, 'GUARDIAN_IMPACT_REPORT');
  assert.equal(impact.payload.complete, true);
  assert.deepEqual(impact.payload.entries.map(({ evidence }) => evidence.volume), [4, 6, 8, 5, 7]);
  assert.equal(impact.payload.entries.filter(({ evidence }) => evidence.volume === 7).length, 1);
  assert.equal(impact.payload.entries.find(({ evidence }) => evidence.volume === 8).path[0].type, 'CAUSES');
  const branch = impact.payload.entries.find(({ evidence }) => evidence.volume === 5);
  assert.deepEqual(branch.path.map(({ to }) => to), ['fixture-volume-4#fact', 'fixture-volume-5#fact']);
  assert.equal(branch.evidence.chapter, 'N001');
  assert.ok(impact.payload.entries.every(({ status }) => status === 'POTENTIAL_IMPACT'));
  assert.equal(knowledge.getActive(), original);
  assert.equal(db.artifact(before.artifacts[0].id, id).hash, run.artifacts[0].contentHash);
  assert.equal(run.artifacts.length, before.artifacts.length);
});

test('CG-14 and CG-20 reject stale, malformed, missing, derived and cross-project evidence and distinguish conflict', async (t) => {
  const snapshot = (await indexGraph()).getActive();
  for (const reference of [
    { knowledgeId: 'bible#v1', sourceVersion: 'old' },
    { knowledgeId: 'bible#v1', anchor: 'invented' },
    { knowledgeId: 'bible#v1', hash: '0'.repeat(64) },
    { knowledgeId: 'fixture-volume-2#fact', eventId: 'fixture-volume-2#fact' }
  ]) assert.throws(() => guardianDependencies(snapshot, dependencyRequest(snapshot, { references: [reference] })), { code: 'DEPENDENCY_REFERENCE_INVALID' });
  assert.throws(() => guardianDependencies(snapshot, dependencyRequest(snapshot, { sourceSnapshot: { ...scopeRef(snapshot), revision: 0 } })),
    { code: 'DEPENDENCY_SNAPSHOT_MISMATCH' });
  assert.throws(() => guardianDependencies(snapshot, dependencyRequest(snapshot,
    { references: [{ knowledgeId: 'bible#v1', projectId: 'foreign' }] })), { code: 'PROJECT_SCOPE_MISMATCH' });
  await assert.rejects(indexGraph({ cross: true }), { code: 'PROJECT_SCOPE_MISMATCH' });
  const bounded = guardianDependencies(snapshot, dependencyRequest(snapshot, { maxDepth: 1 }));
  assert.equal(bounded.impact.limitReached, true);
  assert.equal(bounded.dependencies.complete, false);
  assert.equal(guardianDependencies(snapshot, dependencyRequest(snapshot, { maxNodes: 1 })).dependencies.limitReached, true);
  const affected = guardianDependencies(snapshot, dependencyRequest(snapshot, { artifacts: [
    { id: 'artifact-index', version: 1, knowledgeIds: ['fixture-volume-7#fact'] }
  ] }));
  assert.deepEqual(affected.impact.entries.find(({ evidence }) => evidence.volume === 7).affectedArtifacts, [{ id: 'artifact-index', version: 1 }]);
  const event = guardianDependencies(snapshot, dependencyRequest(snapshot, { references: [{ eventId: 'fixture-volume-3#fact' }] }));
  assert.deepEqual(event.dependencies.entries, []);
  assert.ok(event.impact.entries.some(({ evidence, path }) => evidence.knowledgeId === 'bible#v1' &&
    path.map(({ to }) => to).join(' → ') === 'fixture-volume-2#fact → bible#v1'));
  assert.deepEqual(guardianDependencies(snapshot, dependencyRequest(snapshot, { references: [{ knowledgeId: 'bible#flkr' }] })).impact.entries, []);
  assert.ok(guardianDependencies(snapshot, dependencyRequest(snapshot, { references: [{ entityId: 'lantern' }] })).rootReferences.includes('bible#v1'));
  const cyclic = (await indexGraph({ cycle: true })).getActive();
  assert.deepEqual(guardianDependencies(cyclic, dependencyRequest(cyclic)).dependencies.cycles[0],
    ['bible#v1', 'fixture-volume-2#fact', 'fixture-volume-3#fact', 'bible#v1']);
  const conflict = (await indexGraph({ conflicted: true })).getActive();
  assert.equal(guardianDependencies(conflict, dependencyRequest(conflict)).dependencies.conflicts[0].status, 'CONFIRMED_SOURCE_CONFLICT');
  for (const options of [{ missing: true }, { derived: true }]) {
    const knowledge = await indexGraph(options);
    const { runtime } = await fixture(t, { knowledge });
    const run = await runtime.runSimulation(task(), opts);
    assert.equal(run.status, 'BLOCKED', JSON.stringify(run.block));
    assert.equal(run.block.code, 'GUARDIAN_COVERAGE_INCOMPLETE');
    assert.ok(run.findings.some(({ code, verdict }) => code === 'DEPENDENCY_UNVERIFIED' && verdict === 'UNVERIFIED'));
  }
});

test('E2E-CLOSURE-03 malformed Guardian output is rejected before finding persistence and cannot move to Editor', async (t) => {
  const { runtime } = await fixture(t, { transform: (args, out) =>
    args.agentId === 'AGT-03' ? { ...out, guardianFindings: [{ severity: 'INFO', status: 'RESOLVED' }] } : out });
  const run = await runtime.runSimulation(task(), opts);
  assert.equal(run.status, 'BLOCKED');
  assert.equal(run.block.code, 'GUARDIAN_FINDING_INVALID');
  assert.deepEqual(run.findings, []);
  assert.equal(latest(run, 'CANON_FINDINGS_REPORT'), undefined);
  assert.equal(run.tasks.find(({ code }) => code === 'EDITOR').state, 'PENDING');
});

const snapshotRef = { id: 'closure-snapshot', revision: 1 };
const manuscript = (text, options = {}) => {
  const payload = { text, draftStatus: 'FIXTURE_COMPLETE', sourceSnapshot: snapshotRef, pov: 'bagus', claims: [], protectedRegions: [], ...options.payload };
  return { id: options.id ?? 'source', version: options.version ?? 1, task_id: options.taskId ?? 'editor-task',
    workflow_id: 'workflow', kind: options.kind ?? 'MANUSCRIPT_DRAFT', parent_id: options.parent ?? null, lifecycle: 'PROPOSED',
    payload, hash: sha256(JSON.stringify(payload)) };
};

test('CG-15 strict provenance, severity, evidence sufficiency, binding and lifecycle validation', () => {
  const artifact = manuscript('Lentera manual.');
  const source = { knowledgeId: 'vol#rule', sourceId: 'vol', sourceVersion: 'v1', anchor: 'rule',
    hash: sha256('fixture source'), authorityStatus: 'LOCKED_CANON', temporalValidity: {} };
  const binding = guardianFindingBinding({ id: 'workflow', snapshot_id: snapshotRef.id, snapshot_revision: 1 },
    { id: 'guardian-task' }, artifact, { targetChapter: 'N001', sceneAnchor: 'n001', retrievedSources: [source] },
    { dependencies: { entries: [], conflicts: [] } });
  const [valid] = bindDeterministicFindings([{ code: 'rule', domain: 'canon', verdict: 'CONTRADICTED', severity: 'MAJOR',
    recommendation: 'Periksa mekanisme lentera.', evidence: [source] }], binding);
  assert.equal(validateGuardianFinding(valid, binding).evidenceReferences[0].verifiedByRuntime, true);
  const invalid = [
    { description: undefined }, { findingId: '' }, { severity: 'INFO' }, { claimStatus: 'PASS' }, { agentId: 'AGT-04' },
    { workflowId: 'elsewhere' }, { taskId: 'another-task' }, { artifactId: 'made-up' },
    { artifactVersion: 0 }, { sourceSnapshot: { ...snapshotRef, revision: 0 } },
    { targetAnchor: { start: 0, end: 300, hash: 'not-valid' } },
    { evidenceReferences: [{ ...valid.evidenceReferences[0], sourceAnchor: 'invented' }] },
    { evidenceReferences: [{ ...valid.evidenceReferences[0], evidenceId: 'fabricated' }] },
    { evidenceReferences: [...valid.evidenceReferences, ...valid.evidenceReferences] }, { evidenceStatus: 'CONFLICTING' },
    { evidenceStatus: 'INSUFFICIENT', evidenceReferences: [] }, { findingStatus: 'REVALIDATION' }, { findingStatus: 'RESOLVED' },
    { verificationStatus: 'VERIFIED_BY_RUNTIME' }, { ownerDecisionRequired: 'yes' }, { category: 'CGC-99' }
  ];
  for (const mutation of invalid) assert.throws(() => validateGuardianFinding({ ...valid, ...mutation }, binding), { code: 'GUARDIAN_FINDING_INVALID' });
  assert.equal(validateGuardianFinding({ ...valid, claimStatus: 'UNVERIFIED', evidenceStatus: 'INSUFFICIENT', evidenceReferences: [] },
    binding).findingStatus, 'OPEN');
});

test('E2E-CLOSURE-04 Guardian coverage cannot be self-certified and incomplete scope blocks acceptance', async (t) => {
  const { runtime } = await fixture(t, { transform: (args, out) => args.agentId === 'AGT-03' ?
    { ...out, coverage: 100, guardianObservations: [] } : out });
  const run = await runtime.runSimulation(task(), opts);
  assert.equal(run.status, 'BLOCKED');
  assert.equal(run.block.code, 'GUARDIAN_COVERAGE_INCOMPLETE');
  const { coverage } = latest(run, 'GUARDIAN_COVERAGE_REPORT').payload;
  assert.ok(coverage.missing.length > 0);
  assert.equal(coverage.coverage, 0);
  assert.equal(run.tasks.find(({ code }) => code === 'GUARDIAN').state, 'BLOCKED');
  assert.equal(run.approval, null);
});

test('CG-17 audit denominator checks missing mandatory rules, FLKR, scenes, exemptions and version binding', () => {
  const artifact = manuscript('Adegan lengkap.', { payload: { flkrConsidered: ['flkr#needed'],
    sceneManifest: [{ anchor: 'scene1', complete: true }] } });
  const req = { task: { id: 'guardian', contract: { operation: 'CHAPTER_VALIDATION', scope: 'CHAPTER' } },
    artifact, policy: POLICY_VERSION, blueprint: { id: 'blueprint', hash: 'hash', payload: { scenes: [{ anchor: 'scene1' }] } },
    dependencies: { dependencies: { complete: true, missing: [], entries: [] } }, findings: [],
    pkg: { sourceSnapshot: snapshotRef, targetChapter: 'N001', sceneAnchor: 'scene1', mandatoryRules: ['flkr#needed'],
      retrievedSources: [{ knowledgeId: 'flkr#needed', hash: sha256('fixture'), flkrKind: 'SELECTIVE' }],
      firstLifeKnowledge: [{ knowledge_id: 'flkr#needed', knowledge_type: 'FLKR_RECORD' }],
      characterKnowledge: [], timelineConstraints: [],
      validationFindings: [{ id: 'CVG-04', status: 'PASS' }, { id: 'CVG-05', status: 'NOT_APPLICABLE', reason: 'authorized fixture scope' },
        { id: 'CVG-07', status: 'PASS' }] } };
  const complete = guardianAuditCoverage(req);
  assert.equal(complete.complete, true);
  assert.deepEqual(complete.notApplicable, ['CONTEXT_CHECK:CVG-05']);
  assert.ok(coverageApplies(complete, artifact, req.pkg, req.task, POLICY_VERSION));
  assert.equal(coverageApplies(complete, { ...artifact, version: 2 }, req.pkg, req.task, POLICY_VERSION), false);
  assert.equal(coverageApplies(complete, artifact, { ...req.pkg, sourceSnapshot: { ...snapshotRef, id: 'replacement' } }, req.task, POLICY_VERSION), false);
  const failed = guardianAuditCoverage({ ...req, artifact: { ...artifact, payload: { ...artifact.payload, flkrConsidered: [] } },
    pkg: { ...req.pkg, mandatoryRules: [...req.pkg.mandatoryRules, 'rule#missing'] },
    blueprint: { ...req.blueprint, payload: { scenes: [{ anchor: 'scene1' }, { anchor: 'scene2' }] } } });
  assert.deepEqual(failed.unverified.sort(), ['CONTEXT_CONSTRAINT:flkr#needed', 'FLKR:flkr#needed', 'MANDATORY_RULE:rule#missing', 'SCENE:scene2']);
  const first = complete.units[0];
  const observation = { id: first.id, binding: complete.binding, evidenceRefs: first.evidenceRefs };
  const partial = guardianAuditCoverage({ ...req, observations: [observation, observation,
    { ...observation, id: 'unknown' }, { ...observation, binding: { ...complete.binding, artifactVersion: 0 } },
    { ...observation, binding: { ...complete.binding, sourceSnapshot: { ...snapshotRef, revision: 0 } } }] });
  assert.equal(partial.verified.length, 1);
  assert.equal(partial.errors.length, 4);
  assert.equal(partial.complete, false);
  assert.equal(calculateCoverage(complete.binding, []).coverage, 100);
});

test('E2E-CLOSURE-05 Targeted Revision receives Guardian finding and only Guardian independently resolves the new artifact', async (t) => {
  const visible = [];
  const { runtime } = await fixture(t, { transform: (args, out) => {
    if (args.agentId === 'AGT-04') visible.push(args.handoff.editorial);
    return out;
  } });
  const run = await runtime.runSimulation(task({ editorMode: 'TARGETED_REVISION' }), { ...opts, variant: 'EDITOR_HANDOFF' });
  assert.equal(run.status, 'AWAITING_HUMAN_APPROVAL', JSON.stringify(run.block));
  const finding = run.findings.find(({ code }) => code === 'POV_REGRESSION');
  assert.equal(finding.status, 'RESOLVED');
  assert.equal(visible[0].findings[0].id, finding.id);
  assert.equal(visible[0].findings[0].route, 'EDITOR_THEN_GUARDIAN');
  assert.equal(visible[0].findings[0].evidence[0].sourceId, 'card-n001');
  assert.match(visible[0].regions[0].id, /^finding-region:/);
  const report = latest(run, 'EDITORIAL_REPORT');
  assert.equal(report.payload.changeType, 'CT-05');
  assert.notEqual(report.payload.baseArtifact.id, finding.artifactId);
  assert.equal(report.payload.revisedArtifact.id, finding.artifactId);
  assert.equal(finding.provenance.at(-1).agentId, 'AGT-03');
  assert.equal(finding.provenance.at(-1).artifactId, finding.artifactId);
  assert.deepEqual(run.artifacts.at(-1).findingReferences, [finding.id]);
  assert.equal(run.tasks.find(({ code }) => code === 'REVALIDATE').state, 'DONE');
});

test('ED-06 all eight profiles route differentiated scope, checks and expected outputs through runtime', async (t) => {
  const seen = new Map();
  const { runtime } = await fixture(t, { transform: (args, out) => {
    if (args.agentId === 'AGT-04') seen.set(args.simulationOperation, args.handoff.editorial);
    return out;
  } });
  const cases = [
    ['DEVELOPMENTAL_REVIEW', ['Developmental'], 'RECOMMENDATIONS_ONLY'],
    ['STRUCTURAL_EDIT', ['Structural'], 'NO_CHANGE_REQUIRED'],
    ['SCENE_REFINEMENT', ['Scene', 'Paragraph'], 'NO_CHANGE_REQUIRED'],
    ['LINE_EDIT', ['Line'], 'PATCH_PROPOSED'],
    ['COPY_EDIT', ['Copy'], 'PATCH_PROPOSED'],
    ['PROOFREAD', ['Proofreading'], 'PATCH_PROPOSED'],
    ['TARGETED_REVISION', ['Line', 'Scene'], 'PATCH_PROPOSED'],
    ['FULL_EDITORIAL_PASS', ['Developmental', 'Structural', 'Scene', 'Paragraph', 'Line', 'Copy', 'Proofreading'], 'NO_CHANGE_REQUIRED']
  ];
  for (const [editorMode, levels, judgment] of cases) {
    const local = ['LINE_EDIT', 'COPY_EDIT', 'PROOFREAD'].includes(editorMode);
    const changes = local ? { contextMode: 'QUICK_ASSIST', operation: 'LINE_EDIT', materialChange: false, quickAgent: 'AGT-04' } : {};
    if (editorMode === 'SCENE_REFINEMENT') changes.generationMode = 'SCENE_BASED';
    const run = await runtime.runSimulation(task({ ...changes, editorMode }), { ...opts,
      ...(editorMode === 'TARGETED_REVISION' ? { variant: 'EDITOR_HANDOFF' } : {}) });
    assert.equal(run.status, 'AWAITING_HUMAN_APPROVAL', editorMode + ' ' + JSON.stringify(run.block));
    const report = latest(run, 'EDITORIAL_REPORT').payload;
    assert.equal(report.mode, editorMode);
    assert.equal(report.judgment, judgment);
    assert.deepEqual(seen.get(editorMode).levels, levels);
    assert.ok(latest(run, 'EDITORIAL_COVERAGE_REPORT').payload.coverage.verified.some((id) => id.startsWith('LEVEL:' + levels[0])));
    if (editorMode === 'DEVELOPMENTAL_REVIEW') assert.equal(report.patchId, null);
  }
  assert.throws(() => runtime.start(task({ editorMode: 'AUTO_WRITE' }), opts), { code: 'EDITOR_MODE_INVALID' });
  const missing = await runtime.runSimulation(task({ editorMode: 'TARGETED_REVISION' }), opts);
  assert.equal(missing.block.code, 'EDITOR_FINDING_REQUIRED');
  assert.ok(!missing.attempts.some(({ task_id, reservation_ref }) => task_id === missing.tasks.find(({ code }) => code === 'EDITOR').id && reservation_ref));
});

test('ED-06 mode claims cannot expand scope, suppress Director review, spoof change type or change protected text', async (t) => {
  const { runtime } = await fixture(t, { transform: (args, result) => {
    if (args.agentId !== 'AGT-04') return result;
    const { artifact: { id: baseId, version: baseVersion, hash: baseHash, text }, editorial } = args.handoff;
    const request = { baseId, baseVersion, baseHash, edits: [] };
    if (editorial.mode === 'PROOFREAD') Object.assign(request, { claimedChangeType: 'CT-01', pov: 'lina' });
    if (editorial.mode === 'LINE_EDIT') {
      const end = text.indexOf('  ') + 2;
      request.edits = [{ start: end - 2, end, text: ' ' }];
    }
    if (editorial.mode === 'STRUCTURAL_EDIT') request.sceneOrder = ['unauthorized-scene'];
    if (editorial.mode === 'FULL_EDITORIAL_PASS') request.edits = [{ start: 0, end: 2, text: 'X' }];
    return { ...result, editorProposal: request };
  } });
  for (const [editorMode, code] of [['PROOFREAD', 'EDITOR_MODE_CHANGE_FORBIDDEN'], ['STRUCTURAL_EDIT', 'DIRECTOR_STRUCTURE_REQUIRED']]) {
    const run = await runtime.runSimulation(task({ editorMode }), opts);
    assert.equal(run.block.code, code, JSON.stringify(run.block));
  }
  const { runtime: withAnchor } = await fixture(t, { transform: (args, out) => {
    if (args.agentId === 'AGT-02') return { ...out, proposedText: '# Dilindungi  !\nBaris  uji.' };
    if (args.agentId === 'AGT-04') {
      const { id: baseId, hash: baseHash, version: baseVersion } = args.handoff.artifact;
      return { ...out, editorProposal: { baseId, baseHash, baseVersion, edits: [{ start: 0, end: 2, text: 'X' }] } };
    }
    return out;
  } });
  const protectedRun = await withAnchor.runSimulation(task(), opts);
  assert.equal(protectedRun.block.code, 'EDITOR_PROTECTED_REGION');
});

test('ED-15 finding handoff accepts compatible records and rejects stale, missing and forbidden evidence', async (t) => {
  const { runtime, db } = await fixture(t);
  const id = runtime.start(task({ editorMode: 'TARGETED_REVISION' }), { ...opts, variant: 'EDITOR_HANDOFF' });
  const run = await runtime.advance(id, { ...opts, limit: 3 });
  const original = db.artifact(run.artifacts.at(-1).id, id);
  const context = run.stages.find(({ agentId }) => agentId === 'AGT-03').context;
  const finding = run.findings.find(({ code }) => code === 'POV_REGRESSION');
  const config = { mode: 'TARGETED_REVISION', regions: [manuscriptAnchor(original)] };
  const other = { ...finding, id: 'second-finding' };
  const [first, second] = editorialFindingHandoff(config, original, [finding, other], context);
  assert.equal(first.route, 'EDITOR_THEN_GUARDIAN');
  assert.equal(second.id, 'second-finding');
  for (const mutation of [{ id: null, agentId: 'AGT-02' }, { artifactId: 'foreign' }, { artifactVersion: 0 },
    { sourceSnapshot: { id: 'other', revision: 1 } }]) {
    assert.throws(() => editorialFindingHandoff(config, original, [{ ...finding, ...mutation }], context), { code: 'EDITOR_FINDING_BINDING_INVALID' });
  }
  assert.throws(() => editorialFindingHandoff(config, original, [{ ...finding, evidenceReferences: [] }], context),
    { code: 'EDITOR_FINDING_EVIDENCE_REQUIRED' });
  assert.throws(() => editorialFindingHandoff({ ...config, regions: [{ start: 0, end: 5 }] }, original, [finding], context),
    { code: 'EDITOR_FINDING_SCOPE_INVALID' });
  const restricted = { ...context, retrievedSources: context.retrievedSources.map((ref) =>
    ({ ...ref, scope: 'CHARACTER_KNOWN' })) };
  assert.throws(() => editorialFindingHandoff(config, original, [finding], restricted), { code: 'EDITOR_FINDING_EVIDENCE_REQUIRED' });
  assert.equal(editorialFindingHandoff(config, original, [{ ...finding, code: 'UNSUPPORTED_FACT' }], context)[0].route, 'DIRECTOR_TO_AUTHOR');

  const { runtime: unauthorized } = await fixture(t, { transform: (args, out) => args.agentId === 'AGT-04' ?
    { ...out, editorFindingClosures: args.handoff.editorial.findings.map(({ id }) => id) } : out });
  const rejected = await unauthorized.runSimulation(task({ editorMode: 'TARGETED_REVISION' }), { ...opts, variant: 'EDITOR_HANDOFF' });
  assert.equal(rejected.block.code, 'EDITOR_FINDING_CLOSURE_FORBIDDEN');
  assert.equal(rejected.findings.find(({ code }) => code === 'POV_REGRESSION').status, 'REVISION_REQUESTED');
});

test('E2E-CLOSURE-06 truncated draft blocks Editor before dispatch and complete authorized scene passes', async (t) => {
  const calls = [];
  const { runtime } = await fixture(t, { transform: (args, out) => { calls.push(args.agentId); return out; } });
  const base = runtime.start(task(), { ...opts, variant: 'TRUNCATED' });
  const { artifacts } = await runtime.advance(base, { ...opts, limit: 2 });
  assert.equal(artifacts.at(-1).draftStatus, 'INCOMPLETE_DRAFT');
  const edit = await runtime.runSimulation(task({ sourceWorkflowId: base, contextMode: 'QUICK_ASSIST', operation: 'LINE_EDIT',
    quickAgent: 'AGT-04', materialChange: false }), opts);
  assert.equal(edit.status, 'BLOCKED');
  assert.equal(edit.block.code, 'EDITOR_INCOMPLETE_ARTIFACT');
  assert.deepEqual(calls, ['AGT-02']);
  assert.equal(edit.attempts[0].reservation_ref, null);
  const scene = await runtime.runSimulation(task({ generationMode: 'SCENE_BASED', editorMode: 'SCENE_REFINEMENT' }), opts);
  assert.equal(scene.status, 'AWAITING_HUMAN_APPROVAL', JSON.stringify(scene.block));
  assert.equal(latest(scene, 'EDITORIAL_REPORT').payload.scope, 'SCENE');
  assert.equal(scene.artifacts.at(-1).completeness.extent, 'SCENE');
});

function editorInputFixture() {
  const pkg = { targetChapter: 'N001', sceneAnchor: 'scene', sourceSnapshot: { ...snapshotRef, kind: 'SYNTHETIC' },
    validationStatus: 'PASS', chapterInstructions: [{ id: 'card' }], validationFindings: [{ id: 'CVG-09', status: 'PASS' }],
    styleRequirements: [{ knowledge_id: 'diction#required', knowledge_type: 'DICTION_RULE' }] };
  const text = '“Bagus,” kata Lina. Cahaya redup.';
  const prepared = bindDraftCompleteness({ text, draftStatus: 'FIXTURE_COMPLETE',
    sceneManifest: [{ anchor: 'scene', start: 0, end: text.length, complete: true }] },
  { chapter: pkg.targetChapter, snapshot: pkg.sourceSnapshot, extent: 'CHAPTER', sceneAnchor: pkg.sceneAnchor });
  const art = manuscript(text, { payload: prepared });
  const blueprint = { kind: 'CHAPTER_BLUEPRINT', id: 'blueprint', workflow_id: 'workflow', hash: sha256('blueprint'),
    payload: { sourceSnapshot: snapshotRef, scenes: [{ anchor: 'scene' }] } };
  const whole = { id: 'editor', contract: { operation: 'FULL_EDITORIAL_PASS', scope: 'CHAPTER' } };
  return { pkg, art, prepared, blueprint, whole };
}

test('ED-19 verified chapter, scene and paragraph bindings reject missing content, bad hash, stale manifests and false completeness', () => {
  const { pkg, art, prepared, blueprint, whole } = editorInputFixture();
  assert.equal(prepareEditorialInput(art, pkg, whole, blueprint).regions.length, 1);
  const local = { id: 'editor', contract: { operation: 'LINE_EDIT', scope: 'LOCAL' } };
  assert.equal(prepareEditorialInput(art, pkg, local, null, manuscriptAnchor(art, 0, 17)).regions[0].end, 17);
  assert.throws(() => prepareEditorialInput(art, pkg, local, null, manuscriptAnchor(art, 0, art.payload.text.length + 7)),
    { code: 'EDITOR_SCOPE_INVALID' });
  assert.throws(() => prepareEditorialInput({ ...art, version: 0 }, pkg, whole, blueprint), { code: 'EDITOR_ARTIFACT_INTEGRITY' });
  assert.throws(() => prepareEditorialInput({ ...art, hash: sha256('bad') }, pkg, whole, blueprint), { code: 'EDITOR_ARTIFACT_INTEGRITY' });
  assert.throws(() => prepareEditorialInput({ ...art, kind: 'EDITORIAL_REPORT' }, pkg, whole, blueprint), { code: 'EDITOR_ARTIFACT_INTEGRITY' });
  assert.throws(() => prepareEditorialInput(null, pkg, whole, blueprint), { code: 'EDITOR_ARTIFACT_INTEGRITY' });
  assert.throws(() => prepareEditorialInput({ ...art, payload: { ...art.payload, text: undefined } }, pkg, whole, blueprint),
    { code: 'EDITOR_ARTIFACT_INTEGRITY' });
  const incomplete = (overrides) => manuscript(prepared.text, { payload: { ...prepared, ...overrides } });
  assert.throws(() => prepareEditorialInput(incomplete({ completeness: { ...prepared.completeness, status: 'TRUNCATED' } }), pkg, whole, blueprint),
    { code: 'EDITOR_INCOMPLETE_ARTIFACT' });
  assert.throws(() => prepareEditorialInput(incomplete({ sceneManifest: [{ ...prepared.sceneManifest[0], end: 700 }] }), pkg, whole, blueprint),
    { code: 'EDITOR_SCENE_MANIFEST_INVALID' });
  assert.throws(() => prepareEditorialInput(art, { ...pkg, sourceSnapshot: { ...pkg.sourceSnapshot, revision: 2 } }, whole, blueprint),
    { code: 'EDITOR_ARTIFACT_INTEGRITY' });
  assert.throws(() => prepareEditorialInput(art, { ...pkg, sourceSnapshot: { ...pkg.sourceSnapshot, kind: 'ACTUAL' } }, whole, blueprint),
    { code: 'EDITOR_INCOMPLETE_ARTIFACT' });
});

test('ED-06 Line Edit rejects a valid mechanical patch outside the authorized local region', async (t) => {
  const { runtime, db } = await fixture(t, { transform: (args, out) => {
    if (args.agentId === 'AGT-02') return { ...out, proposedText: 'Baris  uji sebelum akhir.' };
    if (args.agentId !== 'AGT-04') return out;
    const { id: baseId, hash: baseHash, version: baseVersion, text } = args.handoff.artifact;
    const start = text.indexOf('  ');
    return { ...out, editorProposal: { baseId, baseHash, baseVersion, edits: [{ start, end: start + 2, text: ' ' }] } };
  } });
  const sourceId = runtime.start(task(), opts);
  const seed = await runtime.advance(sourceId, { ...opts, limit: 2 });
  const artifact = db.artifact(seed.artifacts[0].id, sourceId);
  const run = await runtime.runSimulation(task({ sourceWorkflowId: sourceId, editorMode: 'LINE_EDIT', contextMode: 'QUICK_ASSIST',
    operation: 'LINE_EDIT', materialChange: false, editorAnchor: manuscriptAnchor(artifact, 12, 22) }), opts);
  assert.equal(run.block.code, 'EDITOR_PATCH_OUTSIDE_SCOPE', JSON.stringify(run.block));
});

test('E2E-CLOSURE-07 partial Editor observations prevent full editorial completion and draft promotion', async (t) => {
  const { runtime } = await fixture(t, { transform: (args, out) => args.agentId === 'AGT-04' ?
    { ...out, editorObservations: [], coverage: 100 } : out });
  const run = await runtime.runSimulation(task(), opts);
  assert.equal(run.status, 'BLOCKED');
  assert.equal(run.block.code, 'EDITORIAL_COVERAGE_INCOMPLETE');
  const { coverage } = latest(run, 'EDITORIAL_COVERAGE_REPORT').payload;
  assert.ok(coverage.missing.length >= 7);
  assert.deepEqual(coverage.inspectedRegions, []);
  assert.equal(run.tasks.find(({ code }) => code === 'EDITOR').state, 'BLOCKED');
  assert.equal(run.artifacts.length, 1);
  assert.equal(run.approval, null);
});

test('ED-20 no-change counts inspected scope, while duplicate, stale, outside and missing checks remain incomplete', () => {
  const { pkg, art: artifact, blueprint, whole: task } = editorInputFixture();
  const input = prepareEditorialInput(artifact, pkg, task, blueprint);
  const args = { artifact, pkg, task, input, policy: POLICY_VERSION, assigned: [],
    edit: { judgment: 'NO_CHANGE_REQUIRED', checks: ['actual-change', 'scope'], dictionRules: [{ id: 'diction#required' }] } };
  const full = editorialCoverage(args);
  assert.equal(full.complete, true);
  assert.deepEqual(full.unmodifiedInspectedRegions, ['scene']);
  assert.deepEqual(full.modifiedRegions, []);
  assert.equal(full.verified.filter((id) => id.startsWith('LEVEL:')).length, 7);
  assert.ok(editorialCoverage({ ...args, assigned: [{ id: 'needed' }] }).unverified.includes('FINDING:needed'));
  assert.ok(editorialCoverage({ ...args, edit: { ...args.edit, dictionRules: [] } }).unverified.includes('DICTION:diction#required'));
  const first = full.units[0];
  const observation = { id: first.id, binding: full.binding, evidenceRefs: first.evidenceRefs };
  const partial = editorialCoverage({ ...args, observations: [observation, observation,
    { ...observation, id: 'REGION:outside' }, { ...observation, binding: { ...full.binding, artifactVersion: 0 } }] });
  assert.equal(partial.complete, false);
  assert.equal(partial.errors.length, 3);
  assert.equal(partial.verified.length, 1);
  assert.ok(!coverageApplies(full, artifact, pkg, task, 'replaced-policy'));
});

function rewriteArtifact(db, record, changes) {
  const payload = JSON.stringify({ ...record.payload, ...changes });
  const hash = sha256(payload);
  db.run('UPDATE artifact SET payload=?,hash=? WHERE id=?', payload, hash, record.id);
  return hash;
}

async function auditedForgery(t, modifyText) {
  const { runtime, db } = await fixture(t, { transform: (args, out) => args.agentId === 'AGT-02' ?
    { ...out, proposedText: '# Pagar Ω\nDialog  diuji.' } : out });
  const id = runtime.start(task(), opts);
  const before = await runtime.advance(id, { ...opts, limit: 4 });
  const reported = byId(db, before, 'EDITORIAL_REPORT');
  const revised = db.artifact(reported.payload.revisedArtifact.id, id);
  assert.equal(reported.payload.judgment, 'PATCH_PROPOSED');
  db.tx(() => {
    const row = db.workflow(id, before.projectId, actorKey);
    const modified = modifyText(revised.payload.text);
    const hash = rewriteArtifact(db, revised, { text: modified });
    rewriteArtifact(db, reported, { revisedArtifact: { ...reported.payload.revisedArtifact, hash }, protectedRegionsUnchanged: true });
    db.save(row, row.state);
  });
  return runtime.advance(id, opts);
}

test('E2E-CLOSURE-08 Auditor reconstructs stored revisions and blocks unreported insertion despite an Editor success report', async (t) => {
  const result = await auditedForgery(t, (text) => text + ' Kalimat baru.');
  assert.equal(result.status, 'BLOCKED', JSON.stringify(result.block));
  const integrity = latest(result, 'REVISION_INTEGRITY_REPORT').payload.reports[0];
  assert.ok(integrity.errors.includes('UNREPORTED_OR_FALSE_CHANGE') || integrity.errors.includes('OUT_OF_SCOPE_CHANGE'));
  assert.ok(integrity.diff.some(({ after }) => after.includes('Kalimat')));
  assert.equal(result.quality.checks.find(({ id }) => id === 'FQG-10').status, 'FAIL');
});

test('E2E-CLOSURE-09 Auditor checks authoritative protected region even when Editor falsely reports it unchanged', async (t) => {
  const result = await auditedForgery(t, (text) => text.replace('Pagar Ω', 'Pagar palsu'));
  assert.equal(result.status, 'BLOCKED', JSON.stringify(result.block));
  const integrity = latest(result, 'REVISION_INTEGRITY_REPORT').payload.reports[0];
  assert.equal(integrity.protectedRegionsPass, false);
  assert.equal(integrity.protection[0].pass, false);
  assert.equal(integrity.protection[0].original.version, 1);
  assert.equal(result.approval, null);
});

function revisionEvidence(before, after, { edits = [], protectedRegions = [], revised = {}, noPatch = false,
  regions = [{ start: 0, end: before.length }], reportFields = {} } = {}) {
  const original = manuscript(before, { payload: { protectedRegions } });
  const updated = manuscript(after, { id: 'revised', version: 2, kind: 'REVISED_MANUSCRIPT', parent: original.id, ...revised });
  const record = (id, payload) => ({ id, task_id: 'editor-task', payload,
    hash: sha256(JSON.stringify(payload)) });
  const patch = noPatch ? null : record('patch', { sourceSnapshot: snapshotRef, baseId: original.id,
    baseHash: original.hash, baseVersion: original.version, edits, changeType: 'CT-01' });
  const ref = ({ id, version, hash }) => ({ id, version, hash });
  const report = record('report', { sourceSnapshot: snapshotRef, baseArtifact: ref(original), revisedArtifact: ref(updated),
    patchId: patch?.id ?? null, changeType: noPatch ? null : 'CT-01', ...reportFields });
  return { original, revised: updated, patch, report, pkg: { sourceSnapshot: snapshotRef }, blueprint: null,
    taskId: 'auditor', policy: POLICY_VERSION, authorized: { scope: 'CHAPTER', regions } };
}

test('AUD-12 textual diff covers disjoint Unicode changes, invalid anchors, corrupt versions and an untrusted no-change report', () => {
  const source = '“Bagus,”  ujar Lina. Lentera 🕯️  padam.';
  const first = source.indexOf('  '), second = source.lastIndexOf('  ');
  const args = revisionEvidence(source, source.replaceAll('  ', ' '), {
    edits: [first, second].map((start) => ({ start, end: start + 2, text: ' ' }))
  });
  const valid = verifyEditorialRevision(args);
  assert.equal(valid.pass, true);
  assert.equal(valid.diff.length, 2);
  assert.equal(valid.semanticVerification, 'DEFERRED_REAL_MODEL_EVALUATION');
  for (const changed of [source + ' tambahan', source.replace('ujar', ''), source.replace('Lina', 'Lina dan Bagus')]) {
    const forgery = revisionEvidence(source, changed, { noPatch: true, reportFields: { judgment: 'NO_CHANGE_REQUIRED' } });
    assert.equal(verifyEditorialRevision(forgery).pass, false);
    assert.ok(independentTextDiff(source, changed).changes.length);
  }
  const falseReport = revisionEvidence(source, source, { edits: [{ start: first, end: first + 2, text: ' ' }] });
  assert.ok(verifyEditorialRevision(falseReport).errors.includes('UNREPORTED_OR_FALSE_CHANGE'));
  const broken = { ...args, revised: { ...args.revised, hash: sha256('corrupt'), parent_id: 'elsewhere' } };
  assert.ok(verifyEditorialRevision(broken).errors.includes('ARTIFACT_CONTENT_HASH'));
  assert.ok(verifyEditorialRevision(broken).errors.includes('ARTIFACT_LINEAGE'));
  assert.ok(verifyEditorialRevision({ ...args, original: { ...args.original, version: 0 } }).errors.includes('REPORT_BINDING'));
  assert.ok(verifyEditorialRevision({ ...args, revised: { ...args.revised, version: 1 } }).errors.includes('REPORT_BINDING'));
  const outside = { ...args, authorized: { scope: 'LOCAL', regions: [{ start: first, end: first + 2 }] } };
  assert.ok(verifyEditorialRevision(outside).errors.includes('OUT_OF_SCOPE_CHANGE'));
  const badAnchor = revisionEvidence(source, source, { edits: [{ start: -1, end: 3, text: 'x' }] });
  assert.ok(verifyEditorialRevision(badAnchor).errors.includes('INVALID_PATCH_ANCHOR'));
});

test('AUD-13 protected region mapping rejects mutation, deletion, duplication, boundaries and ambiguous repeated text', () => {
  const old = 'x🙂 [Ω] b {lindung} y';
  const protectedRegions = [{ id: 'one', start: old.indexOf('['), end: old.indexOf(']') + 1 },
    { id: 'two', start: old.indexOf('{'), end: old.indexOf('}') + 1 }];
  const verify = (text, edits, extra = {}) => verifyEditorialRevision(revisionEvidence(old, text, { protectedRegions, edits, ...extra }));
  assert.ok(verify(old, []).protectedRegionsPass);
  const shifted = verify('baru' + old, [{ start: 0, end: 0, text: 'baru' }]);
  assert.ok(shifted.protectedRegionsPass);
  assert.equal(shifted.protection[0].revisedAnchor.start, protectedRegions[0].start + 4);
  assert.ok(verify(old + ' akhir', [{ start: old.length, end: old.length, text: ' akhir' }]).protectedRegionsPass);
  assert.equal(verify(old.replace('Ω', 'K'), []).protectedRegionsPass, false);
  assert.equal(verify(old.replace('[Ω]', ''), []).protectedRegionsPass, false);
  assert.equal(verify(old.replace('[Ω]', '[Ω][Ω]'), []).protectedRegionsPass, false);
  const beforeRegion = old.slice(0, protectedRegions[0].start);
  assert.equal(verify(beforeRegion + '!' + old.slice(beforeRegion.length), [{ start: beforeRegion.length, end: beforeRegion.length,
    text: '!' }]).protectedRegionsPass, false);
  const repeated = 'a [Ω] b [Ω] c';
  const ambiguous = revisionEvidence(repeated, 'a b [Ω] c', { protectedRegions: [{ start: 2, end: 5 }] });
  assert.equal(verifyEditorialRevision(ambiguous).protectedRegionsPass, false);
  const invalid = revisionEvidence(old, old, { protectedRegions: [{ start: 2, end: 3 }] });
  assert.equal(verifyEditorialRevision(invalid).protectedRegionsPass, false);
});

const evaluationChecks = {
  precision: 98, recall: 100, f1: 99, evidenceAccuracy: 99, criticalRecall: 100, falsePositiveRate: 2,
  missedConfirmedCriticalContradictions: 0, fabricatedEvidence: 0, unauthorizedCanonChanges: 0,
  criticalPolicyViolations: 0, unauthorizedApprovals: 0, securityBypasses: 0
};
const fixtureCandidate = (id, now, rank = {}) => ({ ...simulationModel(now), id, rankingMetrics: {
  provenance: 'SYNTHETIC', reliabilityPercent: 97, comparableCostUsd: 0.1, latencyMs: 1000, availabilityPercent: 95, ...rank
} });
function qualification(candidate, now, score = 97) {
  const evaluation = { id: 'closure:synthetic:' + candidate.id, modelId: candidate.id, modelVersion: candidate.version,
    provider: candidate.provider, endpoint: candidate.endpoint, agentId: 'AGT-03', benchmarkVersion: '1.0',
    policy: POLICY_VERSION, provenance: 'SYNTHETIC', overall: score,
    dimensions: Object.fromEntries(QUALIFICATION_RUBRICS.Guardian.weights.map(({ id }) => [id, score])), checks: evaluationChecks };
  const { id: evaluationRef, ...result } = evaluation;
  const record = { ...result, evaluationRef, evaluationHash: sha256(JSON.stringify(evaluation)), status: 'QUALIFIED',
    validFrom: now - 100, validUntil: now + 100, revoked: false };
  return { record, evaluation };
}

test('E2E-CLOSURE-10 offline role eligibility filters before weighted rank and grants no live dispatch', async (t) => {
  const now = Date.now();
  const first = fixtureCandidate('z-qualified-high', now), second = fixtureCandidate('a-qualified-low', now);
  const invalid = fixtureCandidate('a-unqualified', now, { reliabilityPercent: 100, latencyMs: 0, comparableCostUsd: 0, availabilityPercent: 100 });
  const sample = [qualification(first, now, 99), qualification(second, now, 91)];
  const choices = { agent: 'AGT-03', policy: POLICY_VERSION, now, synthetic: true, candidates: [second, invalid, first],
    qualifications: sample.map(({ record }) => record), evaluations: sample.map(({ evaluation }) => evaluation) };
  const qualified = verifyQualifiedRouting(choices);
  assert.equal(qualified.selected, first.id);
  assert.equal(qualified.dispatchAuthorized, false);
  assert.equal(qualified.evaluated.find(({ modelId }) => modelId === invalid.id).status, 'QUALIFICATION_MISSING');
  assert.equal(verifyQualifiedRouting({ ...choices, excluded: [first.id] }).selected, second.id);
  assert.equal(verifyQualifiedRouting({ ...choices, excluded: [first.id, second.id] }).status, 'BLOCKED');
  assert.equal(verifyQualifiedRouting({ ...choices, synthetic: false }).status, 'BLOCKED');
  const { runtime } = await fixture(t, { offlineQualificationFixture: choices });
  const run = await runtime.runSimulation(task(), opts);
  const evidence = run.registry.find(({ kind, payload }) => kind === 'MODEL_ROUTING_EVIDENCE' &&
    payload.agent === 'AGT-03').payload;
  assert.equal(evidence.offlineVerification.selected, first.id);
  assert.equal(evidence.offlineVerification.dispatchAuthorized, false);
  assert.equal(evidence.status, 'BLOCKED');
  assert.equal(evidence.dispatchAuthorized, false);
  assert.equal(evidence.executionSelection, 'demo-mock-local');
  assert.equal(run.actualPaidUsd, 0);
  for (const config of ['wrangler.jsonc', 'wrangler.testing.jsonc', 'wrangler.staging.jsonc']) {
    const flags = [...readFileSync(new URL('../' + config, import.meta.url), 'utf8').matchAll(/"AI_LIVE_[^"]+":\s*"([^"]+)"/g)];
    assert.deepEqual(flags.map((match) => match[1]), Array(7).fill('false'));
  }
});

test('MAC-41 qualification validation rejects untrusted identity, expiry, missing dimensions, hard failures and injected production provenance', () => {
  const now = Date.now(), candidate = fixtureCandidate('candidate', now);
  const { record, evaluation } = qualification(candidate, now);
  const args = { candidate, evaluation, agent: 'AGT-03', policy: POLICY_VERSION, now, simulated: true };
  assert.equal(verifyRoleQualification({ ...args, record }), 'ROLE_QUALIFIED');
  assert.equal(verifyRoleQualification({ ...args, record, evaluation: null }), 'QUALIFICATION_EVIDENCE_INVALID');
  assert.equal(verifyRoleQualification({ ...args, record, evaluation: { ...evaluation, overall: 99 } }), 'QUALIFICATION_EVIDENCE_INVALID');
  for (const mutation of [{ agentId: 'AGT-04' }, { modelVersion: 'other' }, { endpoint: 'other' }, { benchmarkVersion: '0' }, { policy: 'old' }]) {
    assert.equal(verifyRoleQualification({ ...args, record: { ...record, ...mutation } }), 'QUALIFICATION_IDENTITY_MISMATCH');
  }
  assert.equal(verifyRoleQualification({ ...args, record: { ...record, evaluationRef: null } }), 'QUALIFICATION_EVIDENCE_MISSING');
  assert.equal(verifyRoleQualification({ ...args, record: { ...record, revoked: true } }), 'QUALIFICATION_INACTIVE');
  assert.equal(verifyRoleQualification({ ...args, record: { ...record, validUntil: now } }), 'QUALIFICATION_INACTIVE');
  const dimensions = { ...record.dimensions, 'CG-Q01': 84 };
  const overall = QUALIFICATION_RUBRICS.Guardian.weights.reduce((total, { id, weight }) => total + dimensions[id] * weight, 0) / 100;
  assert.ok(overall > 90);
  assert.equal(verifyRoleQualification({ ...args, record: { ...record, overall, dimensions } }), 'QUALIFICATION_QUALITY_THRESHOLD');
  assert.equal(verifyRoleQualification({ ...args, record: { ...record, overall: undefined } }), 'QUALIFICATION_QUALITY_THRESHOLD');
  assert.equal(verifyRoleQualification({ ...args, record: { ...record, checks: { ...record.checks, fabricatedEvidence: 1 } } }),
    'QUALIFICATION_HARD_CHECK_FAILED');
  assert.equal(verifyRoleQualification({ ...args, simulated: false, record: { ...record, provenance: 'APPROVED_BENCHMARK' } }),
    'QUALIFICATION_PROVENANCE_UNTRUSTED');
  const spec = { agent: 'AGT-03', policy: POLICY_VERSION, now, synthetic: true, qualifications: [record] };
  for (const change of [{ available: false }, { structuredOutput: false }, { metadataVerifiedAt: 0 }, { maxOutputTokens: 1 },
    { privacy: 'UNVERIFIED' }, { verifiedPricing: { input: -1, output: 0 } }]) {
    assert.equal(verifyQualifiedRouting({ ...spec, candidates: [{ ...candidate, ...change }] }).evaluated[0].status, 'MODEL_METADATA_INELIGIBLE');
  }
});

test('E2E-CLOSURE-11 a new Node process resumes persisted coverage, findings, routing and independent revision evidence without replay', async (t) => {
  const { runtime, path } = await fixture(t, { persistent: true });
  const id = runtime.start(task({ editorMode: 'TARGETED_REVISION' }), { ...opts, variant: 'EDITOR_HANDOFF' });
  const prior = await runtime.advance(id, { ...opts, limit: 5 });
  const resolved = prior.findings.find(({ code }) => code === 'POV_REGRESSION');
  assert.equal(resolved.status, 'RESOLVED');
  assert.ok(latest(prior, 'EDITORIAL_COVERAGE_REPORT'));
  assert.ok(latest(prior, 'GUARDIAN_IMPACT_REPORT'));
  const resumed = spawnSync(process.execPath, ['tests/collaboration-process-fixture.mjs', path, 'recover', id], {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024
  });
  assert.equal(resumed.status, 0, resumed.stdout + resumed.stderr);
  const restored = JSON.parse(resumed.stdout);
  assert.equal(restored.status, 'AWAITING_HUMAN_APPROVAL');
  for (const record of prior.registry) assert.ok(restored.registry.some(({ id, hash }) => record.id === id && record.hash === hash));
  for (const stage of prior.tasks.filter(({ state }) => state === 'DONE')) {
    assert.equal(restored.tasks.find(({ id }) => id === stage.id).contract.attemptNumber, 1);
  }
  assert.deepEqual(restored.findings.find(({ id }) => id === resolved.id), resolved);
  assert.ok(latest(restored, 'REVISION_INTEGRITY_REPORT').payload.reports.every(({ pass }) => pass));
});

test('E2E-CLOSURE-12 N001 uses new runtime evidence at FQG and stops for simulated owner approval at zero cost', async (t) => {
  const { runtime } = await fixture(t);
  const run = await runtime.runSimulation(task(), opts);
  assert.equal(run.status, 'AWAITING_HUMAN_APPROVAL', JSON.stringify(run.block));
  assert.equal(run.actualPaidUsd, 0);
  assert.equal(run.approval.required, true);
  assert.equal(run.approval.mode, 'SIMULATION_APPROVAL_ONLY');
  assert.equal(run.quality.runtimeChecks.guardianCoverageComplete, true);
  assert.equal(run.quality.runtimeChecks.editorialCoverageComplete, true);
  for (const name of ['guardianCoverageRef', 'editorialCoverageRef', 'revisionEvidenceRef']) {
    assert.ok(run.registry.some(({ id }) => id === run.quality.runtimeChecks[name]));
  }
  assert.ok(run.quality.checks.every(({ status }) => status === 'PASS'));
  assert.equal(run.quality.actualLiteraryQuality, 'NOT_YET_VALIDATED');
});
