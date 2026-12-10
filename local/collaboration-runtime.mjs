import { randomUUID } from 'node:crypto';
import { AGENT_STAGE_ACTIONS, assertAgentPermission, IntelligenceError } from '../worker/agent-profiles.js';
import { compileContext, normalizeContextTask } from '../worker/intelligence-context.js';
import { planWorkflow, REVISION_LIMIT } from '../worker/intelligence-workflow.js';
import { SYNTHETIC_PROJECT } from '../worker/intelligence-fixtures.js';
import { sha256 } from './intelligence-store.mjs';
import {
  SPECIALIZED_PROFILES, POLICY_VERSION, compileAgentInstructions, makeBlueprint, composeDraft, assessClaims,
  editorialReview, finalQualityGate, routeModel, simulationModel
} from './specialized-agents.mjs';

import { dependencyEvidence, guardianDependencies } from './intelligence-dependencies.mjs';
import { bindDeterministicFindings, findingsForRegistry, guardianFindingBinding, manuscriptAnchor, validateGuardianFinding } from './intelligence-guardian.mjs';
import { coverageApplies, guardianAuditCoverage } from './intelligence-audit-coverage.mjs';
import { bindDraftCompleteness, EDITOR_MODES, editorialCoverage, editorialFindingHandoff, enforceEditorialMode, prepareEditorialInput } from './intelligence-editor-contract.mjs';
import { verifyEditorialRevision } from './intelligence-revision-audit.mjs';
import { verifyQualifiedRouting } from './intelligence-model-qualification.mjs';
import { authorContinuation, authorizeAuthorRegion, reviewCreativeAdditions, validateAuthorWordRange, validateCreativeReview, validateContinuationInput, verifyAuthorRevision } from './intelligence-author-contract.mjs';
import { estimateTokens } from '../worker/canon-knowledge-engine.js';
import { assertIntentDispatch, directorEscalation, directorIntentPlan } from './intelligence-planning-contract.mjs';
import { createNarrativeCoverage, validateNarrativeCoverage } from './intelligence-narrative-coverage.mjs';
import { CHAPTER_MODELS, CHAPTER_TRIAL } from './chapter-model-config.mjs';
import { makeContexts, runChapterTrial } from './chapter-live-trial.mjs';
import { simulateChapterResponse } from './chapter-trial-simulation.mjs';

export const RELEASE = 'v1.36-benchmark-ready';
const ACTIVE = new Set(['RECEIVED', 'PLANNING', 'CONTEXT_VALIDATION', 'READY', 'EXECUTING', 'REVIEWING', 'REVISING', 'QUALITY_GATE']);
const VARIANTS = new Set(['NORMAL', 'CONTRADICTION', 'EDITOR_REGRESSION', 'REVISION_LIMIT', 'TRUNCATED', 'EDITOR_HANDOFF', 'NARRATIVE_OMISSION', 'NARRATIVE_PARTIAL']);
const ASSESSMENTS = new Set(['AUDIT_BLIND', 'AUDIT_VERIFY']);
const MANUSCRIPTS = new Set(['MANUSCRIPT_DRAFT', 'REVISED_MANUSCRIPT', 'APPROVED_MANUSCRIPT']);

export const MESSAGE_TYPES = Object.freeze([
  'TASK_ASSIGNMENT', 'TASK_ACKNOWLEDGEMENT', 'CONTEXT_REQUEST', 'CONTEXT_RESPONSE', 'ARTIFACT_HANDOFF',
  'FINDING_REPORT', 'REVISION_REQUEST', 'REVISION_RESPONSE', 'VERIFICATION_RESULT', 'CONFLICT_REPORT',
  'CLARIFICATION_REQUEST', 'ESCALATION_REQUEST', 'STATUS_UPDATE', 'CHECKPOINT_EVENT', 'CANCELLATION_REQUEST', 'OWNER_DECISION'
]);
export const COMPARTMENTS = Object.freeze(['SHARED_PROJECT', 'ROLE_RESTRICTED', 'POV_RESTRICTED', 'PLANNING_ONLY', 'AUDIT_ONLY', 'OWNER_ONLY']);

const TEMPLATES = {
  PLAN: ['AGT-01', 'BLUEPRINT', 'CHAPTER_BLUEPRINT'],
  AUTHOR: ['AGT-02', 'FULL_CHAPTER', 'MANUSCRIPT_DRAFT'],
  GUARDIAN: ['AGT-03', 'CHAPTER_VALIDATION', 'CANON_FINDINGS_REPORT'],
  EDITOR: ['AGT-04', 'FULL_EDITORIAL_PASS', 'EDITORIAL_REPORT'],
  REVALIDATE: ['AGT-03', 'CHAPTER_VALIDATION', 'CANON_FINDINGS_REPORT'],
  AUDIT_BLIND: ['AGT-05', 'CHAPTER_AUDIT', 'INDEPENDENT_ASSESSMENT'],
  AUDIT_VERIFY: ['AGT-05', 'REVISION_VERIFICATION', 'AUDIT_REPORT'],
  QUALITY: ['RUNTIME', 'FINAL_QUALITY_GATE', 'QUALITY_GATE_REPORT'],
  RELEASE: ['AGT-01', 'RELEASE_RECOMMENDATION', 'EXECUTION_PLAN']
};
const rowData = (row, key = 'payload') => ({ ...row, [key]: JSON.parse(row[key]) });
const ref = ({ id, version, hash }) => ({ id, version, hash });
const fail = (code, reason, status = 409) => { throw new IntelligenceError(code, reason, status); };

export function validateTaskDependencies(tasks) {
  const ancestors = new Map(tasks.map(({ id, dependencies }) => [id, dependencies]));
  if (ancestors.size !== tasks.length) fail('TASK_DEPENDENCY_INVALID', 'Identitas tugas ganda.');
  const seen = new Set();
  const stack = new Set();
  function visit(id) {
    if (seen.has(id)) return;
    if (!ancestors.has(id) || stack.has(id)) fail('TASK_DEPENDENCY_INVALID', 'Dependency siklik atau tidak ditemukan.');
    stack.add(id);
    for (const dependency of ancestors.get(id)) visit(dependency);
    stack.delete(id);
    seen.add(id);
  }
  for (const id of ancestors.keys()) visit(id);
}

function taskSequence(task, plan, revision = false) {
  const materialStages = plan.stages.map((id) => ({ 'AGT-01': 'PLAN', 'AGT-02': 'AUTHOR',
    'AGT-03': 'GUARDIAN', 'AGT-04': 'EDITOR', 'AGT-05': 'AUDIT_BLIND' }[id]));
  if (task.contextMode === 'QUICK_ASSIST' && task.material) materialStages.unshift('PLAN');
  if (materialStages.includes('AUDIT_BLIND')) materialStages.splice(materialStages.indexOf('AUDIT_BLIND'), 0, 'REVALIDATE');
  if (materialStages.includes('AUDIT_BLIND')) materialStages.push('AUDIT_VERIFY');
  if (revision) materialStages.splice(0, materialStages.indexOf('AUTHOR') >= 0 ? materialStages.indexOf('AUTHOR') : 0);
  materialStages.push('QUALITY');
  if (task.contextMode === 'FULL_PRODUCTION') materialStages.push('RELEASE');
  return materialStages.map((code) => {
    const [agent, defaultMode, output] = TEMPLATES[code];
    const operation = code === 'AUTHOR' ? revision ? 'TARGETED_REVISION' : task.sceneAnchor ? 'SCENE_BASED' :
      task.contextMode === 'QUICK_ASSIST' ? 'TARGETED_REVISION' : task.generationMode ?? defaultMode :
      code === 'EDITOR' ? task.editorMode ?? (task.contextMode === 'QUICK_ASSIST' ? 'LINE_EDIT' :
        task.generationMode === 'SCENE_BASED' ? 'SCENE_REFINEMENT' : defaultMode) : defaultMode;
    const scope = !task.material ? 'LOCAL' : code === 'EDITOR' &&
      (task.generationMode === 'SCENE_BASED' || operation === 'SCENE_REFINEMENT') ? 'SCENE' : 'CHAPTER';
    return { code, agent, operation, scope, expectedOutputTypes: [output],
      acceptanceCriteria: SPECIALIZED_PROFILES[agent]?.acceptanceCriteria ?? ['Validate all required quality gates'] };
  });
}

