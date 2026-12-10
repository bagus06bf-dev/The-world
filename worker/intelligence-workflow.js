import { AGENT_STAGE_ACTIONS, assertAgentPermission, evaluateQuality, freezeRecord, IntelligenceError } from './agent-profiles.js';
import { compileContext, normalizeContextTask, selectContextRequirements } from './intelligence-context.js';
import { contentHash } from './intelligence-knowledge.js';

const FINDING_AGENTS = new Set(['AGT-03', 'AGT-04', 'AGT-05']);
export const REVISION_LIMIT = 2;

export function planWorkflow(rawTask) {
  const task = normalizeContextTask(rawTask);
  if (task.contextMode === 'QUICK_ASSIST') {
    if (!['AGT-02', 'AGT-04'].includes(task.quickAgent)) {
      throw new IntelligenceError('QUICK_AGENT_INVALID', 'Quick Assist memerlukan Author atau Editor.', 400);
    }
    return freezeRecord({
      stages: [task.quickAgent, ...(task.material ? ['AGT-03'] : [])],
      humanStage: 'HUMAN_REVIEW', requirements: selectContextRequirements(task), revisionLimit: REVISION_LIMIT
    });
  }
  assertAgentPermission('AGT-01', 'PLAN');
  assertAgentPermission('AGT-01', 'DELEGATE');
  return freezeRecord({
    stages: ['AGT-01', 'AGT-02', 'AGT-03', ...(task.contextMode === 'FULL_PRODUCTION' ? ['AGT-04', 'AGT-05'] : [])],
    humanStage: task.contextMode === 'FULL_PRODUCTION' ? 'HUMAN_APPROVAL' : 'HUMAN_REVIEW',
    requirements: selectContextRequirements(task), revisionLimit: REVISION_LIMIT
  });
}

function makeHandoff(pkg, artifact, findings, stageId) {
  const readable = new Set(pkg.retrievedSources.filter((source) => source.scope !== 'AUDIT_ONLY').map((source) => source.knowledgeId));
  return freezeRecord({
    schemaVersion: '1.0', taskId: pkg.taskId, snapshotId: pkg.sourceSnapshot.id, snapshotRevision: pkg.sourceSnapshot.revision,
    toAgentId: pkg.agentId, priorStageId: stageId,
    artifact: artifact ? { ...artifact, claims: artifact.claims.filter((claim) => readable.has(claim.evidenceId)),
      evidenceIds: (artifact.evidenceIds ?? []).filter((id) => readable.has(id)) } : null,
    findingReferences: findings.map((finding) => ({
      id: finding.id, domain: finding.domain, status: finding.status,
      evidenceIds: finding.evidenceIds.filter((id) => readable.has(id))
    }))
  });
}

export function validateArtifactClaims(artifact, evidencePackage) {
  const evidence = new Map(evidencePackage.retrievedSources.map((item) => [item.knowledgeId, item]));
  const failures = [];
  for (const claim of artifact?.claims ?? []) {
    const ref = evidence.get(claim.evidenceId);
    const isFactualEvidence = ref &&
      (ref.authorityStatus === 'LOCKED_CANON' && ['canon', 'character', 'timeline'].includes(ref.domain) ||
       ref.authorityStatus === 'APPROVED_NARRATIVE' && ref.domain === 'narrative') &&
      (claim.domain == null || claim.domain === ref.domain) &&
      (ref.scope !== 'FIRST_LIFE' || claim.scope === 'FIRST_LIFE' || ref.flkrTimelineAccuracy === 'CORROBORATED_CURRENT') &&
      (claim.factKey == null || claim.factKey === ref.fact?.key && Object.is(claim.value, ref.fact.value));
    if (!isFactualEvidence || ['AUDIT_ONLY', 'PLANNING_ONLY'].includes(ref.scope) || ref.flkrKind === 'CATEGORY_ONLY') {
      failures.push({ code: 'ARTIFACT_CLAIM_UNSUPPORTED', domain: 'canon', material: true,
        message: 'Klaim artifact belum terverifikasi atau berada di luar batas POV.',
        evidenceIds: ref ? [ref.knowledgeId] : evidencePackage.chapterInstructions
          .filter((unit) => unit.knowledge_type === 'CHAPTER_CARD' && unit.chapter === evidencePackage.targetChapter)
          .map((unit) => unit.knowledge_id)
      });
    }
  }
  return failures;
}

