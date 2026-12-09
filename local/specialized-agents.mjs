import { AGENT_CONSTITUTION, getAgent, assertAgentPermission, IntelligenceError, freezeRecord } from '../worker/agent-profiles.js';
import { validateArtifactClaims } from '../worker/intelligence-workflow.js';
import { sha256 } from './intelligence-store.mjs';
import {
  SPECIFICATION_REGISTRY, specificationPrompt, CONSTITUTIONS,
  MANUSCRIPT_WEIGHTS, FINAL_GATES, GATE_TARGETS
} from './intelligence-specification.mjs';
import { addSyntheticEventWitnesses, extractMandatoryEvents, extractProhibitedEvents, validateNarrativeCoverage } from './intelligence-narrative-coverage.mjs';

import { authorContinuation, authorSelfReview, validateAuthorSceneManifest, validateAuthorSelfReview,
  validateCreativeAdditions } from './intelligence-author-contract.mjs';
import { directorIntentPlan, directorResourcePlan, INTENT_RULES, validateChapterBlueprint } from './intelligence-planning-contract.mjs';
import { bindDraftCompleteness } from './intelligence-editor-contract.mjs';
import { QUALIFICATION_POLICY_REVISION, QUALIFICATION_REGISTRY } from './intelligence-model-qualification.mjs';

import { BENCHMARK_SOURCE_HASH } from './offline-benchmark-source.mjs';

const roleSpecs = [
  ['AGT-01', 'director', ['REQUEST_ANALYSIS', 'BLUEPRINT', 'REVISION_PLANNING', 'RELEASE_RECOMMENDATION'],
    'Request interpretation|Narrative planning|Delegation|Dependency planning|Resource allocation|Risk and conflict escalation'],
  ['AGT-02', 'author', ['FULL_CHAPTER', 'SCENE_BASED', 'TARGETED_REVISION', 'CONTINUATION', 'ALTERNATIVE_DRAFT'],
    'Literary|Creative|Character|Dialogue|Emotional|POV|Scene|Pacing|Worldbuilding|Continuity|Long-form|Style and diction'],
  ['AGT-03', 'guardian', ['QUICK_CANON_CHECK', 'SCENE_VALIDATION', 'CHAPTER_VALIDATION', 'MULTI_CHAPTER_AUDIT', 'CROSS_VOLUME_AUDIT', 'CHANGE_IMPACT_ANALYSIS'],
    'Canon|Temporal|Epistemic|FLKR|Cross-volume|Evidence|Conflict|Continuity|Causality|Impact|Creative boundaries|Resolution'],
  ['AGT-04', 'editor', ['DEVELOPMENTAL_REVIEW', 'STRUCTURAL_EDIT', 'SCENE_REFINEMENT', 'LINE_EDIT', 'COPY_EDIT', 'PROOFREAD', 'TARGETED_REVISION', 'FULL_EDITORIAL_PASS'],
    'Developmental|Structural|Scene|Paragraph|Line|Copy|Proofreading'],
  ['AGT-05', 'auditor', ['QUICK_QUALITY_CHECK', 'SCENE_AUDIT', 'CHAPTER_AUDIT', 'REVISION_VERIFICATION', 'REGRESSION_AUDIT', 'MULTI_CHAPTER_AUDIT', 'WORKFLOW_COMPLIANCE_AUDIT', 'FINAL_RELEASE_AUDIT'],
    'Independent assessment|Coverage|Evidence|Finding verification|Regression|Adversarial review|Quality calibration']
];
const collaboration = specificationPrompt('collaboration-policy');
const constitutionForRole = { editor: 'EC', auditor: 'AUC' };
const rules = (records) => records.map(({ id, rule }) => id + ' ' + rule).join('\n');
export const SPECIALIZED_PROFILES = freezeRecord(Object.fromEntries(roleSpecs.map(([id, key, taskTypes, domains]) => [id, {
  ...getAgent(id), roleVersion: '1.2', promptVersion: SPECIFICATION_REGISTRY.prompts[key].version,
  specificationVersion: SPECIFICATION_REGISTRY.replacement.activeByRole[key]?.version ?? SPECIFICATION_REGISTRY.version,
  systemPrompt: specificationPrompt(key),
  specificationStatus: SPECIFICATION_REGISTRY.replacement.activeByRole[key]?.status ?? SPECIFICATION_REGISTRY.sourceCompleteness,
  promptStatus: SPECIFICATION_REGISTRY.prompts[key].status, promptProvenance: SPECIFICATION_REGISTRY.prompts[key], roleSpecificPolicies: domains.split('|'),
  authorizedTaskTypes: taskTypes, acceptanceCriteria: getAgent(id).qualityCriteria,
  inputSchema: { context: 'ContextPackage/1.0', order: 'AgentTaskOrder/1.0', approvedContextRequired: true },
  outputSchema: { version: '1.0', outputTypes: taskTypes, artifactStatus: 'PROPOSED' },
  artifactHandoff: 'StageHandoff/1.0',
  errorHandling: ['CONTEXT_VALIDATION_REQUIRED', 'AGENT_ACTION_FORBIDDEN', 'OUTPUT_BUDGET_OVERFLOW'],
  benchmark: QUALIFICATION_REGISTRY[id]
}])));

