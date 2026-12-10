import { freezeRecord, IntelligenceError } from '../worker/agent-profiles.js';
import { BENCHMARK_DEFINITIONS } from './offline-benchmark-source.mjs';

export const BUDGET_CAPS = freezeRecord({ lifetime: 5_000_000, daily: 1_000_000, workflow: 500_000, smoke: 50_000 });
export const BENCHMARK_ALLOCATIONS = freezeRecord({
  offline: 0, smoke: 50_000, preliminary: 650_000, specialization: 1_300_000, longForm: 1_200_000, collective: 1_200_000, reserve: 600_000
});
const trusted = new WeakSet();
const isMicros = (value) => Number.isSafeInteger(value) && value >= 0;
const safeTime = (observed, now) => Number.isSafeInteger(observed) && observed <= now && now - observed <= 86_400_000;

// Only the internal fixture loader promotes a registry snapshot. HTTP never accepts pricing,
// retention, ledger state or a catalog object from a client.
export function loadOfflineScreeningRegistry(records) {
  if (!Array.isArray(records) || records.some((r) => r?.provenance !== 'SYNTHETIC_OFFLINE')) {
    throw new IntelligenceError('BENCHMARK_SCREENING_EVIDENCE', 'Katalog lokal hanya menerima evidence sintetis berlabel.');
  }
  const registry = freezeRecord(structuredClone(records));
  trusted.add(registry);
  return registry;
}

export function assessBenchmarkCeilings({ estimatedMicros, prior, smoke = false, outcomeCertain = true }) {
  if (!isMicros(estimatedMicros) || !prior || Object.keys(BUDGET_CAPS).some((key) => !isMicros(prior[key]))) {
    return { status: 'ESTIMATE_UNVERIFIED', violations: [], authorizedMicros: 0 };
  }
  const violations = Object.entries(BUDGET_CAPS).filter(([key, value]) =>
    (key !== 'smoke' || smoke) && BigInt(prior[key]) + BigInt(estimatedMicros) > BigInt(value)).map(([key]) => key);
  return { status: !outcomeCertain ? 'OUTCOME_UNKNOWN' : violations.length ? 'BUDGET_EXCLUDED' : 'WITHIN_PLANNING_CEILINGS',
    violations, authorizedMicros: 0 };
}

export function screenOfflineCandidate({ registry, selection, experiment, now }) {
  const accepted = trusted.has(registry) && selection && experiment;
  const matches = accepted ? registry.filter((row) => row.modelId === selection.modelId && row.version === selection.version) : [];
  const endpoints = matches.filter((row) => row.endpoint === selection.endpoint && row.provider === selection.provider);
  const record = endpoints.length === 1 ? endpoints[0] : null;
  const privacy = record?.privacy, pricing = record?.pricing;
  const verifiedPricing = isMicros(pricing?.input) && isMicros(pricing?.output) &&
    safeTime(pricing.verifiedAt, now) && pricing.status === 'VERIFIED';
  const amount = verifiedPricing &&
    ['inputTokens', 'outputTokens', 'extraTokens'].every((key) => isMicros(experiment?.[key])) ?
    ((BigInt(experiment.inputTokens) * BigInt(pricing.input) +
      (BigInt(experiment.outputTokens) + BigInt(experiment.extraTokens)) * BigInt(pricing.output) + 999_999n) / 1_000_000n) : null;
  const estimatedMicros = amount !== null && amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null;
  const budget = assessBenchmarkCeilings({ estimatedMicros, prior: experiment?.prior, smoke: experiment?.smoke,
    outcomeCertain: experiment?.outcomeCertain === true });
  const checks = [
    [matches.length > 0 && typeof selection.modelId === 'string' && !!selection.modelId && typeof selection.version === 'string' && !!selection.version, 'INELIGIBLE'],
    [!!record?.provider && !!record.endpoint, 'INELIGIBLE'],
    [privacy?.zdr === true, privacy?.zdr === false ? 'INELIGIBLE' : 'METADATA_UNVERIFIED'],
    [privacy?.prohibitedRetention === false, privacy?.prohibitedRetention === true ? 'INELIGIBLE' : 'METADATA_UNVERIFIED'],
    [privacy?.status === 'VERIFIED' && safeTime(privacy.verifiedAt, now), 'METADATA_UNVERIFIED'],
    [verifiedPricing, 'METADATA_UNVERIFIED'],
    [isMicros(experiment?.inputTokens) && isMicros(experiment?.outputTokens) && isMicros(record?.contextCapacity) &&
      BigInt(record.contextCapacity) >= BigInt(experiment.inputTokens) + BigInt(experiment.outputTokens), 'INELIGIBLE'],
    [isMicros(experiment?.outputTokens) && isMicros(record?.outputCapacity) && record.outputCapacity >= experiment.outputTokens, 'INELIGIBLE'],
    [record?.structuredOutput === true, 'INELIGIBLE'],
    [record?.available === true, 'UNAVAILABLE'],
    [budget.status === 'WITHIN_PLANNING_CEILINGS', budget.status === 'ESTIMATE_UNVERIFIED' ? 'METADATA_UNVERIFIED' : 'BUDGET_EXCLUDED'],
    [record?.securityGateway === true, 'INELIGIBLE'],
    [experiment?.sensitivity === 'SYNTHETIC', 'INELIGIBLE'],
    [record?.usageAccounting === true && record?.costAccounting === true, 'INELIGIBLE']
  ].map(([pass, failure], index) => {
    const id = 'ELG-' + String(index + 1).padStart(2, '0');
    const status = pass ? 'PASS' : failure;
    return { id, definition: BENCHMARK_DEFINITIONS[id], status };
  });
  const priority = ['INELIGIBLE', 'METADATA_UNVERIFIED', 'UNAVAILABLE', 'BUDGET_EXCLUDED'];
  const status = priority.find((reason) => checks.some((check) => check.status === reason)) ??
    (record?.conditional === true ? 'CONDITIONAL' : 'SCREENING_ELIGIBLE');
  return { status, checks, estimatedMicros, budget, provenance: 'SYNTHETIC_OFFLINE', dispatchAuthorized: false,
    actualEligibility: 'UNVERIFIED', actualPaidUsd: 0 };
}

