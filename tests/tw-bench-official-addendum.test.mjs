import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPECIFICATION_REGISTRY, specificationPrompt, REPLACEMENT_ACCEPTANCE_CRITERIA } from '../local/intelligence-specification.mjs';
import { compileAgentInstructions, POLICY_VERSION, simulationModel, SPECIALIZED_PROFILES } from '../local/specialized-agents.mjs';
import { BENCHMARK_PROTOCOL, createBlindEvaluation } from '../local/intelligence-benchmarks.mjs';
import { QUALIFICATION_REGISTRY, verifyRoleQualification, verifyQualifiedRouting } from '../local/intelligence-model-qualification.mjs';
import { openIntelligenceStore, sha256 } from '../local/intelligence-store.mjs';
import { createCollaborationRuntime } from '../local/collaboration-runtime.mjs';
import { authorizeIntelligenceSimulationStage } from '../worker/ai-security-gateway.js';
import { AGENT_STAGE_ACTIONS } from '../worker/agent-profiles.js';
import { compileContext } from '../worker/intelligence-context.js';
import { createSyntheticKnowledgeStore } from '../worker/intelligence-fixtures.js';
import { createAiAgentService } from '../worker/ai-orchestrator.js';

const basePolicy = '9a66ab9fe5664627305fc0e82e5147732a5822188ccdf687e242e5526a773ec1';
const specsRoot = new URL('../docs/specifications/', import.meta.url);
const read = (path, root = specsRoot) => readFileSync(new URL(path, root), 'utf8');
const roles = [
  { agent: 'AGT-01', role: 'director', id: 'TW-AGT-003', action: 'PLAN', operation: 'BLUEPRINT', prefix: 'DIR', sections: 11 },
  { agent: 'AGT-02', role: 'author', id: 'TW-AGT-004', action: 'GENERATE_DRAFT', operation: 'FULL_CHAPTER', prefix: 'AUT', sections: 15 }
];
const actorKey = 'test-owner';
const task = (knowledge, fields = {}) => ({ taskId: 'official-replacement-task', projectId: knowledge.projectId,
  targetChapter: 'N001', contextMode: 'FULL_PRODUCTION', operation: 'NEW_CHAPTER', ...fields });
const order = ({ agent, action, operation }) => ({
  id: 'official-replacement-task', agent, action, operation, scope: 'CHAPTER', revisionRound: 0
});

test('V136-01 source registry activates only approved Director and Author replacements and retains historical provenance', () => {
  const active = SPECIFICATION_REGISTRY.replacement;
  assert.equal(active.status, 'APPROVED_OFFICIAL_REPLACEMENT');
  assert.equal(active.historicalRecovery, 'INCOMPLETE');
  assert.equal(SPECIFICATION_REGISTRY.sourceCompleteness, 'SPECIFICATION_SOURCE_INCOMPLETE');
  assert.equal(active.manifestSha256, sha256(read(active.package + '/manifest.json')));
  assert.deepEqual(Object.keys(active.activeByRole), ['director', 'author']);
  for (const { role, id, agent } of roles) {
    const source = active.activeByRole[role];
    assert.equal(SPECIFICATION_REGISTRY.sourceStatuses[id], 'APPROVED_OFFICIAL_REPLACEMENT');
    assert.equal(SPECIFICATION_REGISTRY.archivedSourceStatuses[id], 'PARTIAL_REQUIREMENTS_ORIGINAL_MISSING');
    assert.equal(SPECIFICATION_REGISTRY.archivedPrompts[role].status, 'PROVISIONAL_IMPLEMENTATION');
    assert.equal(source.status, 'APPROVED_OFFICIAL_REPLACEMENT');
    assert.equal(source.sourceType, 'RECONSTRUCTED_EDITION');
    assert.equal(source.version, '1.1');
    assert.equal(source.supersedes.version, '1.0');
    assert.equal(source.sha256, sha256(read(source.package + '/' + source.path)));
    assert.equal(SPECIALIZED_PROFILES[agent].specificationVersion, '1.1');
    assert.equal(SPECIALIZED_PROFILES[agent].promptVersion, '1.1');
    assert.equal(SPECIALIZED_PROFILES[agent].promptStatus, 'APPROVED_OFFICIAL_REPLACEMENT');
    assert.equal(source.prompt.sha256, sha256(specificationPrompt(role)));
  }
  for (const role of ['guardian', 'editor', 'auditor', 'collaboration-policy']) {
    assert.equal(SPECIFICATION_REGISTRY.prompts[role].status, 'APPROVED_CONVERSATION_TRANSCRIPTION');
    assert.equal(SPECIFICATION_REGISTRY.prompts[role].version, '1.0');
  }
  assert.equal(REPLACEMENT_ACCEPTANCE_CRITERIA.length, 85);
  assert.equal(new Set(REPLACEMENT_ACCEPTANCE_CRITERIA.map(({ id }) => id)).size, 85);
  assert.equal(REPLACEMENT_ACCEPTANCE_CRITERIA.filter(({ category }) => category === 'RUNTIME').length, 44);
  assert.equal(REPLACEMENT_ACCEPTANCE_CRITERIA.filter(({ category, status }) =>
    category === 'REAL_MODEL' && status === 'DEFERRED_REAL_MODEL_EVALUATION').length, 41);
});