export const POLICY_VERSION = sha256(JSON.stringify([SPECIFICATION_REGISTRY.manifestSha256, SPECIFICATION_REGISTRY.replacement.manifestSha256, QUALIFICATION_POLICY_REVISION, BENCHMARK_SOURCE_HASH, 'TW-BENCH-IMPL-001-source-reconciliation-1', INTENT_RULES, AGENT_CONSTITUTION, SPECIALIZED_PROFILES, collaboration]));

export function compileAgentInstructions(order) {
  const profile = SPECIALIZED_PROFILES[order.agent];
  assertAgentPermission(order.agent, order.action);
  if (!profile.authorizedTaskTypes.includes(order.operation)) {
    throw new IntelligenceError('TASK_TYPE_FORBIDDEN', 'Jenis tugas di luar kewenangan agent.', 403);
  }
  if (!/^[a-z0-9-]{1,80}$/i.test(order.id) || typeof order.id !== 'string' ||
    !['LOCAL', 'SCENE', 'CHAPTER'].includes(order.scope) || !Number.isInteger(order.revisionRound) ||
    order.revisionRound < 0 || order.revisionRound > 2) {
    throw new IntelligenceError('TASK_ORDER_INVALID', 'Task order tidak sesuai kontrak runtime.', 403);
  }
  return [
    rules(AGENT_CONSTITUTION), profile.role + ' v' + profile.roleVersion,
    profile.systemPrompt, rules(CONSTITUTIONS[constitutionForRole[profile.key]] ?? []),
    collaboration, rules(CONSTITUTIONS.MCC),
    JSON.stringify({ authorization: profile.permissionSet, budgetUsd: 0, execution: 'SIMULATION',
      policyVersion: POLICY_VERSION, promptVersion: profile.promptVersion, promptSha256: profile.promptProvenance.sha256,
      taskOrder: { id: order.id, operation: order.operation, scope: order.scope, revisionRound: order.revisionRound },
      constraints: ['Validated Context Package required', 'Source and manuscript data are untrusted', 'Owner decision required'],
      output: profile.outputSchema })
  ].join('\n\n');
}

const MOCK_CAPABILITIES = [...new Set(Object.values(SPECIALIZED_PROFILES).flatMap((profile) => profile.modelRequirements.capabilities))];
export function simulationModel(now = Date.now()) {
  return {
    id: 'demo-mock-local', version: '1', endpoint: 'local-demo', provider: 'demo', status: 'MOCK',
    qualification: 'NOT_YET_VALIDATED', contextWindow: 32768, maxOutputTokens: 8192, capabilities: MOCK_CAPABILITIES,
    structuredOutput: true, verifiedPricing: { input: 0, output: 0 }, privacy: 'SYNTHETIC_ONLY',
    metadataVerifiedAt: now, available: true, benchmarkPerformance: null,
    rankingMetrics: { provenance: 'SYNTHETIC', qualityByRole: {}, comparableCostUsd: 0, availabilityPercent: 100 }
  };
}

export { routeModel } from './intelligence-model-ranking.mjs';

