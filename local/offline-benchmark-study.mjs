import { randomUUID } from 'node:crypto';
import { sha256, openIntelligenceStore } from './intelligence-store.mjs';
import { createCollaborationRuntime } from './collaboration-runtime.mjs';
import { assessClaims, simulationModel } from './specialized-agents.mjs';
import { createNarrativeCoverage, validateNarrativeCoverage } from './intelligence-narrative-coverage.mjs';
import { rankSimulationModels } from './intelligence-model-ranking.mjs';
import { createAiAgentService } from '../worker/ai-orchestrator.js';
import { createSyntheticKnowledgeStore } from '../worker/intelligence-fixtures.js';
import { benchmarkMockBehavior } from '../worker/intelligence-benchmark-mock.js';
import { freezeRecord, IntelligenceError } from '../worker/agent-profiles.js';

export const OFFICIAL_STUDY_ARMS = freezeRecord(['SINGLE_AGENT', 'SAME_MODEL_TEAM', 'SPECIALIZED_TEAM']);
const variants = freezeRecord(['NORMAL', 'CONTRADICTION', 'REVISION_LIMIT', 'NARRATIVE_OMISSION', 'NARRATIVE_PARTIAL', 'EDITOR_REGRESSION']);
const roles = ['AGT-02', 'AGT-03', 'AGT-04', 'AGT-05'];
const roleKeys = { 'AGT-02': 'author', 'AGT-03': 'guardian', 'AGT-04': 'editor', 'AGT-05': 'auditor' };

function syntheticRouting(arm) {
  const now = Date.now();
  if (arm === 'SINGLE_AGENT') return { 'AGT-02': 'synthetic-shared' };
  if (arm === 'SAME_MODEL_TEAM') return Object.fromEntries(roles.map((role) => [role, 'synthetic-shared']));
  const candidates = roles.map((role) => ({ ...simulationModel(now), id: 'synthetic-specialist-' + role,
    rankingMetrics: { provenance: 'SYNTHETIC', qualityByRole: { [role]: 95 }, reliabilityPercent: 95,
      comparableCostUsd: 0, latencyMs: 10, availabilityPercent: 100 } }));
  return Object.fromEntries(roles.map((role) => [role, rankSimulationModels(role, candidates, now)[0].candidate.id]));
}

function assertArmProfiles(arm, profiles) {
  const expectedRoles = arm === 'SINGLE_AGENT' ? ['AGT-02'] : roles;
  const size = new Set(Object.values(profiles)).size;
  if (Object.keys(profiles).length !== expectedRoles.length ||
      (arm === 'SPECIALIZED_TEAM' ? size !== expectedRoles.length : size !== 1)) {
    throw new IntelligenceError('BENCHMARK_MOCK_PROFILE_INVALID', 'Pemetaan profil berbeda dari definisi arm.');
  }
  for (const role of expectedRoles) benchmarkMockBehavior(profiles[role], roleKeys[role]);
}

export function assertComparableStudyContract(reference, candidate) {
  const { hash, ...config } = candidate ?? {};
  if (hash !== reference.hash || sha256(JSON.stringify(config)) !== reference.hash) {
    throw new IntelligenceError('BENCHMARK_STUDY_NOT_COMPARABLE', 'Konfigurasi arm harus memiliki tujuan, snapshot, batas dan target yang sama.');
  }
}