export function createCollaborationRuntime({ db, knowledge, service, env = {}, authorizeOwner = () => null, offlineQualificationFixture = null,
  benchmarkStudy = false, fullChapterFixtures = {} } = {}) {
  const project = knowledge.projectId;
  const send = (row, type, data = {}) => {
    if (!MESSAGE_TYPES.includes(type) || !COMPARTMENTS.includes(data.sensitivity ?? 'OWNER_ONLY')) {
      fail('MESSAGE_CONTRACT_INVALID', 'Jenis atau klasifikasi pesan tidak sah.');
    }
    if (type === 'OWNER_DECISION' && data.sender !== 'AUTHENTICATED_OWNER' && data.sender !== 'SIMULATED_OWNER') {
      fail('OWNER_APPROVAL_REQUIRED', 'Identitas pemilik diperlukan.', 403);
    }
    db.event(row, type, data);
  };
  const get = (id, actor) => db.workflow(id, project, actor);
  const stages = (id) => db.all('SELECT * FROM task WHERE workflow_id=? ORDER BY ordinal', id).map((row) => rowData(row, 'contract'));
  const findings = (id) => db.all('SELECT data FROM finding WHERE workflow_id=? ORDER BY rowid', id).map((row) => JSON.parse(row.data));
  const artifacts = (id) => db.all('SELECT id FROM artifact WHERE workflow_id=? ORDER BY rowid', id).map((row) => db.artifact(row.id, id));
  const refs = (id, kind) => db.one('SELECT id FROM artifact WHERE workflow_id=? AND kind=? ORDER BY version DESC LIMIT 1', id, kind)?.id ?? null;
  const currentDraft = (row) => db.artifact(row.data.currentDraft, row.id);
  const approvals = (id) => db.one('SELECT data FROM owner_decision WHERE workflow_id=?', id);
  const contextFor = (task) => db.artifact(task.contract.contextPackageRef, task.workflow_id)?.payload.context ?? null;

  function assertSnapshot(row) {
    const snapshot = knowledge.getActive();
    if (!snapshot || snapshot.kind !== 'SYNTHETIC' || row.project !== SYNTHETIC_PROJECT ||
      snapshot.sources.some((source) => source.sensitivity !== 'SYNTHETIC') ||
      snapshot.id !== row.snapshot_id || snapshot.revision !== row.snapshot_revision || row.policy !== POLICY_VERSION) {
      fail('SNAPSHOT_OR_POLICY_CHANGED', 'Snapshot atau kebijakan berubah. Workflow memerlukan eskalasi.');
    }
    db.registerSnapshot(snapshot);
    return snapshot;
  }

  function view(id, actor) {
    return db.tx(() => {
      const row = get(id, actor);
      const records = artifacts(id);
      const tasks = stages(id);
      const results = tasks.filter(({ agent, contract, state }) => agent !== 'RUNTIME' &&
        contract.code !== 'RELEASE' && !['SKIPPED', 'PENDING'].includes(state));
      const summaries = [...new Map(results.map((task) => [task.agent, task])).values()].map((task) => ({
        id: task.id, agentId: task.agent, status: task.state === 'DONE' ? 'COMPLETED' : task.state,
        executionMode: task.agent === 'AGT-01' && !row.data.rawTask.chapterConfiguration ? 'DETERMINISTIC' : 'SIMULATION',
        artifactVersion: task.contract.artifactVersion ?? null, context: contextFor(task)
      }));
      const owner = approvals(id);
      const gate = db.artifact(row.data.gate, id);
      const manuscript = currentDraft(row);
      return { id, projectId: project, task: row.data.task, status: row.state, version: row.version,
        revision: row.revision, snapshotId: row.snapshot_id, snapshotRevision: row.snapshot_revision,
        executionMode: 'SIMULATION', actualPaidUsd: 0, estimatedPaidUsd: 0, stages: summaries,
        tasks, findings: findings(id), artifacts: records.filter((record) => MANUSCRIPTS.has(record.kind))
          .map((record) => ({ ...record.payload, id: record.id, version: record.version, contentHash: record.hash,
            parentId: record.parent_id, status: record.lifecycle })),
        registry: records.map(({ id: ref, payload, ...meta }) => ({ ...meta, id: ref,
          payload: meta.kind === 'CONTEXT_PACKAGE' || meta.kind === 'EVIDENCE_PACKAGE' ? undefined : payload })),
        quality: gate?.payload ?? null, block: row.data.block ?? null,
        approval: owner ? JSON.parse(owner.data) : row.state === 'AWAITING_HUMAN_APPROVAL' ? {
          required: true, mode: row.data.rawTask.chapterConfiguration ? 'SIMULATION_PROPOSAL_REVIEW' : 'SIMULATION_APPROVAL_ONLY',
          artifactId: manuscript.id,
          artifactVersion: manuscript.version, artifactHash: manuscript.hash,
          gateId: gate.id, snapshotId: row.snapshot_id
        } : null,
        verifications: db.all('SELECT v.* FROM finding_verification v JOIN task t ON t.id=v.task_id WHERE t.workflow_id=? ORDER BY v.rowid', id),
        approvedNarrativeState: loadApprovedState(row),
        checkpoints: db.all('SELECT version,hash,payload FROM checkpoint WHERE workflow_id=? ORDER BY version', id)
          .map(({ version, hash, payload }) => ({ version, hash, state: JSON.parse(payload).state })),
        attempts: db.all('SELECT a.* FROM attempt a JOIN task t ON t.id=a.task_id WHERE t.workflow_id=? ORDER BY t.ordinal,a.number', id),
        messages: db.all('SELECT type,payload FROM event WHERE workflow_id=? ORDER BY sequence', id)
          .map(({ type, payload }) => ({ type, ...JSON.parse(payload) })) };
    });
  }

  function list(actor) {
    return db.all('SELECT id,state,version,revision,data FROM workflow WHERE project=? AND actor=? ORDER BY rowid DESC LIMIT 50', project, actor)
      .map(({ data, ...row }) => {
        const { task, rawTask } = JSON.parse(data);
        return { ...row, chapter: task.targetChapter, chapterCommand: rawTask.chapterCommand === true };
      });
  }

  function chapterProgress(id, actor) {
    return db.tx(() => {
      const row = get(id, actor);
      if (row.data.rawTask.chapterCommand !== true) fail('CHAPTER_WORKFLOW_NOT_FOUND', 'Alur perintah bab tidak ditemukan.', 404);
      const manuscript = row.state === 'AWAITING_HUMAN_APPROVAL' ? currentDraft(row) : null;
      const guardian = row.data.rawTask.chapterConfiguration && db.artifact(refs(id, 'CANON_FINDINGS_REPORT'), id);
      return { id, chapter: row.data.task.targetChapter, status: row.state, active: ACTIVE.has(row.state), executionMode: 'SIMULATION', actualPaidUsd: 0,
        tasks: stages(id).map(({ agent, state, contract }) => ({ agent, state, code: contract.code,
          ...(contract.configuredRoute ? { model: contract.configuredRoute.model, endpoint: contract.configuredRoute.tag } : {}) })),
        block: row.data.block ?? null, canonChecks: guardian?.payload.checks ?? [],
        proposal: manuscript ? { id: manuscript.id, words: manuscript.payload.text.trim().split(/\s+/u).length } : null };
    });
  }

  function failChapterCommand(id, actor, error) {
    db.tx(() => {
      const row = get(id, actor);
      if (row.data.rawTask.chapterCommand !== true || !ACTIVE.has(row.state)) return;
      const hasRunningTask = stages(id).some(({ state }) => state === 'RUNNING');
      const block = { code: error instanceof IntelligenceError ? error.code : 'CHAPTER_JOB_INTERRUPTED',
        reason: error instanceof IntelligenceError ? error.message : 'Proses penulisan terhenti. Checkpoint terakhir tetap tersimpan.' };
      db.save(row, hasRunningTask ? 'RECOVERY_REQUIRED' : 'FAILED', { ...row.data, block });
    });
  }

  function loadApprovedState(row) {
    return (row.data.approvedNarrativeRefs ?? []).map(({ workflowId, deltaId, hash, chapter, version }) => {
      const delta = db.artifact(deltaId, workflowId);
      if (delta.hash !== hash || delta.payload.projectId !== row.project ||
        delta.payload.sourceSnapshot.id !== row.snapshot_id || delta.payload.sourceSnapshot.revision !== row.snapshot_revision ||
        delta.payload.delta?.chapter !== chapter || delta.payload.delta?.field !== 'fixtureSceneCompleted') {
        fail('NARRATIVE_STATE_INTEGRITY_FAILED', 'Memori naratif yang dipin tidak konsisten.');
      }
      return { chapter, version, delta: delta.payload.delta, sourceRef: { workflowId, artifactId: deltaId, hash },
        authorityStatus: 'APPROVED_NARRATIVE', scope: 'SYNTHETIC_ONLY' };
    });
  }

  function start(rawTask, { actorKey, requestKey = rawTask.taskId, variant = 'NORMAL' }) {
    const snapshot = knowledge.getActive();
    if ((rawTask.generationMode === 'SCENE_BASED' || rawTask.editorMode === 'SCENE_REFINEMENT') && !rawTask.sceneAnchor) {
      const sceneAnchor = snapshot?.units.find((unit) => unit.knowledge_type === 'SCENE_PLAN' &&
        unit.chapter === rawTask.targetChapter)?.source_anchor;
      rawTask = { ...rawTask, sceneAnchor };
    }
    if (rawTask.editorMode !== undefined && !Object.hasOwn(EDITOR_MODES, rawTask.editorMode)) {
      fail('EDITOR_MODE_INVALID', 'Mode Editor tidak tersedia.', 400);
    }
    const task = { ...normalizeContextTask(rawTask), editorMode: rawTask.editorMode, generationMode: rawTask.generationMode };
    const plan = planWorkflow(rawTask);
    if (rawTask.chapterCommand === true && !Object.hasOwn(fullChapterFixtures, task.targetChapter)) {
      fail('SYNTHETIC_CHAPTER_UNAVAILABLE', 'Uji bab utuh memerlukan kartu, sambungan, dan draf simulasi untuk bab rekaan yang terdaftar.', 422);
    }
    if (rawTask.requestedIntents !== undefined) {
      if (task.contextMode === 'QUICK_ASSIST') fail('INTENT_GRAPH_SCOPE', 'Rencana multi-intent memerlukan Director.', 422);
      task.requestedIntents = directorIntentPlan({ ...task, requestedIntents: rawTask.requestedIntents }, plan.stages);
    }
    if (!actorKey || task.projectId !== project || task.projectId !== SYNTHETIC_PROJECT || snapshot?.kind !== 'SYNTHETIC' ||
        snapshot.sources.some((source) => source.sensitivity !== 'SYNTHETIC')) {
      fail('PROJECT_SCOPE_MISMATCH', 'Workflow hanya menerima snapshot fixture proyek lokal.', 403);
    }
    if (!VARIANTS.has(variant)) fail('FIXTURE_VARIANT_INVALID', 'Varian fixture tidak terdaftar.', 400);
    const inputHash = sha256(JSON.stringify({ task: { ...task, taskId: null }, generationMode: rawTask.generationMode,
      ...(rawTask.chapterCommand ? { chapterCommand: true, chapterConfiguration: rawTask.chapterConfiguration } : {}),
      sourceWorkflowId: rawTask.sourceWorkflowId, editorAnchor: rawTask.editorAnchor,
      authorAnchor: rawTask.authorAnchor, revisionBase: rawTask.revisionBase, variant }));
    return db.tx(() => {
      const existing = db.one('SELECT id,data FROM workflow WHERE project=? AND actor=? AND request_key=?', project, actorKey, requestKey);
      if (existing) {
        if (JSON.parse(existing.data).inputHash !== inputHash) fail('IDEMPOTENCY_CONFLICT', 'Idempotency key berasal dari permintaan berbeda.');
        return existing.id;
      }
      db.registerSnapshot(snapshot);
      const id = randomUUID();
      const approvedNarrativeRefs = db.all(`SELECT n.workflow_id AS workflowId,n.delta_id AS deltaId,n.chapter,n.version,a.hash
        FROM narrative_state n JOIN workflow w ON w.id=n.workflow_id JOIN artifact a ON a.id=n.delta_id
        WHERE n.project=? AND n.chapter<? AND w.snapshot_id=? AND w.snapshot_revision=?
        AND n.version=(SELECT max(prior.version) FROM narrative_state prior WHERE prior.project=n.project AND prior.chapter=n.chapter)
        ORDER BY n.chapter DESC LIMIT 20`, project, task.targetChapter, snapshot.id, snapshot.revision);
      const data = { task, rawTask, plan, variant, inputHash, currentDraft: null, gate: null, materialPatch: false, approvedNarrativeRefs };
      db.run('INSERT INTO workflow VALUES (?,?,?,?,?,?,?,?,?,?,?)', id, project, actorKey, requestKey,
        'RECEIVED', 1, 0, snapshot.id, snapshot.revision, POLICY_VERSION, JSON.stringify(data));
      const row = get(id, actorKey);
      if (rawTask.sourceWorkflowId) {
        const sourceWorkflow = get(rawTask.sourceWorkflowId, actorKey);
        const draft = currentDraft(sourceWorkflow);
        if (!draft || sourceWorkflow.data.task.targetChapter !== task.targetChapter ||
          sourceWorkflow.snapshot_id !== snapshot.id || sourceWorkflow.snapshot_revision !== snapshot.revision) {
          fail('DRAFT_SCOPE_MISMATCH', 'Draf awal harus berasal dari bab dan snapshot yang sama.');
        }
        const revisionBase = rawTask.revisionBase;
        if (rawTask.authorAnchor !== undefined && (rawTask.generationMode !== 'TARGETED_REVISION' || !revisionBase)) {
          fail('AUTHOR_REVISION_SCOPE', 'Revisi terarah membutuhkan referensi base untuk anchor Author.', 422);
        }
        if ((rawTask.generationMode === 'TARGETED_REVISION' || revisionBase !== undefined) &&
            (revisionBase?.id !== draft.id || revisionBase.version !== draft.version || revisionBase.hash !== draft.hash)) {
          fail('AUTHOR_REVISION_BASE_STALE', 'Artifact sumber telah berubah atau base revisi tidak lengkap.');
        }
        if (rawTask.generationMode === 'CONTINUATION') {
          const predecessor = draft.payload.continuation?.predecessor;
          const parent = db.artifact(draft.parent_id, sourceWorkflow.id);
          if (!!predecessor !== !!parent || parent &&
              (predecessor.id !== parent.id || predecessor.version !== parent.version || predecessor.hash !== parent.hash)) {
            fail('AUTHOR_CONTINUATION_UNVERIFIED', 'Predecessor tidak cocok dengan lineage draf.');
          }
        }
        const seed = db.addArtifact(row, null, { kind: 'MANUSCRIPT_DRAFT', value: { ...draft.payload,
          origin: { workflowId: sourceWorkflow.id, artifactId: draft.id, contentHash: draft.hash, artifactVersion: draft.version } } });
        row.data.currentDraft = seed.id;
        db.run('UPDATE workflow SET data=? WHERE id=?', JSON.stringify(row.data), id);
      } else if (!task.material && task.targetChapter === 'N001') {
        const seeded = db.addArtifact(row, null, { kind: 'MANUSCRIPT_DRAFT', value: bindDraftCompleteness({
          text: 'Di ruang lentera,  Bagus menunggu angin mereda.', claims: [], pov: null, status: 'PROPOSED',
          draftStatus: 'FIXTURE_COMPLETE', protectedRegions: [],
          delta: { field: 'fixtureSceneCompleted', value: true, scope: 'PROPOSED_NARRATIVE', chapter: task.targetChapter }
        }, { chapter: task.targetChapter, snapshot, extent: 'LOCAL', sceneAnchor: null }) });
        row.data.currentDraft = seeded.id;
        db.run('UPDATE workflow SET data=? WHERE id=?', JSON.stringify(row.data), id);
      }
      const contracts = rawTask.chapterConfiguration === CHAPTER_TRIAL ? CHAPTER_MODELS.map(stage => ({
        code: stage.code, agent: stage.id, operation: TEMPLATES[stage.code][1], scope: 'CHAPTER',
        expectedOutputTypes: [stage.kind], configuredRoute: { model: stage.model, revision: stage.revision, tag: stage.tag }
      })) : taskSequence({ ...task, generationMode: rawTask.generationMode }, plan);
      db.addTasks(row, contracts);
      send(row, 'STATUS_UPDATE', { code: 'RECEIVED' });
      db.checkpoint(row);
      return id;
    });
  }

  function checkDependencies(row, task) {
    const allTasks = stages(row.id);
    validateTaskDependencies(allTasks.map(({ id, contract }) => ({ id, dependencies: contract.dependencies })));
    if (task.contract.dependencies.some((ref) => !allTasks.some(({ id, state }) => id === ref && ['DONE', 'SKIPPED'].includes(state)))) {
      fail('TASK_DEPENDENCY_PENDING', 'Dependency tugas belum selesai.');
    }
  }

  const stateFor = (task) => task.code === 'PLAN' ? 'PLANNING' : task.code === 'AUTHOR' ? 'CONTEXT_VALIDATION' :
    ['QUALITY', 'RELEASE'].includes(task.code) ? 'QUALITY_GATE' : 'REVIEWING';

  function claim(id, actor) {
    return db.tx(() => {
      const row = get(id, actor);
      if (!ACTIVE.has(row.state)) return null;
      db.verifyCheckpoint(row);
      try {
        assertSnapshot(row);
      } catch (error) {
        if (error.code !== 'SNAPSHOT_OR_POLICY_CHANGED') throw error;
        send(row, 'CONFLICT_REPORT', { code: error.code });
        db.save(row, 'BLOCKED', { ...row.data, block: { code: error.code, reason: error.message } });
        return null;
      }
      if (db.one("SELECT id FROM task WHERE workflow_id=? AND state='RUNNING'", row.id)) return null;
      const pending = db.one("SELECT * FROM task WHERE workflow_id=? AND state='PENDING' ORDER BY ordinal LIMIT 1", row.id);
      if (!pending) return null;
      const task = rowData(pending, 'contract');
      checkDependencies(row, task);
      if (task.code === 'REVALIDATE' && !row.data.materialPatch) {
        db.run("UPDATE task SET state='SKIPPED' WHERE id=?", task.id);
        db.save(row, row.state);
        return { skipped: true };
      }
      const number = (db.one('SELECT max(number) AS n FROM attempt WHERE task_id=?', task.id).n ?? 0) + 1;
      const attemptId = randomUUID();
      db.run('INSERT INTO attempt VALUES (?,?,?,?,?,?,?,?,?)', task.id, number, 'CLAIMED', attemptId, null,
        process.pid, Date.now(), null, 0);
      db.run("UPDATE task SET state='RUNNING' WHERE id=?", task.id);
      send(row, 'TASK_ASSIGNMENT', { taskId: task.id, recipient: task.agent, sensitivity: 'ROLE_RESTRICTED', code: task.code });
      send(row, 'TASK_ACKNOWLEDGEMENT', { taskId: task.id, sender: task.agent, recipient: 'RUNTIME', sensitivity: 'ROLE_RESTRICTED' });
      const current = db.save(row, stateFor(task));
      return { row: current, task, number, attemptId };
    });
  }

  function preDispatch(claimed) {
    const { row, task, number } = claimed;
    return db.tx(() => {
      const current = get(row.id, row.actor);
      assertSnapshot(current);
      if (!ACTIVE.has(current.state)) fail('DISPATCH_INTERRUPTED', 'Workflow dijeda atau dibatalkan sebelum dispatch.');
      const changed = db.run("UPDATE attempt SET state='DISPATCHED',reservation_ref=? WHERE task_id=? AND number=? AND state='CLAIMED'",
        'synthetic-zero:' + claimed.attemptId, task.id, number);
      if (changed.changes !== 1) fail('DISPATCH_STATE_INVALID', 'Dispatch sudah dimulai.');
      send(current, 'STATUS_UPDATE', { taskId: task.id, code: 'DISPATCHED' });
      db.save(current, task.code === 'AUTHOR' ? 'EXECUTING' : current.state);
      db.fault('BEFORE_DISPATCH_COMMIT');
    });
  }

  function handoff(pkg, input, messages, blind, blueprint = null, editorial = null) {
    const allowed = new Set(pkg.retrievedSources.filter(({ scope }) => scope !== 'AUDIT_ONLY').map(({ knowledgeId }) => knowledgeId));
    const proposed = input ? { id: input.id, text: input.payload.text, pov: input.payload.pov,
      version: input.version, hash: input.hash, status: 'PROPOSED', claims: input.payload.claims.filter((claim) => allowed.has(claim.evidenceId)),
      snapshotId: pkg.sourceSnapshot.id, snapshotRevision: pkg.sourceSnapshot.revision } : null;
    return { schemaVersion: '1.0', taskId: pkg.taskId, toAgentId: pkg.agentId, snapshotId: pkg.sourceSnapshot.id,
      snapshotRevision: pkg.sourceSnapshot.revision, artifact: proposed,
      ...(blueprint ? { blueprint: { id: blueprint.id, objective: pkg.instructionLayers?.task?.focus,
        wordRange: blueprint.payload.wordRange,
        scene: { anchor: pkg.sceneAnchor, pov: pkg.scenePOV, storyTime: pkg.storyTime },
        constraintRefs: blueprint.payload.contextRefs.filter((id) => allowed.has(id)) } } : {}),
      ...(editorial ? { editorial } : {}),
      findingReferences: blind ? [] : messages.map(({ id, evidence, domain }) => ({
        id, domain, evidenceIds: evidence.filter((item) => allowed.has(item.knowledgeId)).map((item) => item.knowledgeId)
      })).filter(({ evidenceIds }) => evidenceIds.length) };
  }

  async function evaluate(claimed, config) {
    const { row, task } = claimed;
    const input = currentDraft(row);
    const readFullHistory = task.code === 'AUDIT_VERIFY' || ['GUARDIAN', 'REVALIDATE'].includes(task.code);
    const blueprint = ['AUTHOR', 'GUARDIAN', 'EDITOR', 'REVALIDATE', 'AUDIT_VERIFY'].includes(task.code)
      ? db.artifact(refs(row.id, 'CHAPTER_BLUEPRINT'), row.id) : null;
    const authorBlueprint = task.code === 'AUTHOR' ? blueprint : null;
    const guardianReview = task.code === 'EDITOR' && row.data.rawTask.chapterCommand
      ? db.artifact(refs(row.id, 'CANON_FINDINGS_REPORT'), row.id) : null;
    if (task.code === 'EDITOR' && row.data.rawTask.chapterCommand && guardianReview?.payload.reviewedArtifact !== input?.id) {
      return { input, blocked: 'EDITOR_REQUIRES_GUARDIAN_REVIEW', reason: 'Guardian harus meninjau versi draf yang akan disunting.' };
    }
    const past = readFullHistory ? findings(row.id) : task.code === 'AUTHOR' && row.revision ?
      findings(row.id).filter((item) => item.status === 'REVISION_REQUESTED') : [];
    const prior = task.code === 'AUDIT_VERIFY' ? db.artifact(refs(row.id, 'INDEPENDENT_ASSESSMENT'), row.id) : null;
    if (task.code === 'QUALITY') return { input };
    if (task.code === 'RELEASE') {
      assertAgentPermission(task.agent, 'MANAGE_WORKFLOW');
      return { input };
    }
    const action = row.revision > 0 && task.code === 'AUTHOR' ? 'REVISE_OWN_DRAFT' : AGENT_STAGE_ACTIONS[task.agent][0];
    const order = { ...task.contract, action };
    const systemPrompt = compileAgentInstructions(order);
    const model = routeModel(task.agent, [simulationModel()]);
    const assignedIds = task.code === 'EDITOR' ? row.data.editorAssignments ?? [] : [];
    const buildHandoff = (context) => {
      const editorial = task.code === 'EDITOR' && context.validationStatus !== 'BLOCKED' && input ?
        prepareEditorialInput(input, context, task, blueprint, row.data.rawTask.editorAnchor) : null;
      const assigned = editorial ? findings(row.id).filter(({ id }) => assignedIds.includes(id)) : [];
      if (editorial?.scope === 'SCENE' && !knowledge.getActive().units.some((unit) => unit.knowledge_type === 'SCENE_PLAN' &&
          unit.chapter === context.targetChapter && unit.source_anchor === context.sceneAnchor)) {
        fail('EDITOR_SCENE_ASSIGNMENT_REQUIRED', 'Mode scene membutuhkan anchor scene yang disetujui.');
      }
      if (editorial && assigned.length !== assignedIds.length) fail('EDITOR_FINDING_BINDING_INVALID', 'Penugasan temuan tidak ditemukan.');
      const scoped = editorial ? editorialFindingHandoff(editorial, input, assigned, context) : [];
      if (editorial?.config.findingsRequired && scoped.length) {
        editorial.regions = [...new Map(scoped.map(({ targetAnchor }) => [
          targetAnchor.hash + ':' + targetAnchor.start, { id: 'finding-region:' + targetAnchor.start + ':' + targetAnchor.end, ...targetAnchor }
        ])).values()];
      }
      return { editorial, assigned: scoped, envelope: handoff(context, input, past, task.code === 'AUDIT_BLIND', authorBlueprint,
        editorial ? { mode: editorial.mode, levels: editorial.config.levels, regions: editorial.regions,
          output: editorial.config.output, findings: scoped,
          ...(guardianReview ? { guardianReview: ref(guardianReview) } : {}) } : null) };
    };
    let pkg;
    try {
      pkg = await compileContext(knowledge, { ...row.data.rawTask, taskId: task.id }, task.agent, {
      systemPrompt, approvedNarrativeState: loadApprovedState(row), budget: model ? { contextWindow: model.contextWindow } : {},
      handoffForBudget: (context) => {
        try {
          return buildHandoff(context).envelope;
        } catch (error) {
          if (!(error instanceof IntelligenceError) || !error.code.startsWith('EDITOR_')) throw error;
          return handoff(context, input, past, false, authorBlueprint);
        }
      }
      });
    } catch (error) {
      if (error instanceof IntelligenceError && error.code.startsWith('EDITOR_')) return { input, blocked: error.code, reason: error.message };
      throw error;
    }
    if (pkg.validationStatus !== 'PASS') return { input, pkg, blocked: 'CONTEXT_VALIDATION_BLOCKED' };
    if (task.code === 'PLAN') return { pkg, blueprint: makeBlueprint(pkg, row.data.task, row.data.plan) };
    if (task.code === 'AUDIT_VERIFY' && (!prior || prior.payload.inputArtifactId !== input?.id)) {
      fail('BLIND_AUDIT_REQUIRED', 'Pass 1 persisten diperlukan untuk artifact yang sama.');
    }
    if (!input && !row.data.task.material) return { pkg, blocked: 'QUICK_ASSIST_DRAFT_MISSING' };
    if (task.code === 'AUTHOR' && !input && ['CONTINUATION', 'TARGETED_REVISION'].includes(order.operation)) {
      return { pkg, blocked: 'GENERATION_INPUT_REQUIRED' };
    }
    if (task.code === 'AUTHOR' && order.operation === 'SCENE_BASED' &&
        !knowledge.getActive().units.some((unit) => unit.knowledge_type === 'SCENE_PLAN' && unit.source_anchor === pkg.sceneAnchor)) {
      return { pkg, blocked: 'SCENE_ASSIGNMENT_REQUIRED' };
    }
    let authorRegions;
    if (task.code === 'AUTHOR' && input && ['CONTINUATION', 'TARGETED_REVISION'].includes(order.operation)) {
      try {
        if (order.operation === 'CONTINUATION') validateContinuationInput(input, pkg);
        else authorRegions = authorizeAuthorRegion(input, row.data.rawTask.authorAnchor, past);
      } catch (error) {
        if (error instanceof IntelligenceError) return { input, pkg, blocked: error.code, reason: error.message };
        throw error;
      }
    }
    let dispatched;
    try {
      dispatched = buildHandoff(pkg);
    } catch (error) {
      if (error instanceof IntelligenceError && error.code.startsWith('EDITOR_')) return { input, pkg, blocked: error.code, reason: error.message };
      throw error;
    }
    const { envelope, editorial, assigned } = dispatched;
    if (assigned.some(({ route }) => route === 'DIRECTOR_TO_AUTHOR')) {
      return { input, pkg, editorDelegated: assigned, order, blueprint };
    }
    assertIntentDispatch(task.agent, order.operation);
    let output = await service.runIntelligenceSimulationStage({
      agentId: task.agent, action, contextPackage: pkg, store: knowledge, taskId: task.id, handoff: envelope,
      config, env, simulationOperation: order.operation, onBeforeInvoke: () => preDispatch(claimed)
    });
    if (output.executionMode !== 'SIMULATION' || output.actualPaidUsd !== 0 || output.model !== model.id) {
      fail('MODEL_RESULT_INVALID', 'Output di luar model atau biaya yang diizinkan.');
    }
    if (task.code === 'AUTHOR' && row.data.rawTask.chapterCommand && order.operation === 'FULL_CHAPTER') {
      const text = fullChapterFixtures[pkg.targetChapter];
      validateAuthorWordRange(text, 'FULL_CHAPTER', 'PRODUCTION');
      if (estimateTokens(text) > pkg.budget.reservedOutput) fail('OUTPUT_BUDGET_OVERFLOW', 'Draf uji melampaui batas keluaran.');
      output = { ...output, proposedText: text, fullLengthSimulation: true };
    }
    const offlineVerification = offlineQualificationFixture?.agent === task.agent ?
      verifyQualifiedRouting({ ...offlineQualificationFixture, agent: task.agent, policy: row.policy, synthetic: true }) : null;
    const result = { input, pkg, output, order, envelope, prior, model, blueprint, editorial, assigned, guardianReview,
      routing: { ...verifyQualifiedRouting({ agent: task.agent, candidates: [model], policy: row.policy }), offlineVerification } };
    if (task.code === 'AUTHOR') {
      try {
        const stage = row.data.variant === 'TRUNCATED' ? { ...output, finishReason: 'length' } : output;
        result.draft = composeDraft(stage, pkg, order, row.data.variant, input?.payload, blueprint,
          { predecessor: input ? ref(input) : null, authorAnchor: row.data.rawTask.authorAnchor });
        if (input && ['CONTINUATION', 'TARGETED_REVISION'].includes(order.operation)) {
          verifyAuthorRevision(input, result.draft, authorRegions, order.operation);
        }
        if (result.draft.creativeAdditions.some(({ zone }) => zone === 'CF-02') &&
            !stages(row.id).some(({ code, state }) => ['GUARDIAN', 'REVALIDATE'].includes(code) && state === 'PENDING')) {
          return { ...result, blocked: 'AUTHOR_CREATIVE_REVIEW_REQUIRED',
            reason: 'Detail CF-02 membutuhkan penugasan verifikasi Guardian.' };
        }
      } catch (error) {
        if (error instanceof IntelligenceError) return { ...result, blocked: error.code, reason: error.message,
          ownerCreativeDecision: Array.isArray(output.creativeAdditions) &&
            output.creativeAdditions.some((proposal) => proposal?.zone === 'CF-03') };
        throw error;
      }
    }
    if (['GUARDIAN', 'REVALIDATE'].includes(task.code)) {
      try {
        result.guardian = inspectGuardian(row, task, input, pkg, blueprint, output);
      } catch (error) {
        if (error instanceof IntelligenceError && error.code === 'GUARDIAN_FINDING_INVALID') {
          return { ...result, blocked: error.code, reason: error.message };
        }
        throw error;
      }
    }
    return result;
  }

  function inspectGuardian(row, task, input, pkg, blueprint, output = {}, refresh = false) {
    if (!input) fail('MANUSCRIPT_REQUIRED', 'Guardian memerlukan artifact draf.');
    const snapshot = assertSnapshotForRead(row);
    const claims = assessClaims(input.payload, pkg);
    const sourceRefs = new Map(pkg.retrievedSources.map((item) => [item.knowledgeId, item]));
    const references = [...new Set((input.payload.claims ?? []).map(({ evidenceId }) => evidenceId))]
      .map((id) => sourceRefs.get(id)).filter(Boolean);
    const dep = guardianDependencies(snapshot, {
      projectId: row.project, sourceSnapshot: pkg.sourceSnapshot, references, clocks: pkg.clocks,
      artifacts: db.all("SELECT id FROM artifact WHERE workflow_id=? AND kind IN ('CHAPTER_BLUEPRINT','MANUSCRIPT_DRAFT','REVISED_MANUSCRIPT','CANON_FINDINGS_REPORT')", row.id)
        .map(({ id }) => db.artifact(id, row.id)).map((record) => ({
          ...ref(record), kind: record.kind,
          knowledgeIds: [...(record.payload.contextRefs ?? []), ...(record.payload.claims ?? []).map(({ evidenceId }) => evidenceId),
            ...(record.payload.findings ?? []).flatMap(({ evidence = [] }) => evidence.map(({ knowledgeId }) => knowledgeId))]
        }))
    });
    for (const finding of claims) {
      const evidenceIds = new Set(finding.evidence.map(({ knowledgeId }) => knowledgeId));
      const extra = dep.dependencies.entries.filter(({ path }) => evidenceIds.has(path[0].from))
        .map(({ evidence }) => evidence).filter(({ knowledgeId }) => !evidenceIds.has(knowledgeId));
      finding.evidence = [...finding.evidence, ...extra];
      finding.contextEvidenceIds = extra.map(({ knowledgeId }) => knowledgeId);
    }
    if (dep.dependencies.conflicts.length) claims.push({ code: 'DEPENDENCY_SOURCE_CONFLICT', domain: 'canon',
      verdict: 'SOURCE_CONFLICT', severity: 'CRITICAL', evidence: [...new Map(dep.dependencies.conflicts
        .flatMap(({ evidence }) => evidence).map((item) => [item.knowledgeId, item])).values()],
      recommendation: 'Eskalasi konflik sumber tanpa memilih salah satu sumber.' });
    if (dep.dependencies.missing.length || dep.dependencies.limitReached || dep.dependencies.cycles.length) {
      claims.push({ code: 'DEPENDENCY_UNVERIFIED', domain: 'canon', verdict: 'UNVERIFIED', severity: 'MAJOR',
        evidence: [], recommendation: 'Pulihkan bukti dependency yang belum terverifikasi.' });
    }
    const pkgWithProvenance = { ...pkg, retrievedSources: pkg.retrievedSources.map((item) => {
      const unit = snapshot.units.find(({ knowledge_id }) => knowledge_id === item.knowledgeId);
      return unit ? { ...item, ...dependencyEvidence(unit), scope: item.scope } : item;
    }) };
    const binding = guardianFindingBinding(row, task, input, pkgWithProvenance, dep);
    const deterministic = bindDeterministicFindings(claims, binding);
    const submitted = output.guardianFindings;
    let combined = deterministic;
    if (submitted !== undefined) {
      if (!Array.isArray(submitted) || submitted.length > 128) fail('GUARDIAN_FINDING_INVALID', 'Daftar temuan Guardian tidak valid.', 422);
      const seen = new Set(), identities = new Set();
      const received = submitted.map((proposal) => {
        const valid = validateGuardianFinding(proposal, binding);
        const prior = deterministic.find(({ code }) => code === valid.code);
        if (seen.has(valid.code) || identities.has(valid.findingId) || prior &&
          prior.claimStatus !== valid.claimStatus || !prior && !['UNVERIFIED', 'CONTEXT_DEPENDENT'].includes(valid.claimStatus)) {
          fail('GUARDIAN_FINDING_INVALID', 'Temuan tidak cocok dengan verifikasi deterministik atau ID ganda.', 422);
        }
        seen.add(valid.code);
        identities.add(valid.findingId);
        return { ...valid, verificationStatus: prior ? 'VERIFIED_BY_RUNTIME' : 'PENDING_RUNTIME_VERIFICATION' };
      });
      // Adapter output cannot reduce runtime severity, replace evidence or resolve a deterministic finding.
      combined = [...deterministic, ...received.filter(({ code }) => !deterministic.some((item) => item.code === code))];
    }
    const reports = findingsForRegistry(combined, binding);
    const pending = refresh ? [] : findings(row.id).filter(({ status }) => status === 'REVISION_REQUESTED');
    const narrative = blueprint ? createNarrativeCoverage(blueprint, input, { actor: 'AGT-03', taskId: task.id }) : null;
    const coverage = guardianAuditCoverage({ artifact: input, pkg, task, policy: row.policy, blueprint, narrative,
      dependencies: dep, findings: reports, pending, observations: output.guardianObservations });
    return { reports, dependencies: dep, coverage, narrative };
  }

  function assertSnapshotForRead(row) {
    const active = knowledge.getActive();
    if (active?.id !== row.snapshot_id || active.revision !== row.snapshot_revision || active.projectId !== row.project) {
      fail('SNAPSHOT_OR_POLICY_CHANGED', 'Snapshot tidak dapat digunakan untuk audit ini.');
    }
    return active;
  }

  function refreshEditorialDraft(draft, original, patch, pkg, findingIds) {
    const moved = patch.sceneOrder ? [...draft.text.matchAll(/^#{2,6} [^\n]+ \{#([\w.-]+)\}[ \t]*$/gm)] : null;
    const lengthChangeAt = (offset) => patch.edits.filter(({ end }) => end <= offset)
      .reduce((sum, { start, end, text }) => sum + text.length - (end - start), 0);
    const sceneManifest = draft.sceneManifest?.map((scene, index) => ({ ...scene,
      start: moved ? index ? moved[index].index : 0 : scene.start + lengthChangeAt(scene.start),
      end: moved ? moved[index + 1]?.index ?? draft.text.length : scene.end + lengthChangeAt(scene.end) }));
    const continuation = authorContinuation(draft, pkg, null, ref(original));
    return bindDraftCompleteness({ ...draft, sceneManifest, continuation,
      findingReferences: [...new Set([...(original.payload.findingReferences ?? []), ...findingIds])] },
    { chapter: pkg.targetChapter, snapshot: pkg.sourceSnapshot, sceneAnchor: original.payload.completeness.sceneAnchor,
      extent: original.payload.completeness.extent });
  }

  function auditEditorialHistory(row, task, pkg, blueprint) {
    return stages(row.id).filter(({ code, state, contract }) => code === 'EDITOR' && state === 'DONE' && contract.outputArtifactRef)
      .map((stage) => {
        const context = contextFor(stage);
        const report = db.artifact(stage.contract.outputArtifactRef, row.id);
        const original = db.artifact(stage.contract.inputArtifactRefs[0], row.id);
        const revisedId = db.one(`SELECT id FROM artifact WHERE workflow_id=? AND task_id=? AND kind='REVISED_MANUSCRIPT'`, row.id, stage.id)?.id;
        const revised = revisedId ? db.artifact(revisedId, row.id) : original;
        const patchId = db.one("SELECT id FROM artifact WHERE workflow_id=? AND task_id=? AND kind='REVISION_PATCH'", row.id, stage.id)?.id;
        const patch = db.artifact(patchId, row.id);
        const authorized = prepareEditorialInput(original, context, stage, blueprint, row.data.rawTask.editorAnchor);
        if (stage.contract.findingHandoffRef && authorized.config.findingsRequired) {
          const handoff = db.artifact(stage.contract.findingHandoffRef, row.id);
          if (handoff?.kind !== 'EDITOR_FINDING_HANDOFF' || handoff.task_id !== stage.id ||
              handoff.payload.original.id !== original.id || handoff.payload.original.hash !== original.hash ||
              handoff.payload.policy !== row.policy) fail('EDITOR_FINDING_BINDING_INVALID', 'Handoff persisten tidak sah.');
          authorized.regions = handoff.payload.regions;
        }
        return verifyEditorialRevision({ original, revised, patch, report, pkg, blueprint, taskId: task.id, policy: row.policy, authorized });
      });
  }

  function refreshGuardianCoverage(row, task, pkg, input, blueprint, revisions, write) {
    const record = db.artifact(refs(row.id, 'GUARDIAN_COVERAGE_REPORT'), row.id);
    if (!record || record.payload.coverage.binding.artifactId === input.id) return record?.id ?? null;
    const verifiedPatch = revisions.find((item) => item.pass && item.revised.id === input.id &&
      item.original.id === record.payload.coverage.binding.artifactId);
    if (!verifiedPatch || !record.payload.coverage.complete) return null;
    const guardianTask = stages(row.id).find(({ id }) => id === record.task_id);
    const guardianContext = guardianTask && contextFor(guardianTask);
    if (!guardianContext) return null;
    const recheck = { ...task, contract: guardianTask.contract };
    const { coverage, reports } = inspectGuardian(row, recheck, input, guardianContext, blueprint, {}, true);
    if (reports.some(({ severity }) => ['MAJOR', 'CRITICAL'].includes(severity))) coverage.complete = false;
    return write('GUARDIAN_COVERAGE_REPORT', { coverage, recheckedBy: 'RUNTIME_IN_AUDITOR_PASS_2', previousCoverageRef: record.id },
      { scope: 'AUDIT_ONLY', inputs: [record.id, input.id] }).id;
  }

  function currentRuntimeChecks(row, input, finished) {
    const guardian = db.artifact(refs(row.id, 'GUARDIAN_COVERAGE_REPORT'), row.id);
    const editor = db.artifact(refs(row.id, 'EDITORIAL_COVERAGE_REPORT'), row.id);
    const audit = db.artifact(refs(row.id, 'REVISION_INTEGRITY_REPORT'), row.id);
    const requiredGuardian = row.data.task.material || finished.some(({ code }) => ['GUARDIAN', 'REVALIDATE'].includes(code));
    function applies(record, artifact) {
      const stage = record && finished.find(({ id }) => id === record.task_id);
      return !!stage && !!artifact && coverageApplies(record.payload.coverage, artifact, contextFor(stage), stage, row.policy);
    }
    const editorTask = editor && finished.find(({ id }) => id === editor.task_id);
    const editorBase = db.artifact(editorTask?.contract.inputArtifactRefs[0], row.id);
    const editorReport = db.artifact(editorTask?.contract.outputArtifactRef, row.id);
    const editorialCurrent = editorReport?.payload.revisedArtifact.id === input?.id ||
      audit?.payload.reports.some(({ editorialReportId, pass }) => editorialReportId === editorReport?.id && pass);
    return {
      guardianCoverageComplete: !requiredGuardian || applies(guardian, input),
      editorialCoverageComplete: !finished.some(({ code, contract }) => code === 'EDITOR' && contract.outputArtifactRef) ||
        applies(editor, editorBase) && !!editorialCurrent,
      guardianCoverageRef: guardian?.id ?? null, editorialCoverageRef: editor?.id ?? null, revisionEvidenceRef: audit?.id ?? null
    };
  }

  function persistClaims(row, task, draft, reports) {
    assertAgentPermission(task.agent, 'ISSUE_FINDING');
    const actionable = [];
    for (const attrs of reports) {
      const fingerprint = sha256(JSON.stringify([attrs.code, attrs.domain]));
      const known = db.one('SELECT id,status,data FROM finding WHERE workflow_id=? AND fingerprint=?', row.id, fingerprint);
      const severe = ['CRITICAL', 'MAJOR', 'MODERATE'].includes(attrs.severity);
      const neutral = attrs.verdict === 'SUPPORTED' || attrs.verdict === 'CREATIVE_ALLOWED';
      const resolution = known && neutral && JSON.parse(known.data).artifactId !== draft.id &&
        ['REVISION_REQUESTED', 'REVALIDATION', 'OPEN', 'CONFIRMED', 'REOPENED'].includes(known.status);
      const status = severe ? known?.status === 'RESOLVED' ? 'REOPENED' :
        attrs.verdict === 'UNVERIFIED' ? 'EVIDENCE_REQUIRED' : 'CONFIRMED' :
        resolution ? 'RESOLVED' : known?.status ?? (neutral ? 'DISMISSED' : attrs.verdict === 'UNVERIFIED' ? 'EVIDENCE_REQUIRED' : 'OPEN');
      const id = known?.id ?? randomUUID();
      const original = known ? JSON.parse(known.data) : null;
      const record = { ...attrs, message: attrs.recommendation, id, status, findingStatus: status, agentId: task.agent, artifactId: draft.id, artifactHash: draft.hash,
        provenance: [...(original?.provenance ?? []), { taskId: task.id, agentId: task.agent, artifactId: draft.id,
          artifactHash: draft.hash, verdict: attrs.verdict, status }] };
      db.run(`INSERT INTO finding VALUES (?,?,?,?,?) ON CONFLICT(id)
        DO UPDATE SET status=excluded.status,data=excluded.data`, id, row.id, fingerprint, status, JSON.stringify(record));
      db.run('INSERT INTO finding_verification VALUES (?,?,?,?)', id, task.id, draft.id, attrs.verdict);
      send(row, resolution ? 'VERIFICATION_RESULT' : 'FINDING_REPORT', {
        taskId: task.id, sender: task.agent, recipient: 'AGT-01', artifactRef: draft.id, code: status,
        sensitivity: 'ROLE_RESTRICTED'
      });
      if (severe) actionable.push(record);
    }
    const currentCodes = new Set(reports.map(({ code }) => code));
    for (const unresolved of findings(row.id).filter((finding) => finding.code === 'POV_REGRESSION' &&
      finding.status === 'REVISION_REQUESTED' && finding.artifactId !== draft.id && !currentCodes.has(finding.code))) {
      const verified = { ...unresolved, status: 'RESOLVED', findingStatus: 'RESOLVED', verdict: 'SUPPORTED', claimStatus: 'SUPPORTED',
        artifactId: draft.id, artifactVersion: draft.version, artifactHash: draft.hash, resolvedAgainst: draft.id,
        targetAnchor: manuscriptAnchor(draft),
        provenance: [...unresolved.provenance, { taskId: task.id, agentId: task.agent, artifactId: draft.id,
          artifactHash: draft.hash, verdict: 'SUPPORTED', status: 'RESOLVED' }] };
      db.run('UPDATE finding SET status=?,data=? WHERE id=?', 'RESOLVED', JSON.stringify(verified), unresolved.id);
      db.run('INSERT INTO finding_verification VALUES (?,?,?,?)', unresolved.id, task.id, draft.id, 'SUPPORTED');
      send(row, 'VERIFICATION_RESULT', { taskId: task.id, sender: task.agent, artifactRef: draft.id, code: 'RESOLVED' });
    }
    return actionable;
  }

  function requestRevision(row, proposed, task) {
    assertAgentPermission('AGT-01', 'REQUEST_REVISION');
    if (row.revision >= REVISION_LIMIT) {
      const escalation = directorEscalation({ code: 'REVISION_LIMIT_REACHED', reason: 'Dua putaran revisi telah digunakan.',
        problem: proposed.map(({ code }) => code), evidence: proposed.flatMap(({ evidence }) => evidence),
        impact: 'Quality gate dan persetujuan diblokir.', alternatives: ['Perjelas bukti', 'Tolak usulan'] });
      for (const finding of proposed) {
        db.run('UPDATE finding SET status=?,data=? WHERE id=?', 'OWNER_DECISION',
          JSON.stringify({ ...finding, status: 'OWNER_DECISION', findingStatus: 'OWNER_DECISION' }), finding.id);
      }
      send(row, 'ESCALATION_REQUEST', { taskId: task?.id, sender: 'AGT-01', code: escalation.code });
      return { state: 'HUMAN_DECISION_REQUIRED', revision: row.revision, block: escalation };
    }
    db.run("UPDATE task SET state='SKIPPED' WHERE workflow_id=? AND state='PENDING'", row.id);
    for (const finding of proposed) {
      db.run('UPDATE finding SET status=?,data=? WHERE id=?', 'REVISION_REQUESTED',
        JSON.stringify({ ...finding, status: 'REVISION_REQUESTED', findingStatus: 'REVISION_REQUESTED' }), finding.id);
    }
    const revision = row.revision + 1;
    db.addTasks({ ...row, revision }, taskSequence({ ...row.data.task, editorMode: row.data.task.editorMode === 'TARGETED_REVISION' ? 'FULL_EDITORIAL_PASS' : row.data.task.editorMode }, row.data.plan, true));
    send(row, 'REVISION_REQUEST', { taskId: task?.id, sender: 'AGT-01', recipient: 'AGT-02',
      artifactRef: row.data.currentDraft, code: 'ROUND_' + revision, sensitivity: 'ROLE_RESTRICTED' });
    return { state: 'REVISING', revision, block: null };
  }

  function currentNarrativeCoverage(row, manuscript) {
    const blueprint = db.artifact(refs(row.id, 'CHAPTER_BLUEPRINT'), row.id);
    const record = db.artifact(refs(row.id, 'NARRATIVE_COVERAGE_REPORT'), row.id);
    const task = record && stages(row.id).find(({ id, state, agent, code }) => id === record.task_id && state === 'DONE' &&
      (agent === 'AGT-03' && ['GUARDIAN', 'REVALIDATE'].includes(code) || agent === 'AGT-05' && code === 'AUDIT_VERIFY'));
    return { blueprint, manuscript, narrativeReport: record?.payload.coverage, narrativeCoverageRecord: record,
      narrativeVerifier: task ? { actor: task.agent, taskId: task.id } : null,
      localNarrativeExemption: row.data.task.contextMode === 'QUICK_ASSIST' && !row.data.task.material ? 'NON_MATERIAL_QUICK_ASSIST' : null };
  }

  function currentCreativeReview(row, manuscript, finished) {
    if (!manuscript?.payload.creativeAdditions?.some(({ zone }) => zone === 'CF-02')) return { pass: true, ref: null };
    const record = db.artifact(refs(row.id, 'CREATIVE_GUARDIAN_REVIEW'), row.id);
    const stage = record && finished.find(({ id, agent, code }) => id === record.task_id &&
      agent === 'AGT-03' && ['GUARDIAN', 'REVALIDATE'].includes(code));
    const context = stage && contextFor(stage);
    const pass = !!context && validateCreativeReview(record.payload, manuscript, context, stage.id, row.policy);
    return { pass, ref: pass ? record.id : null };
  }

  function assertQualityBinding(row, manuscript, gate, code) {
    const coverage = currentNarrativeCoverage(row, manuscript);
    const verdict = validateNarrativeCoverage({ ...coverage, report: coverage.narrativeReport,
      verifier: coverage.narrativeVerifier, localExemption: coverage.localNarrativeExemption });
    const finished = stages(row.id).filter((stage) => stage.state === 'DONE');
    const runtimeChecks = currentRuntimeChecks(row, manuscript, finished);
    const creative = currentCreativeReview(row, manuscript, finished);
    if (!creative.pass || (gate?.payload.creativeReviewRef ?? null) !== creative.ref || !runtimeChecks.guardianCoverageComplete || !runtimeChecks.editorialCoverageComplete ||
      gate?.payload.runtimeChecks?.guardianCoverageRef !== runtimeChecks.guardianCoverageRef ||
      gate?.payload.runtimeChecks?.editorialCoverageRef !== runtimeChecks.editorialCoverageRef ||
      gate?.payload.runtimeChecks?.revisionEvidenceRef !== runtimeChecks.revisionEvidenceRef || gate?.payload.verdict !== 'PASS' || gate.payload.manuscriptId !== manuscript?.id ||
      !verdict.pass || gate.payload.narrativeEvidenceRef !== (coverage.narrativeCoverageRecord?.id ?? null)) {
      fail(code, 'Quality gate dan verifikasi peristiwa harus cocok dengan versi blueprint dan manuscript aktif.');
    }
  }

  function complete(claimed, result) {
    const { row, task, number } = claimed;
    const next = db.tx(() => {
      const current = get(row.id, row.actor);
      assertSnapshot(current);
      const attempt = db.one('SELECT state,started_at FROM attempt WHERE task_id=? AND number=?', task.id, number);
      if (!['CLAIMED', 'DISPATCHED'].includes(attempt.state)) fail('TASK_ATTEMPT_STALE', 'Percobaan task bukan yang aktif.');
      if (current.state === 'CANCEL_REQUESTED') {
        db.run("UPDATE task SET state='SKIPPED' WHERE workflow_id=? AND state IN ('RUNNING','PENDING')", row.id);
        db.run("UPDATE attempt SET state='CANCELLED',latency_ms=? WHERE task_id=? AND number=?", Date.now() - attempt.started_at, task.id, number);
        return db.save(current, 'CANCELLED');
      }
      const data = { ...current.data };
      const held = current.state === 'PAUSED';
      const { input, pkg, output } = result;
      let record = null;
      let nextState = 'READY';
      let revision = current.revision;
      if (pkg) send(current, 'CONTEXT_REQUEST', { taskId: task.id, sender: task.agent, recipient: 'RUNTIME',
        sensitivity: 'ROLE_RESTRICTED' });
      const context = pkg ? db.addArtifact(current, task.id, { kind: 'CONTEXT_PACKAGE', scope: 'ROLE_RESTRICTED', value: { context: pkg } }) : null;
      if (context) send(current, 'CONTEXT_RESPONSE', { taskId: task.id, recipient: task.agent, artifactRef: context.id,
        sensitivity: 'ROLE_RESTRICTED', code: pkg.validationStatus });
      const inputs = [input?.id, context?.id, result.blueprint?.id, result.guardianReview?.id].filter(Boolean);
      const write = (kind, value, options = {}) => db.addArtifact(current, task.id, { kind, value, inputs, ...options });
      if (result.routing) write('MODEL_ROUTING_EVIDENCE', { ...result.routing, executionSelection: result.model.id,
        executionMode: 'SIMULATION', actualPaidUsd: 0 }, { scope: 'ROLE_RESTRICTED' });
      if (result.blocked) {
        data.block = { code: result.blocked, reason: result.reason || pkg?.validationFindings.filter((check) => check.status === 'FAIL')
          .map((check) => check.id + ' ' + check.reason).join(' ') || 'Draf awal atau penugasan adegan yang sah belum tersedia.' };
        if (pkg?.unresolvedConflicts.length) data.block = directorEscalation({ ...data.block,
          problem: ['SOURCE_CONFLICT'], evidence: pkg.unresolvedConflicts, impact: 'Generation tertahan.',
          alternatives: ['Verifikasi sumber primer', 'Tolak perubahan kronologi'] });
        if (result.ownerCreativeDecision) data.block = directorEscalation({ ...data.block, problem: ['CF-03'],
          evidence: [context?.id].filter(Boolean), impact: 'Perubahan canon tidak diterapkan.',
          alternatives: ['Tolak usulan', 'Tinjau melalui keputusan canon Owner yang terpisah'] });
        send(current, 'CONFLICT_REPORT', { taskId: task.id, artifactRef: context?.id ?? null, code: result.blocked });
        send(current, result.ownerCreativeDecision || pkg?.unresolvedConflicts.length ? 'ESCALATION_REQUEST' : 'CLARIFICATION_REQUEST', {
          taskId: task.id, artifactRef: context?.id ?? null, code: result.blocked
        });
        nextState = 'BLOCKED';
      } else if (task.code === 'PLAN') {
        record = write('CHAPTER_BLUEPRINT', result.blueprint, { scope: 'PLANNING_ONLY' });
        write('EXECUTION_PLAN', { taskDependencies: stages(row.id).map(({ id, contract }) => ({ id, dependencies: contract.dependencies })),
          blueprintId: record.id, autonomy: 'OWNER_REVIEW_REQUIRED', intentGraph: result.blueprint.intents,
          resourcePlan: result.blueprint.execution.costs, budgetUsd: 0 }, { scope: 'PLANNING_ONLY', inputs: [record.id] });
      } else if (task.code === 'AUTHOR') {
        const draft = result.draft;
        draft.findingReferences = [...new Set([...(input?.payload.findingReferences ?? []),
          ...(current.revision ? findings(row.id).filter(({ status }) => status === 'REVISION_REQUESTED').map(({ id }) => id) : [])])];
        record = write(input ? 'REVISED_MANUSCRIPT' : 'MANUSCRIPT_DRAFT', draft, { parentId: input?.id ?? null });
        write('SCENE_MANIFEST', { scenes: draft.sceneManifest, continuation: draft.continuation, selfReview: draft.selfReview }, { inputs: [record.id] });
        data.currentDraft = record.id;
        if (current.revision) send(current, 'REVISION_RESPONSE', { taskId: task.id, sender: task.agent, artifactRef: record.id });
      } else if (task.code === 'GUARDIAN' || task.code === 'REVALIDATE') {
        if (!input) fail('MANUSCRIPT_REQUIRED', 'Guardian memerlukan artifact draf.');
        const { reports, dependencies, coverage, narrative } = result.guardian;
        const evidence = write('EVIDENCE_PACKAGE', { sourceRefs: pkg.retrievedSources, claims: reports,
          dependencies: dependencies.dependencies, reviewedArtifact: input.id }, { scope: 'ROLE_RESTRICTED' });
        const impact = write('GUARDIAN_IMPACT_REPORT', { ...dependencies.impact, roots: dependencies.rootReferences,
          reviewedArtifact: input.id, artifactVersion: input.version, policy: row.policy }, { scope: 'ROLE_RESTRICTED' });
        const audited = write('GUARDIAN_COVERAGE_REPORT', { coverage }, { scope: 'ROLE_RESTRICTED' });
        record = write('CANON_FINDINGS_REPORT', { findings: reports, reviewedArtifact: input.id,
          dependencyEvidenceRef: evidence.id, impactReportRef: impact.id, coverageRef: audited.id },
        { inputs: [...inputs, evidence.id, impact.id, audited.id] });
        if (narrative) write('NARRATIVE_COVERAGE_REPORT', { coverage: narrative }, { scope: 'ROLE_RESTRICTED' });
        const creativeReview = reviewCreativeAdditions(input, pkg, task.id, row.policy);
        const creativeEvidence = creativeReview && write('CREATIVE_GUARDIAN_REVIEW', creativeReview, { scope: 'ROLE_RESTRICTED' });
        const actionable = persistClaims(current, task, input, reports);
        data.materialPatch = false;
        data.editorAssignments = [];
        const editor = stages(row.id).find((stage) => stage.code === 'EDITOR' && stage.state === 'PENDING');
        if (creativeReview?.proposals.some(({ verdict }) => verdict !== 'ACCEPTED')) {
          nextState = 'BLOCKED';
          data.block = { code: 'CREATIVE_GUARDIAN_REJECTED', reason: 'Bukti Guardian belum mendukung proposal CF-02.', reportId: creativeEvidence.id };
        } else if (actionable.some(({ ownerDecisionRequired }) => ownerDecisionRequired)) {
          nextState = 'HUMAN_DECISION_REQUIRED';
          data.block = { ...directorEscalation({ code: 'GUARDIAN_SOURCE_CONFLICT', reason: 'Konflik sumber memerlukan keputusan Owner.',
            problem: actionable.map(({ code }) => code), evidence: actionable.flatMap(({ evidence }) => evidence),
            impact: 'Revisi otomatis tertahan.', alternatives: ['Verifikasi sumber primer', 'Tolak usulan'] }), reportId: record.id };
          send(current, 'ESCALATION_REQUEST', { taskId: task.id, artifactRef: record.id, code: data.block.code });
        } else if (task.code === 'GUARDIAN' && editor &&
            EDITOR_MODES[editor.contract.operation]?.changes.includes('CT-05') &&
            actionable.length && actionable.every(({ code }) => code === 'POV_REGRESSION') && coverage.complete) {
          data.editorAssignments = actionable.map(({ id }) => id);
          for (const finding of actionable) db.run('UPDATE finding SET status=?,data=? WHERE id=?', 'REVISION_REQUESTED',
            JSON.stringify({ ...finding, status: 'REVISION_REQUESTED', findingStatus: 'REVISION_REQUESTED' }), finding.id);
          send(current, 'REVISION_REQUEST', { taskId: editor.id, sender: 'AGT-01', recipient: 'AGT-04',
            artifactRef: record.id, code: 'GUARDIAN_EDITOR_HANDOFF', sensitivity: 'ROLE_RESTRICTED' });
        } else if (actionable.length && coverage.complete) {
          const correction = requestRevision(current, actionable, task);
          ({ state: nextState, revision } = correction);
          data.block = correction.block;
        } else if (!coverage.complete) {
          nextState = 'BLOCKED';
          data.block = { code: 'GUARDIAN_COVERAGE_INCOMPLETE', reason: 'Audit Guardian belum mencakup unit wajib.', reportId: audited.id };
        }
      } else if (task.code === 'EDITOR') {
        if (!input) fail('MANUSCRIPT_REQUIRED', 'Editor memerlukan artifact draf.');
        if (result.editorDelegated) {
          const delegated = findings(row.id).filter(({ id }) => result.editorDelegated.some((assigned) => assigned.id === id));
          const correction = requestRevision(current, delegated, task);
          ({ state: nextState, revision } = correction);
          data.block = correction.block;
          data.editorAssignments = [];
        } else {
          const editorial = result.editorial;
          const assigned = result.assigned;
          const coverageInputs = { artifact: input, pkg, task, policy: row.policy, input: editorial, assigned,
            observations: output?.editorObservations };
          const handoffRecord = assigned.length ? write('EDITOR_FINDING_HANDOFF', {
            original: ref(input), regions: editorial.regions, findingReferences: assigned, policy: row.policy
          }, { scope: 'ROLE_RESTRICTED' }) : null;
          let edit;
          try {
            if (output?.editorFindingClosures !== undefined) fail('EDITOR_FINDING_CLOSURE_FORBIDDEN', 'Editor tidak dapat menutup temuan Guardian.');
            const editorVariant = benchmarkStudy && data.variant === 'EDITOR_REGRESSION' && output?.benchmarkProfile?.observedEdit === 'PRESERVE_POV' ?
              'NORMAL' : data.variant;
            const proposal = editorialReview(input, pkg, editorVariant, current.revision, {
              scope: task.contract.scope, blueprint: result.blueprint, proposal: output?.editorProposal, mode: editorial.mode,
              regions: editorial.regions, resolutionPov: assigned[0]?.expectedPov
            });
            edit = enforceEditorialMode(proposal, editorial);
            edit.handledFindings = assigned.filter(({ expectedPov }) => edit.draft?.pov === expectedPov).map(({ id }) => id);
          } catch (error) {
            if (!(error instanceof IntelligenceError)) throw error;
            edit = { judgment: 'REJECTED', reason: error.code, message: error.message, material: false, patch: null };
          }
          const coverage = editorialCoverage({ ...coverageInputs, edit });
          const coverageRecord = write('EDITORIAL_COVERAGE_REPORT', { coverage }, { scope: 'ROLE_RESTRICTED' });
          if (!coverage.complete && !edit.reason) {
            edit = { ...edit, draft: null, patch: null, judgment: 'REJECTED', reason: 'EDITORIAL_COVERAGE_INCOMPLETE' };
          }
          const patch = edit.patch ? write('REVISION_PATCH', { ...edit.patch, canonProposals: edit.canonProposals },
            edit.patch.changeType === 'CT-06' ? { scope: 'OWNER_ONLY' } : {}) : null;
          let nextDraft = null;
          if (edit.draft) {
            const revised = refreshEditorialDraft(edit.draft, input, edit.patch, pkg, edit.handledFindings);
            nextDraft = write('REVISED_MANUSCRIPT', revised, { parentId: input.id, inputs: [...inputs, patch.id] });
            data.currentDraft = nextDraft.id;
          }
          record = write('EDITORIAL_REPORT', {
            judgment: edit.judgment, material: edit.material, changeType: edit.patch?.changeType ?? null,
            classification: edit.classification, claimedChangeType: edit.claimedChangeType, reason: edit.reason,
            checks: edit.checks, dictionRules: edit.dictionRules, editorialQualities: edit.editorialQualities,
            semanticEvidence: edit.semanticEvidence, directorValidation: edit.directorValidation,
            mode: editorial.mode, expectedOutput: editorial.config.output, recommendations: edit.recommendations,
            baseArtifact: ref(input), revisedArtifact: ref(nextDraft ?? input), patchId: patch?.id ?? null,
            scope: editorial.scope, coverageRef: coverageRecord.id, findingReferences: assigned, handoffRef: handoffRecord?.id ?? null,
            handledFindingIds: edit.handledFindings ?? [], materialArtifactId: edit.material ? nextDraft?.id ?? null : null
          }, { inputs: [...inputs, patch?.id, nextDraft?.id, coverageRecord.id, handoffRecord?.id].filter(Boolean), ...(edit.patch?.changeType === 'CT-06' ? { scope: 'OWNER_ONLY' } : {}) });
          data.materialPatch = !!nextDraft && (edit.material || nextDraft.payload.creativeAdditions?.some(({ zone }) => zone === 'CF-02'));

          if (edit.reason) {
            nextState = edit.judgment === 'ESCALATE' ? 'HUMAN_DECISION_REQUIRED' : 'BLOCKED';
            data.block = { code: edit.reason, reason: edit.message ?? 'Usulan ditahan menunggu otorisasi atau verifikasi yang sesuai.',
              editorialReportId: record.id, patchId: patch?.id ?? null };
            if (nextState === 'HUMAN_DECISION_REQUIRED') data.block = { ...data.block,
              ...directorEscalation({ ...data.block, problem: [edit.reason], evidence: [record.id, patch?.id].filter(Boolean),
                impact: 'Perubahan editorial tertahan.', alternatives: ['Verifikasi scope dan bukti', 'Tolak perubahan'] }) };
            send(current, edit.judgment === 'ESCALATE' ? 'ESCALATION_REQUEST' : 'CONFLICT_REPORT',
              { taskId: task.id, artifactRef: record.id, code: edit.reason });
          } else if (edit.directorValidation) {
            send(current, 'VERIFICATION_RESULT', { taskId: task.id, sender: 'AGT-01', artifactRef: record.id, code: 'STRUCTURE_VALIDATED' });
          } else if (data.materialPatch && !db.one("SELECT id FROM task WHERE workflow_id=? AND code='REVALIDATE' AND state='PENDING'", row.id)) {
            const followups = stages(row.id).filter((candidate) => candidate.state === 'PENDING')
              .map(({ contract }) => ({ code: contract.code, agent: contract.agent, operation: contract.operation, scope: contract.scope,
                expectedOutputTypes: contract.expectedOutputTypes, acceptanceCriteria: contract.acceptanceCriteria }));
            db.run("UPDATE task SET state='SKIPPED' WHERE workflow_id=? AND state='PENDING'", row.id);
            const verificationTask = { code: 'REVALIDATE', agent: 'AGT-03', operation: 'CHAPTER_VALIDATION', scope: 'CHAPTER',
              expectedOutputTypes: ['CANON_FINDINGS_REPORT'], acceptanceCriteria: SPECIALIZED_PROFILES['AGT-03'].acceptanceCriteria };
            db.addTasks(current, [verificationTask, ...followups.filter(({ code }) => code !== 'GUARDIAN')]);
            send(current, 'STATUS_UPDATE', { taskId: task.id, code: 'MATERIAL_REVALIDATION_REQUIRED' });
          }
        }
      } else if (task.code === 'AUDIT_BLIND') {
        const assessment = assessClaims(result.envelope.artifact, pkg);
        const declared = new Set(pkg.retrievedSources.map(({ knowledgeId }) => knowledgeId));
        const coverageChecks = {
          manuscript: !!input?.payload.text && !!input?.hash,
          mandatoryContext: pkg.mandatoryRules.length > 0 && pkg.mandatoryRules.every((id) => declared.has(id)),
          canon: pkg.validationFindings.find(({ id }) => id === 'CVG-01')?.status === 'PASS',
          chronologyAndKnowledge: ['CVG-05', 'CVG-06', 'CVG-07'].every((id) =>
            pkg.validationFindings.some((check) => check.id === id && check.status === 'PASS')),
          sourceIntegrity: pkg.retrievedSources.every((source) => /^[a-f0-9]{64}$/.test(source.hash)),
          blindInput: result.envelope.findingReferences.length === 0 && !result.envelope.blueprint
        };
        const coverage = Math.floor(Object.values(coverageChecks).filter(Boolean).length * 100 / Object.keys(coverageChecks).length);
        record = write('INDEPENDENT_ASSESSMENT', { inputArtifactId: input?.id, artifactHash: input?.hash,
          coverage, coverageChecks, complete: input?.payload.draftStatus === 'FIXTURE_COMPLETE',
          receivedFindingCount: result.envelope.findingReferences.length, priorReports: [], assessment,
          independence: 'MANUSCRIPT_AND_CURRENT_CONTEXT_ONLY', literaryAssessment: null }, { scope: 'AUDIT_ONLY' });
      } else if (task.code === 'AUDIT_VERIFY') {
        const priorFindings = findings(row.id);
        if (result.blueprint) {
          const coverage = createNarrativeCoverage(result.blueprint, input, { actor: task.agent, taskId: task.id });
          write('NARRATIVE_COVERAGE_REPORT', { coverage }, { scope: 'AUDIT_ONLY' });
        }
        const revisionAudit = auditEditorialHistory(current, task, pkg, result.blueprint);
        const revisionEvidence = write('REVISION_INTEGRITY_REPORT', { reports: revisionAudit }, { scope: 'AUDIT_ONLY' });
        const guardianReference = refreshGuardianCoverage(current, task, pkg, input, result.blueprint, revisionAudit, write);
        const checks = assessClaims(input?.payload, pkg);
        const material = checks.some((finding) => finding.severity === 'MAJOR' || finding.severity === 'CRITICAL');
        const verified = priorFindings.filter((finding) => finding.status === 'RESOLVED').map((finding) => {
          const previousVersion = db.artifact(finding.artifactId, row.id);
          const confirmed = db.one(`SELECT f.verdict FROM finding_verification f
            JOIN task t ON t.id=f.task_id WHERE f.finding_id=? AND f.artifact_id=? AND t.agent='AGT-03'
            ORDER BY f.rowid DESC LIMIT 1`, finding.id, finding.artifactId);
          return { findingId: finding.id, resolvedArtifactId: finding.artifactId,
            stillResolved: previousVersion?.hash === finding.artifactHash && confirmed?.verdict === 'SUPPORTED' &&
              !checks.some((item) => item.code === finding.code && item.severity !== 'INFORMATIONAL') };
        });
        record = write('AUDIT_REPORT', { inputArtifactId: input?.id, independentRef: result.prior.id,
          verified, assessment: checks, regressions: priorFindings.filter((finding) => finding.code === 'POV_REGRESSION'),
          coverage: pkg.validationStatus === 'PASS' && input && result.prior.payload.coverage === 100 ? 100 : 0,
          noUnresolvedRegression: !material && revisionAudit.every(({ pass }) => pass) && verified.every((check) => check.stillResolved),
          revisionEvidenceRef: revisionEvidence.id, guardianCoverageRef: guardianReference, literaryAssessment: null },
        { scope: 'AUDIT_ONLY', inputs: [...inputs, result.prior.id, revisionEvidence.id, guardianReference].filter(Boolean) });
      } else if (task.code === 'QUALITY') {
        const finished = stages(row.id).filter((item) => item.state === 'DONE');
        const reports = artifacts(row.id).filter(({ kind }) => kind === 'EDITORIAL_REPORT');
        const completed = finished.map((stage) => stage.code);
        const editedVersions = reports.map(({ payload }) => payload.materialArtifactId).filter(Boolean);
        if (editedVersions.length) completed.push('EDITOR_MATERIAL');
        const revalidationIds = new Set(finished.filter(({ code }) => code === 'REVALIDATE')
          .map(({ contract }) => db.artifact(contract.outputArtifactRef, row.id)?.payload.reviewedArtifact));
        const narrative = currentNarrativeCoverage(current, input);
        const independent = db.artifact(refs(row.id, 'INDEPENDENT_ASSESSMENT'), row.id);
        const verification = db.artifact(refs(row.id, 'AUDIT_REPORT'), row.id);
        const runtimeChecks = currentRuntimeChecks(current, input, finished);
        const creative = currentCreativeReview(current, input, finished);
        const quality = finalQualityGate({ ...narrative, ...runtimeChecks, contexts: finished.map(contextFor).filter(Boolean),
          findings: findings(row.id), independent: independent?.payload, verification: verification?.payload,
          mode: data.task.contextMode, completed, creativeReviewComplete: creative.pass, materialValidationComplete: editedVersions.every((id) => revalidationIds.has(id)) });
        const narrativeEvidenceRef = narrative.narrativeCoverageRecord?.id ?? null;
        record = write('QUALITY_GATE_REPORT', { ...quality, manuscriptId: input?.id, manuscriptHash: input?.hash, narrativeEvidenceRef, creativeReviewRef: creative.ref, runtimeChecks },
          { inputs: [...inputs, independent?.id, verification?.id, narrative.blueprint?.id, narrativeEvidenceRef, creative.ref].filter(Boolean), scope: 'OWNER_ONLY' });
        data.gate = record.id;
        if (quality.verdict === 'PASS') {
          write('SCENE_STATE_DELTA', { delta: input.payload.delta, manuscriptId: input.id, gateId: record.id },
            { lifecycle: 'VERIFIED_PROPOSED', inputs: [input.id, record.id] });
          if (data.task.contextMode !== 'FULL_PRODUCTION') nextState = 'AWAITING_HUMAN_APPROVAL';
        } else {
          data.block = { code: 'QUALITY_GATE_' + quality.verdict, reason: quality.checks.filter((check) => check.status === 'FAIL').map(({ id }) => id).join(', ') };
          nextState = quality.verdict === 'BLOCKED' ? 'BLOCKED' : 'HUMAN_DECISION_REQUIRED';
        }
      } else if (task.code === 'RELEASE') {
        const gate = db.artifact(data.gate, row.id);
        assertQualityBinding(current, input, gate, 'RELEASE_GATE_REQUIRED');
        record = write('EXECUTION_PLAN', { recommendation: 'OWNER_REVIEW', qualityGateId: gate.id, artifactId: input.id },
          { inputs: [gate.id, input.id] });
        nextState = 'AWAITING_HUMAN_APPROVAL';
      }
      if (record) send(current, 'ARTIFACT_HANDOFF', { taskId: task.id, sender: task.agent,
        artifactRef: record.id, sensitivity: record.sensitivity, code: record.kind });
      const contract = { ...task.contract, contextPackageRef: context?.id ?? null, outputArtifactRef: record?.id ?? null,
        inputArtifactRefs: inputs, budgetReservationRef: output ? 'synthetic-zero:' + claimed.attemptId : null,
        artifactVersion: db.artifact(data.currentDraft, row.id)?.version ?? null,
        attemptNumber: number, checkpointRef: current.version + 1, model: result.model?.id ?? null,
        findingHandoffRef: task.code === 'EDITOR' && record?.kind === 'EDITORIAL_REPORT' ? record.payload.handoffRef : null,
        promptHash: task.agent === 'RUNTIME' ? null : sha256(compileAgentInstructions(result.order ?? {
          ...task.contract, action: AGENT_STAGE_ACTIONS[task.agent][0]
        })), outputUsage: result.output?.usage ?? null };
      const blockedReview = nextState === 'BLOCKED' && ['GUARDIAN', 'REVALIDATE', 'EDITOR'].includes(task.code);
      db.run('UPDATE task SET state=?,contract=? WHERE id=?', result.blocked || blockedReview ? 'BLOCKED' : 'DONE', JSON.stringify(contract), task.id);
      db.run("UPDATE attempt SET state='COMMITTED',latency_ms=? WHERE task_id=? AND number=?",
        Date.now() - attempt.started_at, task.id, number);
      if (held && ACTIVE.has(nextState)) {
        data.resumeState = nextState;
        nextState = 'PAUSED';
      }
      send(current, 'CHECKPOINT_EVENT', { taskId: task.id, artifactRef: record?.id, code: nextState });
      return db.save(current, nextState, data, revision);
    });
    db.fault('AFTER_COMMIT');
    return next;
  }

  function failed(claimed, error) {
    const { row, task, number } = claimed;
    return db.tx(() => {
      const current = get(row.id, row.actor);
      const attempt = db.one('SELECT state FROM attempt WHERE task_id=? AND number=?', task.id, number);
      if (!['CLAIMED', 'DISPATCHED'].includes(attempt.state)) throw error;
      const cancelled = current.state === 'CANCEL_REQUESTED' && attempt.state === 'CLAIMED';
      const paused = current.state === 'PAUSED' && attempt.state === 'CLAIMED';
      const uncertain = attempt.state === 'DISPATCHED';
      const status = uncertain ? 'RECOVERY_REQUIRED' : cancelled ? 'CANCELLED' : paused ? 'PAUSED' :
        error instanceof IntelligenceError || error.status < 500 ? 'BLOCKED' : 'FAILED';
      db.run('UPDATE attempt SET state=? WHERE task_id=? AND number=?', uncertain ? 'OUTCOME_UNKNOWN' : 'NOT_DISPATCHED', task.id, number);
      db.run('UPDATE task SET state=? WHERE id=?', uncertain ? 'UNCERTAIN' : paused ? 'PENDING' : cancelled ? 'SKIPPED' : 'BLOCKED', task.id);
      return db.save(current, status, { ...current.data, block: { code: uncertain ? 'DISPATCH_OUTCOME_UNKNOWN' : error.code,
        reason: uncertain ? 'Status dispatch belum diketahui. Retry otomatis ditahan.' : error.message } });
    });
  }

  async function advanceConfiguredChapter(initial, actorKey) {
    const id = initial.id;
    const contexts = await makeContexts(knowledge);
    const byAgent = new Map();
    const receipts = new Map();
    let claimed = null;
    try {
      const result = await runChapterTrial({ contexts,
        onStage: async stage => {
          claimed = claim(id, actorKey);
          if (claimed?.task.agent !== stage.id) fail('CHAPTER_STAGE_ORDER_INVALID', 'Tahap konfigurasi tidak sesuai.');
          preDispatch(claimed);
        },
        invoke: async (stage, encoded) => simulateChapterResponse(stage, encoded, fullChapterFixtures.N030),
        saveStage: async (name, value) => {
          if (name.endsWith('-receipt')) {
            receipts.set(name.slice(0, -8), value);
            return;
          }
          db.tx(() => {
            const row = get(id, actorKey);
            db.verifyCheckpoint(row);
            assertSnapshot(row);
            const { task, number, attemptId } = claimed;
            const stage = CHAPTER_MODELS.find(item => item.id === name);
            const inputs = stage.dependencies.map(agent => byAgent.get(agent));
            const wire = receipts.get(name);
            if (!wire || wire.costUsd !== 0 || task.agent !== name) fail('CHAPTER_STAGE_RECEIPT_INVALID', 'Bukti simulasi tidak sah.');
            const review = stage.code === 'AUDIT_BLIND' ? [row.data.currentDraft] : [];
            const output = db.addArtifact(row, task.id, { kind: stage.kind, inputs: [...inputs, ...review],
              value: { ...value.output, contextSources: value.contextSources, inputHashes: value.inputHashes,
                ...(value.finalDraftHash ? { finalDraftHash: value.finalDraftHash } : {}), outputHash: value.outputHash,
                configuredRoute: task.contract.configuredRoute, receipt: wire } });
            byAgent.set(name, output.id);
            let draft = row.data.currentDraft;
            if (stage.code === 'AUTHOR') draft = output.id;
            if (stage.code === 'EDITOR') {
              draft = db.addArtifact(row, task.id, { kind: 'REVISED_MANUSCRIPT', parentId: draft, inputs: [...inputs, output.id],
                value: { text: value.revisedText, contentHash: value.finalDraftHash, status: 'PROPOSED' } }).id;
            }
            const contract = { ...task.contract, inputArtifactRefs: [...inputs, ...review], outputArtifactRef: output.id,
              attemptNumber: number, checkpointRef: row.version + 1, budgetReservationRef: 'synthetic-zero:' + attemptId,
              model: wire.model, ...(draft ? { artifactVersion: db.artifact(draft, id).version } : {}) };
            db.run("UPDATE task SET state='DONE',contract=? WHERE id=?", JSON.stringify(contract), task.id);
            db.run("UPDATE attempt SET state='COMMITTED',latency_ms=? WHERE task_id=? AND number=?",
              Date.now() - db.one('SELECT started_at FROM attempt WHERE task_id=? AND number=?', task.id, number).started_at, task.id, number);
            send(row, 'ARTIFACT_HANDOFF', { taskId: task.id, sender: name, artifactRef: output.id, code: stage.kind });
            db.save(row, 'READY', { ...row.data, currentDraft: draft });
          });
          claimed = null;
        }
      });
      db.tx(() => {
        const row = get(id, actorKey);
        db.verifyCheckpoint(row);
        assertSnapshot(row);
        const draft = currentDraft(row);
        if (draft?.payload.contentHash !== result.contentHash || draft.payload.text !== result.text || result.costUsd !== 0) {
          fail('CHAPTER_PROPOSAL_MISMATCH', 'Draf hasil tinjauan berbeda dari usulan tersimpan.');
        }
        const gate = db.addArtifact(row, null, { kind: 'QUALITY_GATE_REPORT', inputs: [draft.id, byAgent.get('AGT-05')],
          value: { verdict: 'PASS', checks: [{ id: 'FIVE_ROLE_SIMULATION', status: 'PASS' }], numericSource: 'SIMULATION',
            manuscriptId: draft.id, manuscriptHash: draft.hash, actualLiteraryQuality: 'NOT_YET_VALIDATED' } });
        send(row, 'CHECKPOINT_EVENT', { artifactRef: draft.id, code: 'AWAITING_HUMAN_APPROVAL' });
        db.save(row, 'AWAITING_HUMAN_APPROVAL', { ...row.data, gate: gate.id });
      });
    } catch (error) {
      db.tx(() => {
        const row = get(id, actorKey);
        if (!ACTIVE.has(row.state)) return;
        if (claimed) {
          db.run("UPDATE task SET state='BLOCKED' WHERE id=?", claimed.task.id);
          db.run("UPDATE attempt SET state='NOT_DISPATCHED' WHERE task_id=? AND number=?", claimed.task.id, claimed.number);
        }
        db.save(row, 'BLOCKED', { ...row.data, block: { code: 'CHAPTER_SIMULATION_BLOCKED', reason: error.message } });
      });
    }
    return view(id, actorKey);
  }

  async function advance(id, { actorKey, workspace = {}, limit = 64 } = {}) {
    const initial = get(id, actorKey);
    if (!ACTIVE.has(initial.state)) return view(id, actorKey);
    const config = await service.beginIntelligenceSimulation({ actorKey, workspace, env });
    if (initial.data.rawTask.chapterConfiguration === CHAPTER_TRIAL) {
      if (initial.state !== 'RECEIVED') fail('CHAPTER_ALREADY_STARTED', 'Simulasi konfigurasi sudah dimulai.');
      return advanceConfiguredChapter(initial, actorKey);
    }
    for (let stage = 0; stage < limit; stage++) {
      const claimed = claim(id, actorKey);
      if (!claimed) break;
      if (claimed.skipped) continue;
      try {
        const evaluation = await evaluate(claimed, config);
        const updated = complete(claimed, evaluation);
        if (!ACTIVE.has(updated.state)) break;
      } catch (error) {
        if (!(error instanceof IntelligenceError) && !error.code) throw error;
        failed(claimed, error);
        break;
      }
    }
    return view(id, actorKey);
  }

  function control(id, actor, action, expectedVersion) {
    return db.tx(() => {
      const row = get(id, actor);
      if (row.data?.rawTask?.chapterConfiguration === CHAPTER_TRIAL) fail('CHAPTER_COMMAND_AUTOMATIC', 'Perintah bab memakai alur otomatis.');
      if (row.version !== expectedVersion) fail('WORKFLOW_VERSION_CONFLICT', 'Tampilan workflow kedaluwarsa.');
      db.verifyCheckpoint(row);
      const running = db.one(`SELECT t.id,a.number,a.state,a.worker_pid FROM task t JOIN attempt a ON t.id=a.task_id
        WHERE t.workflow_id=? AND t.state='RUNNING' ORDER BY a.number DESC LIMIT 1`, id);
      let state;
      const data = { ...row.data };
      if (action === 'PAUSE' && ACTIVE.has(row.state)) {
        data.resumeState = row.state;
        state = 'PAUSED';
      } else if (action === 'CANCEL' && (ACTIVE.has(row.state) || ['PAUSED', 'AWAITING_HUMAN_APPROVAL'].includes(row.state))) {
        send(row, 'CANCELLATION_REQUEST', { sender: 'LOCAL_SESSION', code: 'USER_CANCEL' });
        state = running ? 'CANCEL_REQUESTED' : 'CANCELLED';
        if (!running) db.run("UPDATE task SET state='SKIPPED' WHERE workflow_id=? AND state='PENDING'", id);
      } else if (action === 'REVISE' && row.state === 'AWAITING_HUMAN_APPROVAL' && row.revision < REVISION_LIMIT) {
        assertSnapshot(row);
        const correction = requestRevision(row, [], null);
        return db.save(row, correction.state, { ...data, gate: null, block: null }, correction.revision);
      } else if (action === 'RESUME' && (ACTIVE.has(row.state) || ['PAUSED', 'CANCEL_REQUESTED'].includes(row.state))) {
        assertSnapshot(row);
        if (running) {
          let alive = true;
          try { process.kill(running.worker_pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; }
          if (alive) fail('TASK_IN_FLIGHT', 'Task masih diproses.');
          const unknown = running.state === 'DISPATCHED';
          db.run('UPDATE attempt SET state=? WHERE task_id=? AND number=?', unknown ? 'OUTCOME_UNKNOWN' : 'NOT_DISPATCHED', running.id, running.number);
          db.run('UPDATE task SET state=? WHERE id=?', unknown ? 'UNCERTAIN' : 'PENDING', running.id);
          if (unknown) return db.save(row, 'RECOVERY_REQUIRED', { ...data, block: { code: 'DISPATCH_OUTCOME_UNKNOWN',
            reason: 'Dispatch tidak boleh diulang sampai rekonsiliasi.' } });
        }
        state = row.state === 'CANCEL_REQUESTED' ? 'CANCELLED' : 'READY';
        if (state === 'CANCELLED') db.run("UPDATE task SET state='SKIPPED' WHERE workflow_id=? AND state='PENDING'", id);
        data.block = null;
      } else {
        fail('INVALID_WORKFLOW_TRANSITION', 'Transisi tidak diizinkan dari ' + row.state + '.');
      }
      send(row, 'STATUS_UPDATE', { code: state });
      return db.save(row, state, data);
    });
  }

  function decide({ runId, actorKey, authorization, decision, expectedVersion, artifactId, artifactVersion, artifactHash, gateId, snapshotId }) {
    const principal = authorizeOwner(authorization);
    if (!principal || !['AUTHENTICATED_OWNER', 'SIMULATED_OWNER'].includes(principal.type) || principal.id !== actorKey) {
      fail('OWNER_APPROVAL_REQUIRED', 'Keputusan memerlukan identitas pemilik dari server.', 403);
    }
    if (!['ACCEPT_SIMULATION_REVIEW', 'REJECT'].includes(decision)) fail('SIMULATION_APPROVAL_ONLY', 'Keputusan terbatas pada workspace sintetis.', 403);
    db.tx(() => {
      const row = get(runId, actorKey);
      if (row.data.rawTask.chapterConfiguration === CHAPTER_TRIAL) fail('CHAPTER_PROPOSAL_REVIEW_ONLY', 'Draf uji hanya tersedia sebagai usulan.');
      db.verifyCheckpoint(row);
      assertSnapshot(row);
      if (row.version !== expectedVersion || row.state !== 'AWAITING_HUMAN_APPROVAL') fail('STALE_APPROVAL', 'Workflow telah berubah.');
      const manuscript = currentDraft(row);
      const gate = db.artifact(row.data.gate, row.id);
      if (manuscript.id !== artifactId || manuscript.version !== artifactVersion || manuscript.hash !== artifactHash ||
          gate.id !== gateId || snapshotId !== row.snapshot_id || gate.payload.verdict !== 'PASS' ||
          gate.payload.manuscriptId !== artifactId || gate.payload.manuscriptHash !== artifactHash) {
        fail('STALE_APPROVAL', 'Approval tidak cocok dengan artifact, snapshot atau quality gate.');
      }
      assertQualityBinding(row, manuscript, gate, 'STALE_APPROVAL');
      const data = { decision, decisionType: principal.type, actor: principal.id, required: false, mode: 'SIMULATION_APPROVAL_ONLY',
        decidedAt: new Date().toISOString(), artifactId, artifactVersion, artifactHash, gateId, snapshotId };
      const record = db.addArtifact(row, null, { kind: 'OWNER_DECISION_RECORD', value: data, inputs: [manuscript.id, gate.id],
        scope: 'OWNER_ONLY', lifecycle: 'RECORDED' });
      db.run('INSERT INTO owner_decision VALUES (?,?,?,?,?)', row.id, manuscript.id, gate.id, record.id, JSON.stringify(data));
      send(row, 'OWNER_DECISION', { sender: principal.type, code: decision, artifactRef: record.id });
      if (decision === 'REJECT') {
        db.save(row, 'COMPLETED');
        return;
      }
      const delta = db.artifact(refs(row.id, 'SCENE_STATE_DELTA'), row.id);
      if (delta?.lifecycle !== 'VERIFIED_PROPOSED' || delta.payload.manuscriptId !== manuscript.id ||
        delta.payload.gateId !== gate.id || delta.payload.delta?.scope !== 'PROPOSED_NARRATIVE' ||
        delta.payload.delta?.field !== 'fixtureSceneCompleted') fail('NARRATIVE_DELTA_UNVERIFIED', 'State delta belum terverifikasi untuk artifact ini.');
      const approved = db.addArtifact(row, null, { kind: 'APPROVED_MANUSCRIPT', lifecycle: 'SIMULATION_APPROVED',
        value: { ...manuscript.payload, ownerDecisionRef: record.id }, parentId: manuscript.id, inputs: [record.id, delta.id] });
      const nextVersion = db.one('SELECT coalesce(max(version),0)+1 AS next FROM narrative_state WHERE project=? AND chapter=?',
        row.project, row.data.task.targetChapter).next;
      db.run('INSERT INTO narrative_state VALUES (?,?,?,?,?,?)', row.project, row.data.task.targetChapter, nextVersion, row.id, approved.id, delta.id);
      send(row, 'STATUS_UPDATE', { code: 'APPROVED', artifactRef: approved.id });
      const approvedWorkflow = db.save(row, 'APPROVED', { ...row.data, approvedArtifact: approved.id });
      send(approvedWorkflow, 'STATUS_UPDATE', { code: 'COMPLETED', artifactRef: approved.id });
      db.save(approvedWorkflow, 'COMPLETED');
    });
    return view(runId, actorKey);
  }

  async function runSimulation(task, options) {
    const id = start(task, options);
    return options.defer ? view(id, options.actorKey) : advance(id, options);
  }

  function getArtifact(id, actor, ref) {
    return db.tx(() => {
      get(id, actor);
      return db.artifact(ref, id);
    });
  }

  return { start, advance, runSimulation, view, list, chapterProgress, failChapterCommand, control, decide, getArtifact };
}