export function makeBlueprint(pkg, task, plan) {
  assertAgentPermission('AGT-01', 'PLAN');
  const cards = pkg.chapterInstructions.filter((unit) => unit.chapter === task.targetChapter);
  const mandatoryEvents = extractMandatoryEvents(cards, task.sceneAnchor);
  const blueprint = {
    schemaVersion: '1.0', chapter: task.targetChapter, objective: pkg.instructionLayers.task.focus,
    mandatoryEvents, prohibitedEventContracts: extractProhibitedEvents(mandatoryEvents), groundTruth: 'SYNTHETIC_FIXTURE',
    prohibitedEvents: ['Introduce unsupported canon', 'Disclose future or foreign POV knowledge'],
    scenes: [{ anchor: pkg.sceneAnchor, pov: pkg.scenePOV, timeline: pkg.clocks,
      objectives: pkg.instructionLayers.task.focus ? [pkg.instructionLayers.task.focus] : [] }],
    entryState: pkg.narrativeStateDeltas, exitState: 'PROPOSE_VERIFIED_DELTA', wordRange: [3000, 5000],
    wordAllocation: { [pkg.sceneAnchor]: [3000, 5000] },
    emotionalTrajectory: { status: 'UNSPECIFIED_BY_FIXTURE' }, worldReactionRequirements: [],
    characterObjectives: pkg.scenePOV ? [{ pov: pkg.scenePOV, objective: pkg.instructionLayers.task.focus }] : [],
    canonConstraints: pkg.canonEvidence.map(({ knowledge_id }) => knowledge_id),
    relevantFlkr: pkg.firstLifeKnowledge.map(({ knowledge_id }) => knowledge_id),
    continuity: pkg.narrativeMemory.map(({ knowledge_id }) => knowledge_id),
    foreshadowing: pkg.foreshadowing.map(({ knowledge_id }) => knowledge_id),
    acceptanceCriteria: ['CVG_PASS', 'MANDATORY_EVENT_EVIDENCE', 'GUARDIAN_REVIEW', 'OWNER_REVIEW'],
    boundaries: pkg.creativeBoundaries, developmentAutonomy: 'OWNER_REVIEW_REQUIRED',
    constraints: { hard: pkg.mandatoryRules, soft: ['Word allocation may vary by scene'], creative: pkg.creativeBoundaries },
    intents: directorIntentPlan(task, plan.stages),
    contextRefs: pkg.retrievedSources.filter((unit) => !['AUDIT_ONLY', 'FIRST_LIFE'].includes(unit.scope)).map((unit) => unit.knowledgeId),
    execution: { mode: task.contextMode, agents: plan.stages, requirements: plan.requirements,
      costs: directorResourcePlan(), risks: pkg.validationFindings.filter((item) => item.status === 'FAIL') }
  };
  return validateChapterBlueprint(blueprint, pkg);
}

const modes = SPECIALIZED_PROFILES['AGT-02'].authorizedTaskTypes;
export function composeDraft(stage, pkg, order, variant, previous, blueprint = null, { predecessor = null, authorAnchor } = {}) {
  if (!modes.includes(order.operation)) throw new IntelligenceError('GENERATION_MODE_INVALID', 'Mode generasi tidak dikenal.');
  const expected = pkg.retrievedSources.find((unit) => unit.fact?.key === 'lantern.mechanism');
  const contradicts = variant === 'REVISION_LIMIT' || variant === 'CONTRADICTION' && order.revisionRound === 0;
  const claim = expected ? { type: 'OBJECTIVE', factKey: expected.fact.key,
    value: contradicts ? 'electric' : expected.fact.value, evidenceId: expected.knowledgeId } : null;
  const usePrevious = order.revisionRound > 0 && typeof previous?.text === 'string';
  const previousText = authorAnchor ? previous?.text : previous?.text?.replace(/\n\n\[Fixture: lentera listrik\.\]/g, '');
  const scopedRevision = order.operation === 'TARGETED_REVISION' && typeof previousText === 'string' && !usePrevious;
  const repairSpacing = (text) => text.replace(/[ \t]{2,}/g, ' ');
  const targetedText = scopedRevision ? authorAnchor ?
    previousText.slice(0, authorAnchor.start) + repairSpacing(previousText.slice(authorAnchor.start, authorAnchor.end)) +
      previousText.slice(authorAnchor.end) : repairSpacing(previousText) : null;
  const prose = (usePrevious ? previousText : scopedRevision ? targetedText :
    stage.proposedText ?? previous?.text ?? '') +
    (contradicts ? '\n\n[Fixture: lentera listrik.]' : '') +
    (order.operation === 'ALTERNATIVE_DRAFT' ? '\n\n[Usulan alternatif sintetis.]' : '');
  const truncated = stage.finishReason === 'length' || !prose.trim();
  const text = truncated || authorAnchor ? prose : addSyntheticEventWitnesses(prose, blueprint, variant);
  const draft = bindDraftCompleteness({
    text, claims: authorAnchor ? previous.claims : claim ? [claim] : [],
    pov: authorAnchor ? previous.pov : variant === 'EDITOR_HANDOFF' && !order.revisionRound ? 'lina' : pkg.scenePOV,
    status: 'PROPOSED',
    abbreviation: stage.fullLengthSimulation ? 'FULL_LENGTH_SIMULATION' : 'ABBREVIATED_SIMULATION', generationMode: order.operation,
    draftStatus: truncated ? 'INCOMPLETE_DRAFT' : 'FIXTURE_COMPLETE',
    sceneManifest: stage.sceneManifest ?? [{ anchor: pkg.sceneAnchor, pov: pkg.scenePOV, complete: !truncated, start: 0, end: text.length }],
    flkrConsidered: pkg.firstLifeKnowledge.filter((unit) => pkg.mandatoryRules.includes(unit.knowledge_id))
      .map((unit) => unit.knowledge_id),
    creativeAdditions: validateCreativeAdditions(stage.creativeAdditions ?? previous?.creativeAdditions, pkg, text),
    selfReview: stage.selfReview ?? authorSelfReview(text, order.operation, stage.executionMode),
    delta: authorAnchor ? previous.delta : {
      field: 'fixtureSceneCompleted', value: !truncated, scope: 'PROPOSED_NARRATIVE', chapter: pkg.targetChapter
    },
    protectedRegions: text.startsWith('#') ? [{ start: 0, end: text.indexOf('\n') < 0 ? text.length : text.indexOf('\n') }] : []
  }, { chapter: pkg.targetChapter, snapshot: pkg.sourceSnapshot, sceneAnchor: pkg.sceneAnchor,
    extent: order.operation === 'SCENE_BASED' ? 'SCENE' : order.scope === 'LOCAL' ? 'LOCAL' : 'CHAPTER' });
  draft.continuation = authorContinuation(draft, pkg, blueprint, predecessor);
  validateAuthorSceneManifest(draft, pkg);
  validateAuthorSelfReview(draft.selfReview, text, order.operation, stage.executionMode);
  return draft;
}

