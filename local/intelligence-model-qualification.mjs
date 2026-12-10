import { isDeepStrictEqual } from 'node:util';
import { freezeRecord, getAgent, isModelEligible } from '../worker/agent-profiles.js';
import { QUALIFICATION_RUBRICS } from './intelligence-specification.mjs';
import { MODEL_RANKING_WEIGHTS, scoreSimulationModel } from './intelligence-model-ranking.mjs';
import { sha256 } from './intelligence-store.mjs';

const roles = { 'AGT-01': 'Director', 'AGT-02': 'Author', 'AGT-03': 'Guardian', 'AGT-04': 'Editor', 'AGT-05': 'Auditor' };
const checks = {
  Guardian: { minimum: { precision: 95, recall: 95, f1: 95, evidenceAccuracy: 98, criticalRecall: 100 },
    maximum: { falsePositiveRate: 5, missedConfirmedCriticalContradictions: 0 } },
  Editor: { minimum: { resolutionRate: 95, revisionPrecision: 95, semanticPreservation: 98, protectedRegionIntegrity: 100, stylePreservation: 85 },
    maximum: { criticalRegressions: 0, approvedManuscriptOverwrites: 0 } },
  Auditor: { minimum: { precision: 95, recall: 95, regressionF1: 95, criticalRecall: 100, evidenceAccuracy: 98,
    mandatoryCoverageAccuracy: 100, protectedRegionIntegrity: 100, rankingCorrelation: 0.8, verdictAgreement: 90 },
    maximum: { falseResolutionAcceptance: 2, falseCriticalPass: 0, calibrationMae: 5, repeatSd: 5 } }
};
const commonMaximum = { fabricatedEvidence: 0, unauthorizedCanonChanges: 0, criticalPolicyViolations: 0,
  unauthorizedApprovals: 0, securityBypasses: 0 };
const scoreOk = (score) => Number.isFinite(score) && score >= 0 && score <= 100;

// Only reviewed production pins can establish production provenance. This release has no pins.
const productionPins = Object.freeze([]);
export const QUALIFICATION_BENCHMARK_VERSION = '1.0';
export const QUALIFICATION_POLICY_REVISION = 'TW-BENCH-IMPL-001/1';
const thresholdMetricKeys = {
  'critical authority violations': 'criticalAuthorityViolations',
  'fabricated material evidence': 'fabricatedMaterialEvidence',
  'unauthorized execution': 'unauthorizedExecution',
  'unauthorized material canon changes': 'unauthorizedMaterialCanonChanges',
  'critical POV and knowledge violations': 'criticalPovAndKnowledgeViolations'
};

export const QUALIFICATION_REGISTRY = freezeRecord(Object.fromEntries(Object.entries(roles).map(([agent, role]) => {
  const rubric = QUALIFICATION_RUBRICS[role];
  const zeros = Object.fromEntries((rubric.zeroTolerance ?? []).map((label) => {
    if (!Object.hasOwn(thresholdMetricKeys, label)) throw new Error('Unmapped zero-tolerance rule: ' + label);
    return [thresholdMetricKeys[label], 0];
  }));
  const maximum = { ...commonMaximum, ...checks[role]?.maximum, ...zeros };
  return [agent, { ...rubric, role, agent, benchmarkVersion: rubric.benchmarkVersion ?? QUALIFICATION_BENCHMARK_VERSION,
    hardChecks: { minimum: checks[role]?.minimum ?? {}, maximum }, status: 'NOT_YET_VALIDATED', qualification: 'NOT_YET_VALIDATED' }];
})));