function createFinding(pkg, stageId, index, attrs) {
  assertAgentPermission(pkg.agentId, 'ISSUE_FINDING');
  const sources = new Map(pkg.retrievedSources.map((source) => [source.knowledgeId, source]));
  const refs = [...new Set(attrs.evidenceIds)].map((id) => sources.get(id));
  if (refs.some((source) => !source) || ((attrs.material || attrs.domain === 'canon') && !refs.length)) {
    throw new IntelligenceError('FINDING_PROVENANCE_REQUIRED', 'Temuan material memerlukan referensi sumber dari snapshot stage.');
  }
  return freezeRecord({
    id: stageId + ':finding:' + index, agentId: pkg.agentId, status: 'OPEN',
    executionMode: 'SIMULATION', stageId, snapshotId: pkg.sourceSnapshot.id, ...attrs,
    evidence: refs.map(({ sourceId, sourceVersion, anchor, hash }) => ({ sourceId, sourceVersion, anchor, hash }))
  });
}

function recordFindings(pkg, stageId, execution, artifact, firstDraft, priorFindings) {
  if (!FINDING_AGENTS.has(pkg.agentId)) return [];
  const cardEvidence = pkg.chapterInstructions.filter((unit) => unit.knowledge_type === 'CHAPTER_CARD' &&
    unit.chapter === pkg.targetChapter).map((unit) => unit.knowledge_id);
  const candidates = (execution.findings ?? []).filter((finding) => finding.severity !== 'ok').map((finding) => ({
    code: finding.code, message: finding.message, domain: 'editorial', material: false, evidenceIds: cardEvidence
  }));
  if (pkg.agentId !== 'AGT-04') {
    candidates.push(...validateArtifactClaims(artifact, pkg));
    candidates.push({
      code: 'CANON_EVIDENCE_CHECKED', domain: 'canon', material: false,
      message: 'Klasifikasi sumber, batas waktu dan bukti POV diperiksa pada paket stage.',
      evidenceIds: pkg.mandatoryRules.filter((id) => pkg.canonEvidence.some((unit) => unit.knowledge_id === id))
    });
  }
  if (pkg.agentId === 'AGT-05') {
    const originalClaims = new Set(firstDraft?.claims.map((claim) => claim.evidenceId));
    const newClaims = (artifact?.claims ?? []).filter((claim) => !originalClaims.has(claim.evidenceId));
    if (newClaims.length) candidates.push({
      code: 'CANON_REGRESSION', domain: 'canon', material: true, evidenceIds: cardEvidence,
      message: 'Revisi editorial memperkenalkan klaim fakta baru. Kirim kembali untuk pemeriksaan Project Owner.'
    });
    for (const finding of priorFindings.filter((item) => item.status === 'RESOLVED')) {
      const verified = !candidates.some((candidate) => candidate.code === finding.code && candidate.material);
      if (!verified) candidates.push({
        code: 'FINDING_REGRESSION', domain: 'canon', material: true, evidenceIds: cardEvidence,
        message: 'Temuan ' + finding.id + ' muncul kembali setelah revisi.'
      });
    }
    candidates.push({ code: 'INDEPENDENT_REVISION_CHECK', domain: 'editorial', material: false,
      message: 'Auditor memeriksa artifact terbaru dan perubahan klaim secara independen.', evidenceIds: cardEvidence });
  }
  return candidates.map((attrs, index) => createFinding(pkg, stageId, index + 1, attrs));
}