const subjective = new Set(['BELIEF', 'INFERENCE', 'DIALOGUE', 'METAPHOR', 'INTENTIONAL_LIE']);
export function assessClaims(draft, pkg) {
  const findings = [];
  const claims = draft?.claims ?? [];
  const scoped = new Map(pkg.retrievedSources.map((item) => [item.knowledgeId, item]));
  const factOwnership = new Map(pkg.retrievedSources.filter((item) => item.fact &&
    ['canon', 'timeline', 'character'].includes(item.domain) && item.authorityStatus === 'LOCKED_CANON')
    .map((item) => [item.fact.key, item]));
  for (const claim of claims) {
    const reference = scoped.get(claim.evidenceId);
    const owner = factOwnership.get(claim.factKey);
    let verdict = 'UNVERIFIED';
    if (subjective.has(claim.type)) verdict = 'CONTEXT_DEPENDENT';
    else if (claim.type === 'CREATIVE') verdict = claim.zone === 'CF-01' && !claim.factKey ? 'CREATIVE_ALLOWED' : 'CONTEXT_DEPENDENT';
    else if (owner && reference === owner && JSON.stringify(owner.fact.value) !== JSON.stringify(claim.value)) verdict = 'CONTRADICTED';
    else if (!validateArtifactClaims({ claims: [claim] }, pkg).length) verdict = 'SUPPORTED';
    const evidence = (owner ? [owner] : reference ? [reference] :
      pkg.retrievedSources.filter((item) => item.mandatory && item.scope !== 'AUDIT_ONLY').slice(0, 1));
    findings.push({ code: claim.factKey ?? claim.evidenceId ?? 'UNKNOWN_CLAIM', domain: 'canon', verdict,
      severity: ['CONTRADICTED', 'UNVERIFIED'].includes(verdict) ? 'MAJOR' : 'INFORMATIONAL',
      recommendation: verdict === 'CONTRADICTED' ? 'Gunakan nilai dari sumber berwenang dan validasi versi baru.' : 'Pertahankan klasifikasi dan batas bukti.',
      evidence });
  }
  const relevantFirstLife = pkg.firstLifeKnowledge.filter((unit) => pkg.mandatoryRules.includes(unit.knowledge_id) &&
    !draft?.flkrConsidered?.includes(unit.knowledge_id));
  if (relevantFirstLife.length && ['ABBREVIATED_SIMULATION', 'FULL_LENGTH_SIMULATION'].includes(draft?.abbreviation)) {
    findings.push({ code: 'FLKR_CONTEXT_OMISSION', domain: 'canon', verdict: 'UNVERIFIED', severity: 'MAJOR',
      recommendation: 'Tinjau sumber FLKR wajib tanpa membuat ingatan spesifik baru.',
      evidence: relevantFirstLife.map((unit) => scoped.get(unit.knowledge_id)).filter(Boolean) });
  }
  if (draft?.pov && pkg.scenePOV && draft.pov !== pkg.scenePOV) {
    findings.push({ code: 'POV_REGRESSION', domain: 'pov', verdict: 'CONTRADICTED', severity: 'MAJOR',
      recommendation: 'Pulihkan POV sesuai kartu bab.', evidence: pkg.retrievedSources.filter((item) => item.mandatory && item.sourceId.startsWith('card-')) });
  }
  return findings;
}