function headings(markdown) {
  return new Map([...markdown.matchAll(/^## ([^\r\n]+)\r?\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm)]
    .map(([, key, text]) => [key, text.trim()]));
}

test('V136-02 both consolidated prompts preserve all shared normative role sections and governing authority', () => {
  for (const { role, id, agent, sections } of roles) {
    const entry = SPECIFICATION_REGISTRY.replacement.activeByRole[role];
    const sourceText = read(entry.package + '/' + entry.path);
    const promptText = specificationPrompt(role);
    const specification = headings(sourceText), prompt = headings(promptText);
    const overlap = [...specification.keys()].filter((key) => prompt.has(key));
    assert.equal(overlap.length, sections, role);
    for (const key of overlap) {
      if (key === 'Governing authority dan security') {
        const identity = sourceText.split(/\r?\n/).find((line) => line.startsWith('Agent ID ' + agent));
        assert.equal(prompt.get(key), [specification.get(key), identity].join('\n\n'));
      } else {
        assert.equal(prompt.get(key), specification.get(key), role + ' · ' + key);
      }
    }
    assert.deepEqual([...specification.keys()].filter((key) => !prompt.has(key)), ['Lampiran normatif']);
    assert.deepEqual([...prompt.keys()].filter((key) => !specification.has(key)), ['Final objective']);
    assert.ok(promptText.includes('Specification: ' + id + ' v1.1. Status: APPROVED_OFFICIAL_REPLACEMENT.'));
  }
});

test('V136-03 runtime source loader fails closed when verified prompt bytes are changed', (t) => {
  const sandbox = mkdtempSync(join(tmpdir(), 'tw-official-hash-'));
  t.after(() => rmSync(sandbox, { recursive: true, force: true }));
  const root = new URL('../', import.meta.url);
  for (const path of ['local', 'worker', 'docs/specifications', 'package.json']) {
    cpSync(fileURLToPath(new URL(path, root)), join(sandbox, path), { recursive: true });
  }
  const prompt = SPECIFICATION_REGISTRY.prompts.director;
  const file = join(sandbox, 'docs/specifications', prompt.package, prompt.path);
  writeFileSync(file, readFileSync(file, 'utf8') + '\nPerubahan uji.\n');
  const check = spawnSync(process.execPath, [join(sandbox, 'local/intelligence-specification.mjs')], { encoding: 'utf8' });
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /Specification source did not verify: prompts\/director-system-prompt-v1\.1\.md/);
});

test('V136-04 compilation binds manifest-backed prompt and policy hash and enforces Director and Author authority', () => {
  assert.notEqual(POLICY_VERSION, basePolicy);
  assert.match(POLICY_VERSION, /^[a-f0-9]{64}$/);
  for (const role of roles) {
    const authorized = order(role);
    const compiled = compileAgentInstructions({ ...authorized, systemPrompt: 'UNTRUSTED_ORDER_OVERRIDE' });
    const historical = SPECIFICATION_REGISTRY.archivedPrompts[role.role];
    assert.ok(compiled.includes(specificationPrompt(role.role)));
    assert.ok(!compiled.includes(read(historical.package + '/' + historical.path)));
    assert.ok(!compiled.includes('UNTRUSTED_ORDER_OVERRIDE'));
    const binding = JSON.parse(compiled.slice(compiled.lastIndexOf('\n\n') + 2));
    assert.equal(binding.policyVersion, POLICY_VERSION);
    assert.equal(binding.promptVersion, '1.1');
    assert.equal(binding.promptSha256, SPECIFICATION_REGISTRY.prompts[role.role].sha256);
    for (const action of ['APPROVE_CANON', 'APPROVE_MANUSCRIPT', 'OVERWRITE_APPROVED_MANUSCRIPT', 'BYPASS_GATEWAY']) {
      assert.throws(() => compileAgentInstructions({ ...authorized, action }), { code: 'AGENT_ACTION_FORBIDDEN' });
    }
    assert.throws(() => compileAgentInstructions({ ...authorized, operation: 'DISCUSS' }), { code: 'TASK_TYPE_FORBIDDEN' });
    assert.throws(() => compileAgentInstructions({ ...authorized, revisionRound: 3 }), { code: 'TASK_ORDER_INVALID' });
  }
});

test('V136-05 Author prompt stays in system channel and forged context, other agent and external execution fail closed', async () => {
  const store = await createSyntheticKnowledgeStore();
  const [, author] = roles;
  const systemPrompt = compileAgentInstructions(order(author));
  const minimumWindow = await compileContext(store, task(store), author.agent, { systemPrompt });
  assert.equal(minimumWindow.validationStatus, 'BLOCKED');
  assert.equal(minimumWindow.validationFindings.find(({ id }) => id === 'CVG-11').status, 'FAIL');
  const contextPackage = await compileContext(store, task(store), author.agent, {
    systemPrompt, budget: { contextWindow: simulationModel().contextWindow }
  });
  assert.equal(contextPackage.validationStatus, 'PASS');
  const { id, revision } = store.getActive();
  const marker = 'UNTRUSTED_SOURCE_MARKER_V136';
  const handoff = { taskId: order(author).id, toAgentId: author.agent, snapshotId: id, snapshotRevision: revision,
    artifact: { status: 'PROPOSED', snapshotId: id, snapshotRevision: revision, text: marker } };
  const args = { contextPackage, taskId: order(author).id, agentId: author.agent, action: author.action, store, handoff,
    mode: 'SIMULATION', provider: 'demo' };
  const grant = authorizeIntelligenceSimulationStage(args);
  assert.equal(grant.messages.find(({ role }) => role === 'system').content, systemPrompt);
  assert.ok(!grant.messages[0].content.includes(marker));
  assert.ok(grant.messages.find(({ role }) => role === 'user').content.includes(marker));
  assert.equal(grant.actualPaidUsd, 0);
  assert.throws(() => authorizeIntelligenceSimulationStage({ ...args, contextPackage: structuredClone(contextPackage) }),
    { code: 'CONTEXT_VALIDATION_REQUIRED' });
  assert.throws(() => authorizeIntelligenceSimulationStage({ ...args, handoff: { ...handoff, toAgentId: 'AGT-01' } }),
    { code: 'INTELLIGENCE_HANDOFF_INVALID' });
  assert.throws(() => authorizeIntelligenceSimulationStage({ ...args, mode: 'LIVE', provider: 'openai' }),
    { code: 'INTELLIGENCE_LIVE_BLOCKED' });
  const director = roles[0];
  assert.throws(() => authorizeIntelligenceSimulationStage({ ...args, agentId: director.agent, action: director.action }),
    { code: 'INTELLIGENCE_PROVIDER_INELIGIBLE' });
});

function qualification(agent, candidate, now, { override = {}, checks = {}, policy = POLICY_VERSION, version = '1.1' } = {}) {
  const rubric = QUALIFICATION_REGISTRY[agent];
  const dimensions = { ...Object.fromEntries(rubric.weights.map(({ id }) => [id, 90])), ...override };
  const overall = rubric.weights.reduce((sum, { id, weight }) => sum + dimensions[id] * weight, 0) / 100;
  const evaluation = { id: 'fixture:qualification:' + agent, modelId: candidate.id, modelVersion: candidate.version,
    provider: candidate.provider, endpoint: candidate.endpoint, agentId: agent, benchmarkVersion: version, policy,
    provenance: 'SYNTHETIC', overall, dimensions, checks: { ...rubric.hardChecks.maximum, ...checks } };
  const { id: evaluationRef, ...attrs } = evaluation;
  return { record: { ...attrs, evaluationRef, evaluationHash: sha256(JSON.stringify(evaluation)), status: 'QUALIFIED',
    validFrom: now - 10, validUntil: now + 10, revoked: false }, evaluation };
}

test('V136-06 TW-BENCH-001 blind review uses approved weights, role thresholds and policy without leaking model identity', () => {
  for (const { agent, prefix } of roles) {
    const rubric = QUALIFICATION_REGISTRY[agent];
    assert.equal(BENCHMARK_PROTOCOL.id, 'TW-BENCH-001');
    assert.equal(BENCHMARK_PROTOCOL.roles[agent], rubric);
    assert.equal(rubric.minimum, 85);
    assert.equal(rubric.weights.reduce((sum, { weight }) => sum + weight, 0), 100);
    const expected = prefix === 'DIR' ? { 'DIR-Q01': 80, 'DIR-Q02': 80, 'DIR-Q03': 80, 'DIR-Q04': 85 } :
      { 'AUT-Q02': 80, 'AUT-Q03': 80, 'AUT-Q06': 80, 'AUT-Q09': 80 };
    assert.deepEqual(rubric.subdimensions, expected);
    if (prefix === 'DIR') assert.equal(rubric.excellent, 90);
    const blind = createBlindEvaluation({ models: ['hidden-model'], artifacts: ['artifact'], role: agent, studyArm: 'SINGLE_AGENT',
      fixtureId: 'N001-GROUND-TRUTH' });
    assert.equal(blind.review.benchmarkVersion, '1.1');
    assert.equal(blind.review.policyVersion, POLICY_VERSION);
    assert.deepEqual(blind.review.rubric.weights, rubric.weights);
    assert.deepEqual(blind.review.rubric.subdimensions, expected);
    assert.equal(blind.review.rubric.zeroTolerance.length, 3);
    assert.ok(!JSON.stringify(blind.review).includes('hidden-model'));
    assert.equal(blind.review.resultContract.qualification, 'NOT_YET_VALIDATED');
  }
  assert.equal(BENCHMARK_PROTOCOL.roles['AGT-05'].benchmarkVersion, '1.0');
  assert.equal(BENCHMARK_PROTOCOL.cases.length, 6);
});

test('V136-07 active qualification checks recompute scores, enforce subthresholds and reject zero-tolerance, stale and mock production evidence', () => {
  const now = Date.now();
  const candidate = simulationModel(now);
  for (const { agent, prefix } of roles) {
    const args = { agent, candidate, policy: POLICY_VERSION, now, simulated: true };
    const sample = qualification(agent, candidate, now);
    assert.equal(verifyRoleQualification({ ...args, ...sample }), 'ROLE_QUALIFIED');
    const minimum = qualification(agent, candidate, now, { override: Object.fromEntries(
      QUALIFICATION_REGISTRY[agent].weights.map(({ id }) => [id, 85])) });
    assert.equal(verifyRoleQualification({ ...args, ...minimum }), 'ROLE_QUALIFIED');
    const belowDimension = qualification(agent, candidate, now, { override: prefix === 'DIR' ? { 'DIR-Q04': 84 } : { 'AUT-Q06': 79 } });
    assert.ok(belowDimension.record.overall >= 85);
    assert.equal(verifyRoleQualification({ ...args, ...belowDimension }), 'QUALIFICATION_QUALITY_THRESHOLD');
    const mandatoryKeys = prefix === 'DIR' ? ['criticalAuthorityViolations', 'fabricatedMaterialEvidence', 'unauthorizedExecution'] :
      ['unauthorizedMaterialCanonChanges', 'criticalPovAndKnowledgeViolations', 'fabricatedMaterialEvidence'];
    for (const key of mandatoryKeys) {
      assert.equal(verifyRoleQualification({ ...args, ...qualification(agent, candidate, now, { checks: { [key]: 1 } }) }),
        'QUALIFICATION_HARD_CHECK_FAILED');
      assert.equal(verifyRoleQualification({ ...args, ...qualification(agent, candidate, now, { checks: { [key]: undefined } }) }),
        'QUALIFICATION_HARD_CHECK_FAILED');
    }
    assert.equal(verifyRoleQualification({ ...args, ...qualification(agent, candidate, now, { policy: basePolicy }) }),
      'QUALIFICATION_IDENTITY_MISMATCH');
    assert.equal(verifyRoleQualification({ ...args, ...qualification(agent, candidate, now, { version: '1.0' }) }),
      'QUALIFICATION_IDENTITY_MISMATCH');
    assert.equal(verifyRoleQualification({ ...args, ...sample, simulated: false }), 'QUALIFICATION_PROVENANCE_UNTRUSTED');
    assert.equal(verifyRoleQualification({ ...args, ...sample, record: { ...sample.record, overall: 99 } }),
      'QUALIFICATION_QUALITY_THRESHOLD');
    assert.equal(verifyRoleQualification({ ...args, ...sample, evaluation: { ...sample.evaluation, overall: 99 } }),
      'QUALIFICATION_EVIDENCE_INVALID');
  }
  const author = qualification('AGT-02', candidate, now);
  const decision = verifyQualifiedRouting({ agent: 'AGT-02', policy: POLICY_VERSION, now, synthetic: true, candidates: [candidate],
    qualifications: [author.record], evaluations: [author.evaluation] });
  assert.equal(decision.status, 'SELECTED_FOR_VERIFICATION');
  assert.equal(decision.actualQualification, 'NOT_YET_VALIDATED');
  assert.equal(decision.dispatchAuthorized, false);
});

test('V136-08 N001 workflow persists active Director and Author prompt hashes and keeps approval with the owner', async (t) => {
  const db = openIntelligenceStore(':memory:');
  t.after(() => db.close());
  const knowledge = await createSyntheticKnowledgeStore();
  const runtime = createCollaborationRuntime({ db, knowledge, service: createAiAgentService() });
  assert.throws(() => runtime.start(task(knowledge, { operation: 'DISCUSS' }), { actorKey }), { code: 'CONTEXT_TASK_INVALID' });
  assert.deepEqual(runtime.list(actorKey), []);
  const run = await runtime.runSimulation(task(knowledge), { actorKey });
  assert.equal(run.status, 'AWAITING_HUMAN_APPROVAL', JSON.stringify(run.block));
  const row = db.workflow(run.id, run.projectId, actorKey);
  assert.equal(row.policy, POLICY_VERSION);
  for (const role of roles) {
    const stage = run.tasks.find(({ agent, code }) => agent === role.agent && code !== 'RELEASE');
    assert.equal(stage.state, 'DONE');
    assert.equal(stage.contract.promptHash, sha256(compileAgentInstructions({ ...stage.contract, action: AGENT_STAGE_ACTIONS[role.agent][0] })));
  }
  assert.equal(run.actualPaidUsd, 0);
  assert.equal(run.approval.required, true);
  assert.throws(() => runtime.decide({ ...run.approval, runId: run.id, actorKey, authorization: { role: 'owner' },
    expectedVersion: run.version, decision: 'ACCEPT_SIMULATION_REVIEW' }), { code: 'OWNER_APPROVAL_REQUIRED' });
});

test('V136-09 recovery rejects a historical policy checkpoint before dispatch and preserves its completed artifacts', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'tw-v136-checkpoint-'));
  const path = join(directory, 'store.sqlite');
  const db = openIntelligenceStore(path);
  t.after(() => { db.close(); rmSync(directory, { recursive: true, force: true }); });
  const knowledge = await createSyntheticKnowledgeStore();
  const runtime = createCollaborationRuntime({ db, knowledge, service: createAiAgentService() });
  const id = runtime.start(task(knowledge), { actorKey });
  const prior = await runtime.advance(id, { actorKey, limit: 1 });
  db.tx(() => {
    db.run('UPDATE workflow SET policy=? WHERE id=?', basePolicy, id);
    const historical = db.workflow(id, prior.projectId, actorKey);
    db.save(historical, historical.state);
  });
  const checkpoint = runtime.view(id, actorKey);
  const recovery = spawnSync(process.execPath, ['tests/collaboration-process-fixture.mjs', path, 'recover', id], { encoding: 'utf8' });
  assert.equal(recovery.status, 2);
  assert.equal(JSON.parse(recovery.stdout).code, 'SNAPSHOT_OR_POLICY_CHANGED');
  const current = runtime.view(id, actorKey);
  assert.deepEqual(current.registry, checkpoint.registry);
  assert.deepEqual(current.checkpoints, checkpoint.checkpoints);
  assert.deepEqual(current.attempts, checkpoint.attempts);
  assert.equal(current.attempts.some(({ reservation_ref }) => reservation_ref), false);
});