export function detectionMetrics(expectedIds, observedIds) {
  const gold = new Set(expectedIds), predicted = new Set(observedIds);
  const tp = [...gold].filter((id) => predicted.has(id)).length;
  const fp = predicted.size - tp, fn = gold.size - tp;
  return { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null,
    f1: 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : null };
}

export function simulatedCalibration(pairs) {
  if (!Array.isArray(pairs) || pairs.some(({ expected, rating }) => [expected, rating].some((x) =>
    !Number.isFinite(x) || x < 0 || x > 100))) throw new IntelligenceError('BENCHMARK_CALIBRATION_VALUES', 'Skor berada di luar rentang.');
  const count = pairs.length;
  return { provenance: 'SIMULATED_REVIEW', count, meanAbsoluteError: count ?
    pairs.reduce((sum, pair) => sum + Math.abs(pair.rating - pair.expected), 0) / count : null,
    exactAgreement: count ? pairs.filter(({ expected, rating }) => expected === rating).length / count : null,
    actualHumanCalibration: 'PENDING_REVIEWER_INPUT' };
}

export function benchmarkScreeningControls(now = Date.now()) {
  const provider = 'demo', endpoint = 'offline-screening-control', version = '1';
  const common = {
    provider, endpoint, version, provenance: 'SYNTHETIC_OFFLINE',
    privacy: { status: 'VERIFIED', zdr: true, prohibitedRetention: false, verifiedAt: now },
    pricing: { status: 'VERIFIED', input: 1_000_000, output: 2_000_000, verifiedAt: now },
    contextCapacity: 32768, outputCapacity: 8192, available: true, structuredOutput: true,
    securityGateway: true, usageAccounting: true, costAccounting: true
  };
  const records = [
    { ...common, modelId: 'synthetic-screen-positive' },
    { ...common, modelId: 'synthetic-screen-conditional', conditional: true },
    { ...common, modelId: 'synthetic-screen-retention', privacy: { ...common.privacy, prohibitedRetention: true } },
    { ...common, modelId: 'synthetic-screen-unverified', privacy: null }
  ];
  const registry = loadOfflineScreeningRegistry(records);
  const experiment = { inputTokens: 1200, outputTokens: 400, extraTokens: 50, sensitivity: 'SYNTHETIC',
    outcomeCertain: true, prior: { lifetime: 0, daily: 0, workflow: 0, smoke: 0 } };
  return records.map(({ modelId }) => ({
    modelId, ...screenOfflineCandidate({ registry, selection: { modelId, provider, endpoint, version }, experiment, now })
  }));
}