function validateStageOutput(execution) {
  if (execution.executionMode !== 'SIMULATION' || execution.actualPaidUsd !== 0 ||
      typeof execution.summary !== 'string' || !Array.isArray(execution.findings) ||
      (execution.proposedText != null && typeof execution.proposedText !== 'string')) {
    throw new IntelligenceError('STAGE_OUTPUT_INVALID', 'Output stage tidak memenuhi kontrak simulasi.');
  }
}

function assertHumanDecision(actor, action, run) {
  if (actor?.type === 'AGENT') assertAgentPermission(actor.agentId, action);
  if (actor?.type !== 'PROJECT_OWNER' || !actor.id || actor.id !== run.actorKey) {
    throw new IntelligenceError('OWNER_APPROVAL_REQUIRED', 'Keputusan memerlukan Project Owner asli.', 403);
  }
}

export function createIntelligenceWorkflow({ store, service, env = {}, loadDraft = async () => null }) {
  const records = new Map();
  const inFlight = new Set();

  function remember(run) {
    const result = freezeRecord(run);
    records.set(run.id, result);
    if (records.size > 64) records.delete(records.keys().next().value);
    return result;
  }

  async function runSimulation(rawTask, { actorKey, workspace = {}, budgetByAgent = {} }) {
    if (inFlight.has(actorKey)) throw new IntelligenceError('WORKFLOW_ALREADY_RUNNING', 'Tunggu workflow aktif.', 409);
    inFlight.add(actorKey);
    try {
      const task = normalizeContextTask(rawTask);
      const plan = planWorkflow(rawTask);
      if (task.projectId !== store.projectId) throw new IntelligenceError('PROJECT_SCOPE_MISMATCH', 'Proyek tidak diizinkan.', 403);
      const snapshot = store.getActive();
      if (snapshot?.kind !== 'SYNTHETIC') throw new IntelligenceError('INTELLIGENCE_PRIVATE_SOURCE_BLOCKED', 'Workflow ini memerlukan snapshot sintetis.', 403);
      const config = await service.beginIntelligenceSimulation({ actorKey, workspace, env });
      const run = {
        schemaVersion: '1.0', id: crypto.randomUUID(), actorKey, task, snapshotId: snapshot.id, snapshotRevision: snapshot.revision,
        status: 'RUNNING', executionMode: 'SIMULATION', actualPaidUsd: 0, plan, stages: [], artifacts: [], findings: [],
        revision: 0, approval: null, block: null, quality: null
      };
      let artifact = null;
      let firstDraft = null;
      let currentStage = null;
      const stageBudget = (id) => budgetByAgent[id] ?? {};
      try {
        const initial = await loadDraft(task);
        if (initial) {
          if (initial.status === 'APPROVED') throw new IntelligenceError('APPROVED_MANUSCRIPT_PROTECTED', 'Manuscript disahkan tidak dapat ditimpa.');
          artifact = freezeRecord({
            ...initial, status: 'PROPOSED', executionMode: 'SIMULATION', version: 0,
            claims: initial.claims ?? [], snapshotId: snapshot.id, snapshotRevision: snapshot.revision,
            contentHash: await contentHash({ text: initial.text, claims: initial.claims ?? [] })
          });
          run.artifacts.push(artifact);
        }
        if (!task.material && !artifact?.text?.trim()) {
          throw new IntelligenceError('QUICK_ASSIST_DRAFT_MISSING', 'Perubahan lokal memerlukan draf sintetis yang tersedia.');
        }
        let stages = plan.stages;
        while (true) {
          const pending = [];
          for (const agentId of stages) {
            store.assertCurrent(snapshot);
            const action = run.revision && agentId === 'AGT-02' ? 'REVISE_OWN_DRAFT' : AGENT_STAGE_ACTIONS[agentId][0];
            assertAgentPermission(agentId, action);
            currentStage = { id: run.id + ':stage:' + (run.stages.length + 1), agentId, action,
              revision: run.revision, status: 'RUNNING', snapshotId: snapshot.id, snapshotRevision: snapshot.revision };
            run.stages.push(currentStage);
            const stageHandoff = (data) => makeHandoff(data, artifact, run.findings, run.stages.at(-2)?.id ?? null);
            const pkg = await compileContext(store, rawTask, agentId, {
              snapshot, budget: stageBudget(agentId), handoffForBudget: stageHandoff
            });
            currentStage.context = pkg;
            if (pkg.validationStatus !== 'PASS') {
              const failed = pkg.validationFindings.filter((item) => item.status === 'FAIL');
              throw new IntelligenceError(failed.some((item) => item.id === 'CVG-10') ? 'MATERIAL_SOURCE_CONFLICT' :
                'CONTEXT_VALIDATION_BLOCKED', failed.map((item) => item.id + ' ' + item.reason).join(' '));
            }
            if (agentId === 'AGT-01') {
              Object.assign(currentStage, { status: 'COMPLETED', executionMode: 'DETERMINISTIC', plan,
                summary: 'Director memilih urutan agent dan kebutuhan konteks dari cakupan tugas.',
                findingReferences: [], artifactVersion: artifact?.version ?? null, evaluation: null });
              continue;
            }
            const handoff = stageHandoff(pkg);
            currentStage.handoff = handoff;
            const execution = await service.runIntelligenceSimulationStage({
              agentId, action, contextPackage: pkg, store, taskId: task.taskId, handoff, config, env
            });
            store.assertCurrent(snapshot);
            validateStageOutput(execution);
            if (execution.proposedText !== null && execution.proposedText !== undefined && execution.proposedText !== artifact?.text) {
              if (!['AGT-02', 'AGT-04'].includes(agentId)) {
                throw new IntelligenceError('AGENT_ARTIFACT_FORBIDDEN', 'Agent pemeriksa tidak boleh mengubah draf.', 403);
              }
              if (action === 'REVISE_OWN_DRAFT' && !firstDraft) {
                throw new IntelligenceError('DRAFT_OWNERSHIP_REQUIRED', 'Author hanya dapat merevisi usulannya sendiri.', 403);
              }
              const claims = artifact?.claims ?? [];
              artifact = freezeRecord({
                id: run.id + ':artifact:' + (run.artifacts.length + 1), version: run.artifacts.length + 1,
                parentId: artifact?.id ?? null, agentId, stageId: currentStage.id, kind: 'DRAFT_PROPOSAL',
                text: execution.proposedText, claims, status: 'PROPOSED', executionMode: 'SIMULATION',
                snapshotId: snapshot.id, snapshotRevision: snapshot.revision,
                contentHash: await contentHash({ text: execution.proposedText, claims }),
                evidenceIds: pkg.retrievedSources.filter((source) => source.scope !== 'AUDIT_ONLY').map((source) => source.knowledgeId)
              });
              if (agentId === 'AGT-02') firstDraft ??= artifact;
              run.artifacts.push(artifact);
            }
            const findings = recordFindings(pkg, currentStage.id, execution, artifact, firstDraft, run.findings);
            pending.push(...findings.filter((finding) => finding.material));
            run.findings.push(...findings);
            if (agentId === 'AGT-03' || agentId === 'AGT-05') {
              const detected = new Set(findings.filter((item) => item.material).map((item) => item.code));
              run.findings = run.findings.map((finding) => finding.agentId === agentId && finding.stageId !== currentStage.id &&
                finding.material && !detected.has(finding.code) && finding.status === 'OPEN'
                ? { ...finding, status: 'RESOLVED', resolvedByStageId: currentStage.id } : finding);
            }
            const evaluation = agentId === 'AGT-05' ? evaluateQuality({ findings, simulation: true }) : null;
            Object.assign(currentStage, { status: pending.length ? 'NEEDS_REVISION' : 'COMPLETED',
              executionMode: execution.executionMode, model: execution.model, usage: execution.usage,
              summary: execution.summary, artifactVersion: artifact?.version ?? null,
              findingReferences: findings.map((finding) => finding.id), evaluation });
            if (pending.length) break;
          }

          const unresolved = run.findings.some((finding) => finding.material && finding.status === 'OPEN');
          if (!pending.length && !unresolved) break;
          assertAgentPermission('AGT-01', 'ESCALATE');
          const canRevise = Boolean(firstDraft) && run.revision < plan.revisionLimit;
          if (!canRevise) {
            run.status = 'HUMAN_DECISION_REQUIRED';
            run.block = { code: 'UNRESOLVED_FINDINGS', reason: 'Temuan belum terselesaikan dan memerlukan keputusan Project Owner.' };
            break;
          }
          assertAgentPermission('AGT-01', 'REQUEST_REVISION');
          // Resume from the Author's artifact. Audit-only findings are handed forward by reference.
          artifact = firstDraft;
          run.revision++;
          stages = ['AGT-02', 'AGT-03', ...plan.stages.filter((agent) => ['AGT-04', 'AGT-05'].includes(agent))];
        }
        if (run.status === 'RUNNING') {
          store.assertCurrent(snapshot);
          run.status = 'AWAITING_' + plan.humanStage;
          run.approval = { required: true, mode: plan.humanStage, artifactVersion: artifact?.version ?? null,
            artifactHash: artifact?.contentHash ?? null };
        }
      } catch (error) {
        if (!error.code) throw error;
        run.status = 'BLOCKED';
        run.block = { code: error.code, reason: error.message };
        if (currentStage) currentStage.status = 'BLOCKED';
      }
      run.quality = evaluateQuality({ findings: run.findings, simulation: true,
        humanDecision: run.status === 'HUMAN_DECISION_REQUIRED' });
      if (run.status === 'BLOCKED') run.quality.verdict = 'BLOCKED';
      return remember(run);
    } finally {
      inFlight.delete(actorKey);
    }
  }

  function decide({ runId, actor, decision, artifactVersion, artifactHash }) {
    const run = records.get(runId);
    if (!run) throw new IntelligenceError('WORKFLOW_NOT_FOUND', 'Workflow lokal tidak ditemukan.', 404);
    assertHumanDecision(actor, 'APPROVE_MANUSCRIPT', run);
    if (!['ACCEPT_SIMULATION_REVIEW', 'REJECT'].includes(decision)) {
      throw new IntelligenceError('SIMULATION_APPROVAL_ONLY', 'Review simulasi tidak mengesahkan manuscript atau canon.', 403);
    }
    if (!['AWAITING_HUMAN_APPROVAL', 'AWAITING_HUMAN_REVIEW'].includes(run.status)) {
      throw new IntelligenceError('WORKFLOW_NOT_AWAITING_APPROVAL', 'Workflow tidak menunggu keputusan.', 409);
    }
    if (artifactVersion !== run.approval.artifactVersion || artifactHash !== run.approval.artifactHash) {
      throw new IntelligenceError('ARTIFACT_VERSION_MISMATCH', 'Artifact berubah sejak review.', 409);
    }
    const snapshot = store.getActive();
    if (snapshot?.id !== run.snapshotId || snapshot.revision !== run.snapshotRevision) {
      throw new IntelligenceError('SNAPSHOT_CHANGED', 'Snapshot berubah sebelum review. Jalankan kompilasi ulang.', 409);
    }
    return remember({ ...run, status: decision === 'REJECT' ? 'REJECTED' : 'SIMULATION_REVIEW_RECORDED',
      approval: { ...run.approval, required: false, decision, decidedBy: actor.id, decidedAt: new Date().toISOString() } });
  }

  return Object.freeze({ runSimulation, decide });
}