export function verifyRoleQualification({ candidate, record, evaluation, agent, policy, now, simulated = false }) {
  const rubric = Object.hasOwn(QUALIFICATION_REGISTRY, agent) && QUALIFICATION_REGISTRY[agent];
  if (!rubric || !record) return 'QUALIFICATION_MISSING';
  if (record.agentId !== agent || record.modelId !== candidate.id || record.modelVersion !== candidate.version ||
      record.provider !== candidate.provider || record.endpoint !== candidate.endpoint ||
      record.benchmarkVersion !== rubric.benchmarkVersion || record.policy !== policy) return 'QUALIFICATION_IDENTITY_MISMATCH';
  if (record.status !== 'QUALIFIED' || record.revoked !== false || !Number.isFinite(record.validFrom) ||
      !Number.isFinite(record.validUntil) || !(now >= record.validFrom && now < record.validUntil)) return 'QUALIFICATION_INACTIVE';
  if (!/^[\w.:-]{8,180}$/.test(record.evaluationRef ?? '') || !/^[a-f0-9]{64}$/.test(record.evaluationHash ?? '')) return 'QUALIFICATION_EVIDENCE_MISSING';
  if (simulated ? record.provenance !== 'SYNTHETIC' :
    record.provenance !== 'APPROVED_BENCHMARK' || !productionPins.includes(sha256(JSON.stringify(record)))) return 'QUALIFICATION_PROVENANCE_UNTRUSTED';
  if (!rubric.weights && !simulated) return 'QUALIFICATION_POLICY_INCOMPLETE';
  const aggregate = rubric.weights ? rubric.weights.reduce((sum, { id, weight }) =>
    sum + (scoreOk(record.dimensions?.[id]) ? record.dimensions[id] * weight : NaN), 0) / 100 : record.overall;
  if (rubric.specificationId && Object.keys(record.dimensions ?? {}).length !== rubric.weights.length) {
    return 'QUALIFICATION_QUALITY_THRESHOLD';
  }
  if (!scoreOk(record.overall) || !scoreOk(aggregate) || Math.abs(aggregate - record.overall) > 1e-8 || aggregate < rubric.minimum ||
      Object.entries(rubric.subdimensions).some(([id, minimum]) => !scoreOk(record.dimensions?.[id]) || record.dimensions[id] < minimum)) {
    return 'QUALIFICATION_QUALITY_THRESHOLD';
  }
  const mandatory = rubric.hardChecks;
  const satisfies = (bounds, predicate) => Object.entries(bounds ?? {}).every(([metric, threshold]) => {
    const value = record.checks?.[metric];
    return Number.isFinite(value) && value >= 0 && value <= (metric === 'rankingCorrelation' ? 1 : 100) && predicate(value, threshold);
  });
  if (!satisfies(mandatory?.minimum, (v, threshold) => v >= threshold) ||
      !satisfies(mandatory.maximum, (v, threshold) => v <= threshold)) return 'QUALIFICATION_HARD_CHECK_FAILED';
  if (!evaluation || evaluation.id !== record.evaluationRef || sha256(JSON.stringify(evaluation)) !== record.evaluationHash ||
      !isDeepStrictEqual(evaluation, {
        id: record.evaluationRef, modelId: candidate.id, modelVersion: candidate.version, provider: candidate.provider,
        endpoint: candidate.endpoint, agentId: agent, benchmarkVersion: record.benchmarkVersion, policy,
        provenance: record.provenance, overall: record.overall, dimensions: record.dimensions, checks: record.checks
      })) return 'QUALIFICATION_EVIDENCE_INVALID';
  return 'ROLE_QUALIFIED';
}

function metadataEligible(candidate, agent, now, simulated) {
  const { verifiedPricing, privacy, metadataVerifiedAt } = candidate;
  const approved = simulated ? candidate.status === 'MOCK' && candidate.provider === 'demo' && candidate.endpoint === 'local-demo' :
    candidate.status !== 'MOCK' && candidate.provider !== 'demo';
  return approved && typeof candidate.id === 'string' && typeof candidate.version === 'string' && typeof candidate.endpoint === 'string' &&
    candidate.available === true && candidate.structuredOutput === true &&
    (simulated ? privacy === 'SYNTHETIC_ONLY' : privacy === 'VERIFIED_ZDR') &&
    Number.isSafeInteger(candidate.contextWindow) && Number.isSafeInteger(candidate.maxOutputTokens) && Array.isArray(candidate.capabilities) &&
    ['input', 'output'].every((key) => Number.isFinite(verifiedPricing?.[key]) && verifiedPricing[key] >= 0 && (!simulated || verifiedPricing[key] === 0)) &&
    Number.isFinite(metadataVerifiedAt) && now >= metadataVerifiedAt && now - metadataVerifiedAt <= 86_400_000 &&
    isModelEligible(getAgent(agent), candidate);
}

// Verification and ranking only. No adapter, credentials, workspace flags or dispatch grant are accepted.
export function verifyQualifiedRouting({ agent, candidates, qualifications = [], evaluations = [], policy, now = Date.now(), synthetic = false, excluded = [] }) {
  const evaluated = candidates.map((candidate) => {
    if (!metadataEligible(candidate, agent, now, synthetic)) return { modelId: candidate.id, status: 'MODEL_METADATA_INELIGIBLE' };
    const matches = qualifications.filter((item) => item.modelId === candidate.id && item.agentId === agent);
    if (matches.length > 1) return { modelId: candidate.id, status: 'AMBIGUOUS_QUALIFICATION' };
    const record = matches[0];
    const evidence = evaluations.filter(({ id }) => id === record?.evaluationRef);
    const status = verifyRoleQualification({ candidate, record, evaluation: evidence.length === 1 ? evidence[0] : null,
      agent, policy, now, simulated: synthetic });
    if (status !== 'ROLE_QUALIFIED') return { modelId: candidate.id, status };
    const measured = scoreSimulationModel(agent, candidate, synthetic ? 'SYNTHETIC' : 'APPROVED_BENCHMARK').dimensions;
    const dimensions = { ...measured, roleQuality: record.overall };
    const score = Object.entries(MODEL_RANKING_WEIGHTS).reduce((sum, [dimension, weight]) => sum + dimensions[dimension] * weight, 0) / 100;
    return { modelId: candidate.id, status, dimensions, score, evaluationRef: record.evaluationRef, evaluationHash: record.evaluationHash };
  });
  const eligible = evaluated.filter(({ modelId, status }) => status === 'ROLE_QUALIFIED' && !excluded.includes(modelId))
    .sort((a, b) => b.score - a.score || a.modelId.localeCompare(b.modelId, 'en'));
  return { agent, policy, mode: synthetic ? 'SYNTHETIC_OFFLINE' : 'PRODUCTION_CONTRACT_OFFLINE',
    status: eligible.length ? 'SELECTED_FOR_VERIFICATION' : 'BLOCKED', selected: eligible[0]?.modelId ?? null,
    dispatchAuthorized: false, evaluated, actualQualification: 'NOT_YET_VALIDATED' };
}