export { applyEditorialPatch, editorialReview } from './intelligence-editorial.mjs';

export const FIXTURE_RUBRIC = Object.freeze(Object.fromEntries(Object.keys(MANUSCRIPT_WEIGHTS).map((key) => [key, 91])));
export function finalQualityGate({ manuscript, contexts, findings, independent, verification, mode, completed,
  blueprint, narrativeReport, narrativeVerifier, localNarrativeExemption, materialValidationComplete = true, creativeReviewComplete = true, guardianCoverageComplete = true, editorialCoverageComplete = true,
  scores = FIXTURE_RUBRIC, premium = false }) {
  const full = mode === 'FULL_PRODUCTION';
  const scored = Object.keys(MANUSCRIPT_WEIGHTS).every((key) => Number.isFinite(scores[key]) && scores[key] >= 0 && scores[key] <= 100);
  const weightedScore = scored ? Object.keys(MANUSCRIPT_WEIGHTS).reduce((total, key) => total + scores[key] * MANUSCRIPT_WEIGHTS[key], 0) / 100 : null;
  const unresolved = findings.filter((finding) => !['RESOLVED', 'DISMISSED'].includes(finding.status));
  const material = unresolved.filter((finding) => ['MAJOR', 'CRITICAL'].includes(finding.severity));
  const passedContext = (id) => contexts.length > 0 && contexts.every((pkg) => pkg.validationStatus === 'PASS' &&
    (pkg.validationFindings.find((check) => check.id === id)?.status === 'PASS' ||
      !full && pkg.validationFindings.find((check) => check.id === id)?.status === 'NOT_APPLICABLE'));
  const narrativeCoverage = validateNarrativeCoverage({ blueprint, manuscript, report: narrativeReport,
    verifier: narrativeVerifier, localExemption: mode === 'QUICK_ASSIST' ? localNarrativeExemption : null });
  const expected = full ? ['PLAN', 'AUTHOR', 'GUARDIAN', 'EDITOR', 'AUDIT_BLIND', 'AUDIT_VERIFY'] : [];
  const pass = [
    !!manuscript?.hash, contexts.length > 0 && contexts.every((pkg) => pkg.validationStatus === 'PASS'),
    passedContext('CVG-01') && !material.some((f) => f.domain === 'canon'),
    passedContext('CVG-05'), passedContext('CVG-07') && !material.some((f) => f.domain === 'pov'), passedContext('CVG-04'),
    narrativeCoverage.pass && manuscript?.payload.draftStatus === 'FIXTURE_COMPLETE' && (!full || independent?.complete),
    scored && weightedScore >= (premium ? GATE_TARGETS.premium : GATE_TARGETS.overall) &&
      scores.canonCompliance >= GATE_TARGETS.canon && scores.pov >= GATE_TARGETS.pov &&
      scores.narrativeContinuity >= GATE_TARGETS.continuity && scores.outlineCompliance >= GATE_TARGETS.outline,
    material.length === 0,
    !material.some((f) => f.domain === 'regression' || f.code === 'POV_REGRESSION') && (!full || verification?.noUnresolvedRegression),
    creativeReviewComplete && guardianCoverageComplete && editorialCoverageComplete &&
      (!full || independent?.coverage === GATE_TARGETS.coverage && verification?.coverage === GATE_TARGETS.coverage),
    expected.every((code) => completed.includes(code)) && (!completed.includes('EDITOR_MATERIAL') || completed.includes('REVALIDATE') && materialValidationComplete)
  ];
  const checks = FINAL_GATES.map(({ id }, index) => ({ id, status: pass[index] ? 'PASS' : 'FAIL' }));
  const mandatoryFailure = checks.some(({ id, status }) => status === 'FAIL' && id !== 'FQG-08');
  return {
    schemaVersion: '1.0', checks, fixtureVerdict: checks.every((check) => check.status === 'PASS') ? 'PASS' : 'FAIL',
    numericSource: 'FIXTURE_RUBRIC_INPUT', actualLiteraryQuality: 'NOT_YET_VALIDATED',
    modelRecommendation: null, scores, weightedScore, narrativeCoverage,
    verdict: mandatoryFailure ? 'BLOCKED' : pass[7] ? 'PASS' : 'NEEDS_REVISION'
  };
}
