import { getAgent, IntelligenceError, isModelEligible } from '../worker/agent-profiles.js';

export const MODEL_RANKING_WEIGHTS = Object.freeze({
  roleQuality: 45, outputReliability: 20, costEfficiency: 20, latencyEfficiency: 10, operationalAvailability: 5
});

// Fixed references make a model's score independent of the candidate pool.
export const RANKING_REFERENCES = Object.freeze({ costUsd: 0.5, latencyMs: 30000 });
const percent = (value) => Number.isFinite(value) && value >= 0 && value <= 100 ? value : 0;
const inverse = (value, reference) => Number.isFinite(value) && value >= 0 ? Math.max(0, 100 * (1 - value / reference)) : 0;

function eligibility(role, candidate, now) {
  return candidate && typeof candidate.id === 'string' && candidate.id.length > 0 &&
    candidate.provider === 'demo' && candidate.endpoint === 'local-demo' &&
    candidate.status === 'MOCK' && candidate.qualification === 'NOT_YET_VALIDATED' && candidate.available === true &&
    candidate.structuredOutput === true && candidate.privacy === 'SYNTHETIC_ONLY' &&
    Number.isSafeInteger(candidate.contextWindow) && Number.isSafeInteger(candidate.maxOutputTokens) &&
    Array.isArray(candidate.capabilities) &&
    candidate.verifiedPricing?.input === 0 && candidate.verifiedPricing?.output === 0 &&
    Number.isFinite(candidate.metadataVerifiedAt) &&
    now - candidate.metadataVerifiedAt >= 0 && now - candidate.metadataVerifiedAt <= 86400000 &&
    isModelEligible(role, candidate);
}

export function scoreSimulationModel(agentId, candidate, provenance = 'SYNTHETIC') {
  const metrics = candidate.rankingMetrics?.provenance === provenance ? candidate.rankingMetrics : {};
  const dimensions = {
    roleQuality: percent(metrics.qualityByRole?.[agentId]),
    outputReliability: percent(metrics.reliabilityPercent),
    costEfficiency: inverse(metrics.comparableCostUsd, RANKING_REFERENCES.costUsd),
    latencyEfficiency: inverse(metrics.latencyMs, RANKING_REFERENCES.latencyMs),
    operationalAvailability: percent(metrics.availabilityPercent)
  };
  const score = Object.entries(MODEL_RANKING_WEIGHTS).reduce((sum, [key, weight]) => sum + dimensions[key] * weight, 0) / 100;
  return { dimensions, score, provenance: metrics.provenance ?? 'MISSING_METRICS' };
}

export function rankSimulationModels(agentId, candidates, now = Date.now()) {
  const role = getAgent(agentId);
  if (role.modelRequirements.deterministic) return [];
  return candidates.filter((candidate) => eligibility(role, candidate, now))
    .map((candidate) => ({ candidate, ...scoreSimulationModel(agentId, candidate) }))
    .sort((left, right) => right.score - left.score || left.candidate.id.localeCompare(right.candidate.id, 'en'));
}

export function routeModel(agentId, candidates, now = Date.now(), fallback = null) {
  if (getAgent(agentId).modelRequirements.deterministic) return null;
  if (fallback && !['NOT_DISPATCHED', 'REJECTED_BEFORE_DISPATCH'].includes(fallback.dispatchState)) {
    throw new IntelligenceError('FALLBACK_DISPATCH_UNSAFE', 'Fallback memerlukan bukti bahwa dispatch belum terjadi.', 409);
  }
  const chosen = rankSimulationModels(agentId, candidates, now)
    .find(({ candidate }) => candidate.id !== fallback?.failedModelId);
  if (!chosen) throw new IntelligenceError('NO_ELIGIBLE_MODEL', 'Model sintetis tidak memenuhi batas keras.', 422);
  return chosen.candidate;
}