async function executeArm(knowledge, contract, arm, routing) {
  const db = openIntelligenceStore(':memory:');
  const simulatedDispatches = [];
  const service = createAiAgentService({ offlineStudyMock: { profilesByRole: routing, variant: contract.variant } });
  let calls = 0;
  let estimatedInputTokens = 0;
  let estimatedOutputTokens = 0;
  const runtime = createCollaborationRuntime({ db, knowledge, benchmarkStudy: true, service: { ...service, async runIntelligenceSimulationStage(args) {
    const inputEstimate = Math.ceil(JSON.stringify([args.contextPackage, args.handoff]).length / 4);
    const output = await service.runIntelligenceSimulationStage(args);
    const receipt = output.benchmarkProfile;
    if (receipt?.simulationProfile !== routing[args.agentId] ||
        receipt.behavior !== benchmarkMockBehavior(routing[args.agentId], roleKeys[args.agentId])) {
      throw new IntelligenceError('BENCHMARK_MOCK_PROFILE_INVALID', 'Adapter tidak menjalankan profil yang dipilih.');
    }
    const outputEstimate = Math.ceil(JSON.stringify(output).length / 4);
    calls += 1;
    simulatedDispatches.push({ taskId: args.taskId, agent: args.agentId, profile: receipt.simulationProfile,
      behavior: receipt.behavior, observedEdit: args.agentId === 'AGT-04' ? receipt.observedEdit : null,
      outputHash: sha256(JSON.stringify(output)), contextHash: sha256(JSON.stringify(args.contextPackage)),
      snapshot: args.contextPackage.sourceSnapshot.id, estimatedInputTokens: inputEstimate,
      estimatedOutputTokens: outputEstimate, actualPaidUsd: output.actualPaidUsd });
    estimatedInputTokens += inputEstimate;
    estimatedOutputTokens += outputEstimate;
    return output;
  } } });
  const started = performance.now();
  try {
    const single = arm === 'SINGLE_AGENT';
    const actorKey = 'offline-collective-study';
    const runTrial = (variant, source) => runtime.runSimulation({
      taskId: randomUUID(), projectId: knowledge.projectId, targetChapter: contract.chapter,
      contextMode: 'FULL_PRODUCTION', operation: 'NEW_CHAPTER',
      ...(source ? { generationMode: 'TARGETED_REVISION', sourceWorkflowId: source.id, revisionBase: {
        id: source.artifacts.at(-1).id, version: source.artifacts.at(-1).version, hash: source.artifacts.at(-1).contentHash
      } } : {})
    }, { actorKey, variant, ...(single ? { limit: 2 } : {}) });
    let run = await runTrial(contract.variant);
    const selfReviewHistory = [];
    if (single) {
      for (let round = 0; round <= contract.revisionsAllowed; round += 1) {
        const current = run.artifacts.at(-1);
        const scope = run.stages.find(({ agentId }) => agentId === 'AGT-02')?.context;
        if (!current || !scope) break;
        // This is an Author-only structural self-check. The separate final
        // verifier below is run after every arm has finished its own work.
        const discrepancies = assessClaims(current, scope).filter(({ severity }) => ['CRITICAL', 'MAJOR'].includes(severity));
        selfReviewHistory.push({ workflowId: run.id, artifactId: current.id, artifactHash: current.contentHash,
          parentId: current.parentId, inputOrigin: run.artifacts[0].origin ?? null,
          discrepancies: [...new Set(discrepancies.map(({ code }) => code))] });
        if (!discrepancies.length || round === contract.revisionsAllowed) break;
        run = await runTrial(contract.variant === 'CONTRADICTION' ? 'NORMAL' : contract.variant, run);
      }
    }
    const draft = run.artifacts.at(-1);
    const artifact = draft && runtime.getArtifact(run.id, 'offline-collective-study', draft.id);
    const blueprintId = run.registry.find(({ kind }) => kind === 'CHAPTER_BLUEPRINT')?.id;
    const blueprint = runtime.getArtifact(run.id, 'offline-collective-study', blueprintId);
    const authorContext = run.stages.find(({ agentId }) => agentId === 'AGT-02')?.context;
    const verifier = { actor: 'AGT-05', taskId: run.id + '/independent-study-control' };
    const report = createNarrativeCoverage(blueprint, artifact, verifier);
    const coverage = validateNarrativeCoverage({ blueprint, manuscript: artifact, report, verifier });
    const findings = artifact && authorContext ? assessClaims(artifact.payload, authorContext) : [];
    const material = findings.filter(({ severity }) => ['CRITICAL', 'MAJOR'].includes(severity));
    const handoffs = run.tasks.filter(({ state, contract: task }) => state === 'DONE' && task.outputArtifactRef)
      .map(({ id, agent, contract: task }) => ({ taskId: id, agent, artifactId: task.outputArtifactRef,
        inputs: task.inputArtifactRefs, simulatedProfile: routing[agent] ?? null }));
    const availableIds = new Set(run.registry.map(({ id }) => id));
    const handoffIntegrity = handoffs.every(({ artifactId, inputs }) => availableIds.has(artifactId) &&
      (inputs ?? []).every((id) => availableIds.has(id)));
    return {
      arm, workflowId: run.id, experimentHash: contract.hash, snapshot: run.snapshotId, execution: 'SYNTHETIC_SIMULATION',
      taskProfiles: routing, simulatedDispatches, adapter: 'demo-mock-local', status: run.status, handoffs, handoffIntegrity,
      artifact: artifact ? { id: artifact.id, version: artifact.version, hash: artifact.hash } : null,
      contextConsistency: run.snapshotId === contract.snapshot && run.stages.every(({ context }) => !context || context.sourceSnapshot.id === contract.snapshot),
      selfReview: single ? { report: artifact?.payload.selfReview ?? null, history: selfReviewHistory } : null,
      independentEvaluation: { assessor: 'INDEPENDENT_DETERMINISTIC_CONTROL', artifact: draft ?
        { id: draft.id, version: draft.version, hash: draft.contentHash } : null,
        snapshot: run.snapshotId, experimentHash: contract.hash, canonFindings: material.map(({ code, severity }) => ({ code, severity })), narrativeIssues: coverage.issues,
        verdict: !artifact || material.length || !handoffIntegrity || !coverage.pass ? 'SYNTHETIC_CHECKS_FAILED' : 'SYNTHETIC_CHECKS_PASSED',
        humanLiteraryScore: null },
      lineage: run.artifacts.map(({ id, version, contentHash, parentId, origin }) => ({ id, version, hash: contentHash, parentId,
        origin: origin ?? null })),
      revisionEvidence: single ? selfReviewHistory : run.verifications.map((row) => ({ ...row })),
      revision: { rounds: single ? Math.max(0, selfReviewHistory.length - 1) : run.revision,
        resolved: single ? (selfReviewHistory[0]?.discrepancies ?? []).filter((code) =>
          !selfReviewHistory.at(-1)?.discrepancies.includes(code)).length : run.findings.filter(({ status }) => status === 'RESOLVED').length,
        unresolvedCritical: single ? material.filter(({ severity }) => severity === 'CRITICAL').length :
          run.findings.filter(({ status, severity }) => status !== 'RESOLVED' && severity === 'CRITICAL').length },
      calls, estimatedInputTokens, estimatedOutputTokens, latencyMs: Math.round(performance.now() - started),
      estimatedPaidUsd: 0, actualPaidUsd: run.actualPaidUsd, humanInterventions: 0, productionQualified: false
    };
  } finally {
    db.close();
  }
}

export async function compareCollectiveFixture(fixture, { profilesByArm = {}, contractsByArm = {} } = {}) {
  const index = Number(fixture?.fixtureId?.match(/^DS-08-case-0([1-6])$/)?.[1]) - 1;
  const variant = variants[index];
  if (fixture?.dataset !== 'DS-08' || fixture.sensitivity !== 'SYNTHETIC' || !variant) {
    throw new IntelligenceError('BENCHMARK_STUDY_FIXTURE', 'Gunakan fixture kolektif sintetis dari dataset aktif.');
  }
  const knowledge = await createSyntheticKnowledgeStore();
  const objective = { fixtureId: fixture.fixtureId, chapter: 'N001', snapshot: knowledge.getActive().id,
    variant, targetWords: [3000, 5000], executionLength: 'ABBREVIATED_SIMULATION', revisionsAllowed: 2, maxActualUsd: 0,
    taskContext: { contextMode: 'FULL_PRODUCTION', operation: 'NEW_CHAPTER', retrieval: 'ROLE_SCOPED_SAME_SNAPSHOT' },
    constraints: ['same source snapshot', 'same locked canon', 'same evidence rules', 'owner approval excluded'] };
  const contract = { ...objective, hash: sha256(JSON.stringify(objective)) };
  const profiles = OFFICIAL_STUDY_ARMS.map((arm) => {
    assertComparableStudyContract(contract, contractsByArm[arm] ?? contract);
    const routing = profilesByArm[arm] ?? syntheticRouting(arm);
    assertArmProfiles(arm, routing);
    return { arm, routing };
  });
  const results = [];
  for (const { arm, routing } of profiles) results.push(await executeArm(knowledge, contract, arm, routing));
  return { contract, results, qualification: 'NOT_YET_VALIDATED', actualPaidUsd: 0,
    limitations: ['DETERMINISTIC_PROFILES_EXECUTED_BY_DEMO_ADAPTER', 'AUTHOR_SELF_REVIEW_REPORT_CONTAINS_STRUCTURAL_CHECKS_ONLY',
      'SINGLE_AGENT_REVISIONS_USE_ISOLATED_LINKED_AUTHOR_SESSIONS', 'NO_REAL_MODEL_SUPERIORITY_OR_LITERARY_JUDGMENT'] };
}
