/**
 * worker/ai-security-gateway.js
 *
 * Central Server-Authoritative AI Security Gateway for Phase 5C-R2.
 * All inference paths (agent workflow, benchmark, smoke test, and provider
 * adapters) must pass through this gateway. HTTP clients cannot override
 * pricing, verified flags, ZDR providers, TTLs, experiment keys, or budget
 * policies, and provider adapters cannot execute non-mock calls without an
 * unforgeable server-issued reservation grant tracked in a private WeakMap.
 */

import { AGENT_STAGE_ACTIONS, assertAgentPermission } from './agent-profiles.js';
import { buildIntelligenceStageInput, verifyCompiledContext } from './intelligence-context.js';
import { STAGING_SYNTHETIC_BIBLE_MD, STAGING_SYNTHETIC_CHAPTER_N001, matchesStagingJsonFixture } from './staging-fixtures.js';
import { prepareExactOpenRouterSmokeRehearsal } from './openrouter-exact-endpoint.js';
import {
  HARD_BUDGET_LIMITS_USD,
  DEFAULT_OPENROUTER_PROVIDER_ALLOWLIST,
  sanitizeAiConfig,
  validatePrivacyPolicy,
  resolveServerVerifiedPricing
} from './ai-providers.js';

import { MIRA_EDITOR_SMOKE_FIXTURE_ID } from './editor-smoke-revision.js';

export { MIRA_EDITOR_SMOKE_FIXTURE_ID };

export const SERVER_BUDGET_CEILINGS_USD = Object.freeze({
  dailyUsd: 1.0,
  globalLifetimeUsd: 5.0,
  experimentTotalUsd: 5.0,
  monthlyUsd: 5.0,
  maxCostPerWorkflowUsd: 0.50,
  maxCostPerRequestUsd: 0.50,
  smokeCumulativeUsd: 0.05
});

export const SERVER_DEFAULT_RESERVATION_TTL_MS = 120_000;
export const SERVER_MIN_RESERVATION_TTL_MS = 10_000;
export const SERVER_MAX_RESERVATION_TTL_MS = 300_000;
export const DEFAULT_ZDR_METADATA_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const EXACT_OPENROUTER_SMOKE_MODEL = 'openai/gpt-5.6-luna';
export const EXACT_OPENROUTER_SMOKE_FIXTURE_ID = 'Q1-EDITOR-01';
export const DEEPINFRA_EDITOR_SMOKE_MODEL = 'deepseek/deepseek-v4.1-flash-1017';
const exactEditorRoutes = new Map([
  [EXACT_OPENROUTER_SMOKE_MODEL, Object.freeze({ endpointTag: 'azure', providerName: 'Azure' })],
  [DEEPINFRA_EDITOR_SMOKE_MODEL, Object.freeze({
    endpointTag: 'deepinfra/fp8/flex',
    providerName: 'DeepInfra',
    revision: 'deepseek/deepseek-v4.1-flash-20261017',
    // DeepInfra documents a shared input/output window for this exact release and its Flex tier.
    // https://deepinfra.com/blog/deepseek-v4-1-flash-model-overview-integration#output-limits
    documentedContextLength: 1048576,
    maxSmokeUsd: 0.005
  })]
]);

export function getExactEditorRoute(modelId) {
  return exactEditorRoutes.get(modelId);
}

export const FORBIDDEN_CLIENT_POLICY_KEYS = Object.freeze(new Set([
  'pricing',
  'pricingoverride',
  'verifiedbyserver',
  'strictzdrproviders',
  'safetyretentionproviders',
  'safetyretentiononly',
  'configoverride',
  'reservationttlms',
  'securitypolicy',
  'policyoverride',
  'allowsafetyretention',
  'zdrcatalogverified',
  'strictzdrsupported',
  'zdrsupported',
  'directzdrattested',
  'modelmetadata',
  'providerallowlist',
  'providerignore',
  'allowfallbacks',
  'budget',
  'budgetoverride',
  'privacy',
  'privacyoverride',
  'aiconfig',
  'enforcehardbudgetceilings',
  'enforceexperimentprivacypolicy',
  'requirebudgetreservation',
  'reservationgrant',
  'trustedgrant',
  'gatewaygrant',
  'isdynamicrouter',
  'isfreetierverified',
  'skipprivacy',
  'skipbudget',
  'skipratelimit',
  'skipemergencystop',
  'experimentkey',
  'daykey',
  'monthkey',
  'ttlms',
  'serverpricing',
  'endpointsoverride',
  'exactsmokeevidence',
  'openrouterexactsmokeevidence'
]));

export const IGNORED_CLIENT_HINT_KEYS = Object.freeze(new Set([
  'bypassdedup',
  'canoncontext'
]));

const ALLOWED_AGENT_TOP_KEYS = Object.freeze([
  'mode',
  'workflowId',
  'workflow',
  'action',
  'chapterCode',
  'chapter',
  'idempotencyKey',
  'instruction',
  'additionalInstruction',
  'notes',
  'prompt',
  'userPrompt',
  'workingDraftText',
  'draftText',
  'selectedText',
  'selection',
  'section',
  'paragraphRange',
  'includeCrossChapter',
  'dryRun',
  'language',
  'uiLanguage',
  'requestedProvider',
  'requestedModel',
  'provider',
  'model',
  'stageModels'
]);

const ALLOWED_BENCHMARK_TOP_KEYS = Object.freeze([
  'mode',
  'suite',
  'suiteId',
  'benchmarkSuite',
  'benchmarkType',
  'caseIds',
  'fixtureIds',
  'idempotencyKey',
  'dryRun',
  'workflowId',
  'provider',
  'model',
  'candidates',
  'maxCases',
  'chapterCode'
]);

const ALLOWED_BENCHMARK_CANDIDATE_KEYS = Object.freeze([
  'id',
  'label',
  'name',
  'provider',
  'model',
  'stageModels',
  'notes'
]);

const ALLOWED_SMOKE_TOP_KEYS = Object.freeze([
  'mode',
  'confirmLiveSmoke',
  'confirmCost',
  'idempotencyKey',
  'dryRun',
  'provider',
  'model',
  'targetModel',
  'chapterCode'
]);

/**
 * Unforgeable internal reservation grants.
 * Keys are opaque grant handle objects; values are immutable grant metadata + mutable spend tracker.
 */
const RESERVATION_GRANTS = new WeakMap();

export class GatewayError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    this.name = 'GatewayError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryable = Boolean(details.retryable);
  }
}

function normalizePolicyKey(key) {
  return String(key || '').replace(/[_-]/g, '').toLowerCase();
}

export function isSyntheticOnlyRuntime(env = {}) {
  const synthFlag = String(env?.SYNTHETIC_ONLY || '').trim().toLowerCase();
  const environment = String(env?.ENVIRONMENT || env?.CLOUDFLARE_ENV || '').trim().toLowerCase();
  return synthFlag === 'true' || environment === 'staging';
}

export function isCloudStagingRuntime(env = {}) {
  const environment = String(env?.ENVIRONMENT || env?.CLOUDFLARE_ENV || '').trim().toLowerCase();
  return environment === 'staging';
}

export function assertSyntheticCanonAccess({ env = {}, bibleContent = '', source = '' } = {}) {
  if (!isSyntheticOnlyRuntime(env)) {
    return { syntheticOnly: false, ok: true };
  }
  const srcLower = String(source || '').toLowerCase();
  if (srcLower.includes('github') || srcLower.includes('raw.githubusercontent')) {
    throw new GatewayError(403, 'SYNTHETIC_ONLY_VIOLATION', 'Public GitHub raw canon source is forbidden in staging/SYNTHETIC_ONLY mode.', {
      source: srcLower
    });
  }
  if (bibleContent !== STAGING_SYNTHETIC_BIBLE_MD) {
    throw new GatewayError(403, 'SYNTHETIC_ONLY_VIOLATION', 'Bible does not match the server staging fixture.');
  }
  return { syntheticOnly: true, ok: true };
}

export function assertStagingRecord(env, kind, value, chapterId) {
  if (isSyntheticOnlyRuntime(env) && value != null && !matchesStagingJsonFixture(kind, value, chapterId)) {
    throw new GatewayError(403, 'SYNTHETIC_ONLY_VIOLATION', 'Record does not match the server staging fixture.');
  }
}

export function assertSyntheticDraftAllowed({ env = {}, workingDraftText = '', isSmoke = false } = {}) {
  if (workingDraftText === '') return;
  if (isSmoke || (isSyntheticOnlyRuntime(env) && workingDraftText !== STAGING_SYNTHETIC_CHAPTER_N001.content)) {
    throw new GatewayError(403, 'SYNTHETIC_ONLY_VIOLATION', 'Client manuscript text is disabled. Staging reads only the server fixture.');
  }
}


/**
 * Scan client request payload recursively for policy/pricing/privacy/budget tampering keys.
 * Strips and records ignored client hints (`bypassDedup`, `canonContext`) without throwing,
 * while throwing 403 CLIENT_POLICY_OVERRIDE_FORBIDDEN for any authoritative policy field.
 */
export function inspectClientPolicyTampering(rawBody, options = {}) {
  if (rawBody === null || rawBody === undefined) {
    return { clean: true, forbiddenPaths: [], strippedHints: [] };
  }
  if (typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new GatewayError(400, 'INVALID_REQUEST_BODY', 'Request body must be a JSON object.');
  }

  const maxDepth = Number.isFinite(options.maxDepth) ? options.maxDepth : 6;
  const forbiddenPaths = [];
  const strippedHints = [];
  const visited = new Set();

  function walk(node, pathPrefix, depth) {
    if (!node || typeof node !== 'object' || depth > maxDepth) return;
    if (visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        walk(node[i], `${pathPrefix}[${i}]`, depth + 1);
      }
      return;
    }

    for (const key of Object.keys(node)) {
      const normalized = normalizePolicyKey(key);
      const fullPath = pathPrefix ? `${pathPrefix}.${key}` : key;
      if (IGNORED_CLIENT_HINT_KEYS.has(normalized)) {
        strippedHints.push(fullPath);
        continue;
      }
      if (FORBIDDEN_CLIENT_POLICY_KEYS.has(normalized)) {
        forbiddenPaths.push(fullPath);
        continue;
      }
      const val = node[key];
      if (val && typeof val === 'object') {
        walk(val, fullPath, depth + 1);
      }
    }
  }

  walk(rawBody, '', 0);

  if (forbiddenPaths.length > 0) {
    throw new GatewayError(
      403,
      'CLIENT_POLICY_OVERRIDE_FORBIDDEN',
      `Client-supplied policy or verification override fields are forbidden: ${forbiddenPaths.join(', ')}`,
      { forbiddenFields: forbiddenPaths }
    );
  }

  return {
    clean: true,
    forbiddenPaths: [],
    strippedHints
  };
}

function pickAllowedKeys(source, allowedKeys) {
  const out = {};
  if (!source || typeof source !== 'object' || Array.isArray(source)) return out;
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      out[key] = source[key];
    }
  }
  return out;
}

export function sanitizeClientAgentBody(rawBody = {}, env = {}) {
  const audit = inspectClientPolicyTampering(rawBody);
  const sanitized = pickAllowedKeys(rawBody, ALLOWED_AGENT_TOP_KEYS);

  if (sanitized.stageModels && typeof sanitized.stageModels === 'object' && !Array.isArray(sanitized.stageModels)) {
    const cleanStages = {};
    for (const [stageKey, val] of Object.entries(sanitized.stageModels)) {
      if (typeof val === 'string' && val.trim()) {
        cleanStages[stageKey] = val.trim();
      } else if (val && typeof val === 'object' && !Array.isArray(val)) {
        inspectClientPolicyTampering(val);
        cleanStages[stageKey] = {
          ...(typeof val.provider === 'string' ? { provider: val.provider.trim() } : {}),
          ...(typeof val.model === 'string' ? { model: val.model.trim() } : {})
        };
      }
    }
    sanitized.stageModels = cleanStages;
  }

  if (sanitized.mode !== undefined) {
    const m = String(sanitized.mode || '').trim().toLowerCase();
    sanitized.mode = m === 'live' ? 'live' : 'demo';
  }

  if (isSyntheticOnlyRuntime(env) && rawBody.prompt != null && rawBody.prompt !== '') {
    throw new GatewayError(403, 'SYNTHETIC_ONLY_VIOLATION', 'Free-form prompts are disabled in staging.');
  }
  if (Object.prototype.hasOwnProperty.call(rawBody, 'workingDraftText') || Object.prototype.hasOwnProperty.call(rawBody, 'draftText')) {
    for (const draft of [rawBody.workingDraftText, rawBody.draftText]) {
      assertSyntheticDraftAllowed({ env, workingDraftText: draft ?? '' });
    }
  }

  return {
    sanitized,
    strippedHints: audit.strippedHints
  };
}

export function sanitizeClientBenchmarkBody(rawBody = {}, env = {}) {
  const audit = inspectClientPolicyTampering(rawBody);
  const sanitized = pickAllowedKeys(rawBody, ALLOWED_BENCHMARK_TOP_KEYS);

  if (sanitized.mode !== undefined) {
    const m = String(sanitized.mode || '').trim().toLowerCase();
    sanitized.mode = m === 'live' ? 'live' : 'demo';
  }

  if (Array.isArray(sanitized.candidates)) {
    sanitized.candidates = sanitized.candidates.map((cand, idx) => {
      if (!cand || typeof cand !== 'object' || Array.isArray(cand)) {
        throw new GatewayError(400, 'INVALID_BENCHMARK_CANDIDATE', `Benchmark candidate[${idx}] must be an object.`);
      }
      inspectClientPolicyTampering(cand);
      const picked = pickAllowedKeys(cand, ALLOWED_BENCHMARK_CANDIDATE_KEYS);
      if (picked.stageModels && typeof picked.stageModels === 'object' && !Array.isArray(picked.stageModels)) {
        const stageOut = {};
        for (const [k, v] of Object.entries(picked.stageModels)) {
          if (typeof v === 'string' && v.trim()) stageOut[k] = v.trim();
          else if (v && typeof v === 'object') {
            stageOut[k] = {
              ...(typeof v.provider === 'string' ? { provider: v.provider.trim() } : {}),
              ...(typeof v.model === 'string' ? { model: v.model.trim() } : {})
            };
          }
        }
        picked.stageModels = stageOut;
      }
      return picked;
    });
  }

  if (isSyntheticOnlyRuntime(env) && rawBody && typeof rawBody.workingDraftText === 'string' && rawBody.workingDraftText.trim()) {
    assertSyntheticDraftAllowed({ env, workingDraftText: rawBody.workingDraftText, allowEmpty: true });
  }

  return {
    sanitized,
    strippedHints: audit.strippedHints
  };
}

export function sanitizeClientSmokeBody(rawBody = {}, env = {}) {
  const audit = inspectClientPolicyTampering(rawBody);
  if (rawBody && (typeof rawBody.workingDraftText === 'string' || typeof rawBody.draftText === 'string' || typeof rawBody.prompt === 'string')) {
    const extraText = String(rawBody.workingDraftText || rawBody.draftText || rawBody.prompt || '').trim();
    if (extraText) {
      throw new GatewayError(403, 'SYNTHETIC_ONLY_VIOLATION', 'Custom manuscript/prompt overrides are forbidden on the smoke endpoint; only built-in synthetic smoke prompt is permitted.');
    }
  }
  const sanitized = pickAllowedKeys(rawBody, ALLOWED_SMOKE_TOP_KEYS);
  if (sanitized.mode !== undefined) {
    const m = String(sanitized.mode || '').trim().toLowerCase();
    sanitized.mode = m === 'live' ? 'live' : 'demo';
  }
  return {
    sanitized,
    strippedHints: audit.strippedHints
  };
}

/**
 * Resolve strictly server-authoritative AI config & hard ceilings.
 */
export function resolveServerAuthoritativeConfig({ workspace = {}, env = {} } = {}) {
  const serverRawConfig = (workspace && typeof workspace.aiConfig === 'object' && workspace.aiConfig) || {};
  const effective = sanitizeAiConfig(serverRawConfig, null, {
    enforceHardBudgetCeilings: true,
    enforceExperimentPrivacyPolicy: true,
    env
  });

  // Re-assert unbypassable gateway floors/ceilings
  effective.budget = {
    ...(effective.budget || {}),
    dailyUsd: Math.min(Number(effective.budget?.dailyUsd ?? SERVER_BUDGET_CEILINGS_USD.dailyUsd), SERVER_BUDGET_CEILINGS_USD.dailyUsd),
    monthlyUsd: Math.min(Number(effective.budget?.monthlyUsd ?? SERVER_BUDGET_CEILINGS_USD.monthlyUsd), SERVER_BUDGET_CEILINGS_USD.monthlyUsd),
    experimentTotalUsd: Math.min(Number(effective.budget?.experimentTotalUsd ?? SERVER_BUDGET_CEILINGS_USD.experimentTotalUsd), SERVER_BUDGET_CEILINGS_USD.experimentTotalUsd),
    globalLifetimeUsd: SERVER_BUDGET_CEILINGS_USD.globalLifetimeUsd,
    maxCostPerWorkflowUsd: Math.min(Number(effective.budget?.maxCostPerWorkflowUsd ?? SERVER_BUDGET_CEILINGS_USD.maxCostPerWorkflowUsd), SERVER_BUDGET_CEILINGS_USD.maxCostPerWorkflowUsd),
    maxCostPerRequestUsd: Math.min(Number(effective.budget?.maxCostPerRequestUsd ?? SERVER_BUDGET_CEILINGS_USD.maxCostPerRequestUsd), SERVER_BUDGET_CEILINGS_USD.maxCostPerRequestUsd),
    smokeCumulativeUsd: SERVER_BUDGET_CEILINGS_USD.smokeCumulativeUsd
  };

  effective.privacy = {
    ...(effective.privacy || {}),
    zdr: true,
    allowSafetyRetention: false
  };

  const rawIgnore = Array.isArray(effective.privacy.providerIgnore) ? effective.privacy.providerIgnore : [];
  const cleanIgnore = Array.from(new Set([...rawIgnore.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean), 'google-vertex']));
  const rawAllow = Array.isArray(effective.privacy.providerAllowlist) && effective.privacy.providerAllowlist.length
    ? effective.privacy.providerAllowlist
    : [...DEFAULT_OPENROUTER_PROVIDER_ALLOWLIST];
  const cleanAllow = rawAllow
    .map((s) => String(s || '').trim().toLowerCase())
    .filter((s) => s && !cleanIgnore.includes(s) && s !== 'google-vertex');

  effective.privacy.providerIgnore = cleanIgnore;
  effective.privacy.providerAllowlist = cleanAllow;
  return effective;
}

function parseUtcTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return NaN;
  const milliseconds = Date.parse(value);
  const canonical = value.includes('.') ? value : value.replace(/Z$/, '.000Z');
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === canonical ? milliseconds : NaN;
}

export function isZdrMetadataExpired(metadata, env = {}, nowMs = Date.now()) {
  const verifiedAt = parseUtcTimestamp(metadata?.fetchedAt);
  const configuredMaxAge = Number(env.AI_ZDR_METADATA_MAX_AGE_MS ?? DEFAULT_ZDR_METADATA_MAX_AGE_MS);
  const maxAge = Math.min(configuredMaxAge, DEFAULT_ZDR_METADATA_MAX_AGE_MS);
  if (!Number.isFinite(verifiedAt) || !Number.isFinite(maxAge) || maxAge <= 0 ||
      verifiedAt > nowMs || nowMs - verifiedAt >= maxAge) return true;
  for (const value of [metadata?.expiresAt, metadata?.zdrExpiresAt]) {
    if (value == null) continue;
    const expiresAt = parseUtcTimestamp(value);
    if (!Number.isFinite(expiresAt) || expiresAt <= nowMs || expiresAt <= verifiedAt) return true;
  }
  return false;
}

export async function resolveAuthoritativeStagePricingAndMetadata({
  providerId,
  modelId,
  config,
  env = {},
  controlStore = null,
  nowMs = Date.now()
}) {
  const pid = String(providerId || '').trim().toLowerCase();
  const mid = String(modelId || '').trim();
  if (!pid || !mid) {
    throw new GatewayError(400, 'MODEL_OR_PROVIDER_REQUIRED', 'Server stage configuration requires non-empty provider and model.');
  }

  let storedPricing = null;
  if (controlStore && typeof controlStore.getVerifiedPricing === 'function') {
    storedPricing = await controlStore.getVerifiedPricing(pid, mid, nowMs);
  }

  const resolvedPricing = resolveServerVerifiedPricing({
    providerId: pid,
    modelId: mid,
    storedPricing,
    env
  });

  if (!resolvedPricing || !resolvedPricing.ok || resolvedPricing.verifiedByServer !== true) {
    throw new GatewayError(
      422,
      resolvedPricing?.code || 'UNVERIFIED_SERVER_PRICING',
      resolvedPricing?.error || `No server-verified pricing exists for ${pid}/${mid}. Refusing unverified inference.`,
      { provider: pid, model: mid }
    );
  }

  const pricing = {
    ...(storedPricing && typeof storedPricing === 'object' ? storedPricing : {}),
    ...resolvedPricing
  };

  if (pid !== 'demo' && isZdrMetadataExpired(pricing, env, nowMs)) {
    throw new GatewayError(
      422,
      'ZDR_METADATA_EXPIRED',
      `ZDR/pricing metadata for ${pid}/${mid} has expired. Refresh catalog verification before inference.`,
      { provider: pid, model: mid, fetchedAt: pricing.fetchedAt || null, expiresAt: pricing.expiresAt || null }
    );
  }

  const metadata = {
    id: mid,
    provider: pid,
    pricing: pricing.pricing || { input: pricing.input, output: pricing.output, reasoning: pricing.reasoning },
    pricingVerifiedByServer: true,
    verifiedByServer: true,
    zdrSupported: pricing.zdrSupported !== undefined ? pricing.zdrSupported : null,
    strictZdrSupported: pricing.strictZdrSupported !== undefined && pricing.strictZdrSupported !== null
      ? Boolean(pricing.strictZdrSupported)
      : (pid === 'demo' || pid !== 'openrouter' ? Boolean(pricing.zdrSupported) : false),
    zdrCatalogVerified: pricing.zdrCatalogVerified !== undefined && pricing.zdrCatalogVerified !== null
      ? Boolean(pricing.zdrCatalogVerified)
      : (pid === 'openrouter' ? false : true),
    safetyRetentionOnly: Boolean(pricing.safetyRetentionOnly),
    strictZdrProviders: Array.isArray(pricing.strictZdrProviders)
      ? pricing.strictZdrProviders
      : (Array.isArray(pricing.zdrProviders) ? pricing.zdrProviders : []),
    zdrProviders: Array.isArray(pricing.strictZdrProviders)
      ? pricing.strictZdrProviders
      : (Array.isArray(pricing.zdrProviders) ? pricing.zdrProviders : []),
    safetyRetentionProviders: Array.isArray(pricing.safetyRetentionProviders) ? pricing.safetyRetentionProviders : [],
    isDynamicRouter: Boolean(pricing.isDynamicRouter),
    isFreeTier: Boolean(pricing.isFreeTierVerified),
    isFreeTierVerified: Boolean(pricing.isFreeTierVerified),
    fetchedAt: pricing.fetchedAt || null,
    expiresAt: pricing.expiresAt || null
  };

  const privacyCheck = validatePrivacyPolicy({
    providerId: pid,
    config,
    modelMetadata: metadata,
    env
  });

  if (!privacyCheck.ok) {
    throw new GatewayError(
      422,
      privacyCheck.code || 'PRIVACY_POLICY_VIOLATION',
      privacyCheck.reason || `Privacy/ZDR policy rejected ${pid}/${mid}.`,
      {
        provider: pid,
        model: mid,
        violations: privacyCheck.violations || []
      }
    );
  }

  return {
    provider: pid,
    model: mid,
    pricing: pricing.pricing || { input: pricing.input, output: pricing.output, reasoning: pricing.reasoning },
    verifiedPricingRecord: pricing,
    modelMetadata: metadata,
    privacy: privacyCheck
  };
}

/**
 * Authorize all stages or candidates server-side before creating any reservation.
 */
export async function authorizeGatewayStages({
  stages = [],
  config,
  env = {},
  controlStore = null,
  nowMs = Date.now()
}) {
  const authorized = [];
  for (const st of stages) {
    const resolved = await resolveAuthoritativeStagePricingAndMetadata({
      providerId: st.provider,
      modelId: st.model,
      config,
      env,
      controlStore,
      nowMs
    });
    authorized.push({
      ...st,
      ...resolved
    });
  }
  return authorized;
}

/** Authorize only synthetic, validated intelligence packages for local simulation. */
export function authorizeIntelligenceSimulationStage({
  contextPackage, taskId, agentId, action, store, handoff, mode, provider, env = {}
}) {
  if (mode !== 'SIMULATION' || provider !== 'demo') {
    throw new GatewayError(403, 'INTELLIGENCE_LIVE_BLOCKED', 'Foundation hanya mengizinkan simulasi lokal.');
  }
  const environment = String(env.ENVIRONMENT || env.CLOUDFLARE_ENV || 'local').trim().toLowerCase();
  if (env.NODE_ENV === 'production' || isSyntheticOnlyRuntime(env) || !['local', 'dev', 'development', 'test'].includes(environment)) {
    throw new GatewayError(403, 'INTELLIGENCE_LOCAL_ONLY', 'Simulasi hanya tersedia pada server lokal.');
  }
  const agent = assertAgentPermission(agentId, action);
  if (!AGENT_STAGE_ACTIONS[agentId].includes(action)) {
    throw new GatewayError(403, 'INTELLIGENCE_STAGE_ACTION_INVALID', 'Aksi tidak diizinkan untuk menjalankan stage.');
  }
  if (agent.modelRequirements.deterministic || !agent.modelRequirements.eligibleProviders.includes(provider)) {
    throw new GatewayError(403, 'INTELLIGENCE_PROVIDER_INELIGIBLE', 'Provider di luar persyaratan agent.');
  }
  const grant = verifyCompiledContext(contextPackage, { taskId, agentId, store });
  if (grant.snapshot.kind !== 'SYNTHETIC' || grant.snapshot.sources.some((source) => source.sensitivity !== 'SYNTHETIC')) {
    throw new GatewayError(403, 'INTELLIGENCE_PRIVATE_SOURCE_BLOCKED', 'Provider simulasi hanya menerima snapshot sintetis.');
  }
  if (handoff?.taskId !== taskId || handoff.toAgentId !== agentId ||
      handoff.snapshotId !== grant.snapshot.id || handoff.snapshotRevision !== grant.snapshot.revision ||
      (handoff.artifact && (handoff.artifact.snapshotId !== grant.snapshot.id ||
        handoff.artifact.snapshotRevision !== grant.snapshot.revision || handoff.artifact.status !== 'PROPOSED'))) {
    throw new GatewayError(403, 'INTELLIGENCE_HANDOFF_INVALID', 'Handoff berbeda dari tugas, agent atau snapshot aktif.');
  }
  const { budget, validationFindings, missingContext, validationStatus, ...promptContext } = contextPackage;
  const { evidence, messages, serialized } = buildIntelligenceStageInput(promptContext, handoff, grant.systemPrompt);
  const inputTokens = grant.measure(serialized);
  if (inputTokens > contextPackage.budget.inputLimit) {
    throw new GatewayError(422, 'CONTEXT_BUDGET_OVERFLOW', 'Paket dan handoff melebihi batas input. Pilih adegan yang lebih kecil.');
  }
  return { evidence, messages, inputTokens, countKind: budget.countKind, provider, actualPaidUsd: 0 };
}

/** Enforce server live-execution gates (kill switches). */
export function enforceLiveExecutionGate({ mode = 'demo', env = {}, isBenchmark = false, isSmoke = false } = {}) {
  if (mode !== 'live') return;
  if (String(env.AI_LIVE_ENABLED).toLowerCase() !== 'true') {
    throw new GatewayError(403, 'LIVE_EXECUTION_DISABLED', 'Server AI_LIVE_ENABLED is disabled.');
  }
  if (isBenchmark && String(env.AI_LIVE_BENCHMARK_ENABLED).toLowerCase() !== 'true') {
    throw new GatewayError(403, 'LIVE_BENCHMARK_DISABLED', 'Server AI_LIVE_BENCHMARK_ENABLED is disabled.');
  }
  if (isSmoke && String(env.AI_LIVE_SMOKE_ENABLED).toLowerCase() !== 'true') {
    throw new GatewayError(403, 'LIVE_SMOKE_DISABLED', 'Server AI_LIVE_SMOKE_ENABLED is disabled.');
  }
}


/**
 * Issue an unforgeable WeakMap-backed reservation grant bound to exact request, models, provider(s), budget, expiry, and store.
 */
export function issueServerReservationGrant({
  reservationId,
  requestKey,
  providerId = null,
  allowedProviders = [],
  allowedModels = [],
  maxBudgetUsd = 0,
  expiresAtMs,
  controlStore = null,
  isSmokeTest = false,
  workflowId = ''
}) {
  if (!reservationId) {
    throw new GatewayError(500, 'GATEWAY_GRANT_MISSING_RESERVATION', 'Cannot issue reservation grant without reservationId.');
  }
  const normalizedProviders = Array.from(new Set(
    [providerId, ...(Array.isArray(allowedProviders) ? allowedProviders : [])]
      .map((p) => String(p || '').trim().toLowerCase())
      .filter(Boolean)
  ));
  const normalizedModels = Array.from(new Set(
    (Array.isArray(allowedModels) ? allowedModels : [])
      .map((m) => String(m || '').trim())
      .filter(Boolean)
  ));
  if (normalizedProviders.length === 0 || normalizedModels.length === 0) {
    throw new GatewayError(500, 'GATEWAY_GRANT_INVALID_SCOPE', 'Gateway grant must bind non-empty provider(s) and model(s).');
  }

  const handle = Object.freeze({
    __twGatewayGrant: true,
    grantId: crypto.randomUUID(),
    reservationId: String(reservationId)
  });

  const record = {
    grantId: handle.grantId,
    reservationId: String(reservationId),
    requestKey: String(requestKey || ''),
    providerId: normalizedProviders[0],
    allowedProviders: Object.freeze(normalizedProviders),
    allowedModels: Object.freeze(normalizedModels),
    maxBudgetUsd: Number(Number(maxBudgetUsd || 0).toFixed(6)),
    spentUsd: 0,
    expiresAtMs: Number(expiresAtMs || (Date.now() + SERVER_DEFAULT_RESERVATION_TTL_MS)),
    controlStore: controlStore || null,
    isSmokeTest: Boolean(isSmokeTest),
    workflowId: String(workflowId || ''),
    revoked: false
  };

  RESERVATION_GRANTS.set(handle, record);
  return handle;
}

export function verifyGatewayGrant({
  grant,
  providerId,
  modelId,
  reservationId,
  controlStore = null,
  estimatedSpendUsd = 0,
  nowMs = Date.now()
} = {}) {
  if (!grant || typeof grant !== 'object') {
    throw new GatewayError(403, 'GATEWAY_GRANT_REQUIRED', 'Direct adapter execution requires a server-issued reservation grant from ai-security-gateway.');
  }
  const record = RESERVATION_GRANTS.get(grant);
  if (!record) {
    throw new GatewayError(403, 'INVALID_GATEWAY_GRANT', 'Reservation grant is forged, unrecognized, or came from an unauthorized boundary.');
  }
  if (record.revoked) {
    throw new GatewayError(403, 'GATEWAY_GRANT_REVOKED', 'Reservation grant has already been closed/revoked.');
  }
  if (nowMs > record.expiresAtMs) {
    throw new GatewayError(409, 'GATEWAY_GRANT_EXPIRED', 'Server reservation grant has expired.');
  }
  if (reservationId && record.reservationId !== String(reservationId)) {
    throw new GatewayError(403, 'GATEWAY_GRANT_MISMATCH', 'Reservation grant does not match reservationId.');
  }
  const normProvider = String(providerId || '').trim().toLowerCase();
  if (normProvider && !record.allowedProviders.includes(normProvider)) {
    throw new GatewayError(403, 'GATEWAY_GRANT_PROVIDER_MISMATCH', `Reservation grant does not authorize provider "${normProvider}".`);
  }
  const normModel = String(modelId || '').trim();
  if (normModel && !record.allowedModels.includes(normModel)) {
    throw new GatewayError(403, 'GATEWAY_GRANT_MODEL_MISMATCH', `Reservation grant does not authorize model "${normModel}".`);
  }
  if (controlStore && record.controlStore && controlStore !== record.controlStore) {
    throw new GatewayError(403, 'GATEWAY_GRANT_STORE_MISMATCH', 'Reservation grant belongs to a different control store instance.');
  }
  const est = Number(estimatedSpendUsd || 0);
  if (Number.isFinite(est) && est > 0 && (record.spentUsd + est > record.maxBudgetUsd + 1e-6)) {
    throw new GatewayError(402, 'GATEWAY_GRANT_BUDGET_EXCEEDED', 'Invocation would exceed remaining grant budget.');
  }
  return {
    valid: true,
    reservationId: record.reservationId,
    grantId: record.grantId,
    maxBudgetUsd: record.maxBudgetUsd,
    spentUsd: record.spentUsd,
    allowedProviders: record.allowedProviders,
    allowedModels: record.allowedModels,
    isSmokeTest: record.isSmokeTest
  };
}

// The server-owned live approval is separate from the rehearsal approval.
export async function authorizeExactSmokeEvidence({ evidence, actorKey, env, nowMs }) {
  const modelId = evidence?.request?.modelId;
  const route = getExactEditorRoute(modelId);
  const knownFixture = evidence?.fixtureId === EXACT_OPENROUTER_SMOKE_FIXTURE_ID ||
    (modelId === DEEPINFRA_EDITOR_SMOKE_MODEL && evidence?.fixtureId === MIRA_EDITOR_SMOKE_FIXTURE_ID);
  if (evidence?.qualification !== 'Q1' || !evidence.approvedActorKey || evidence.approvedActorKey !== actorKey ||
      typeof evidence.liveApprovalReference !== 'string' || !evidence.liveApprovalReference.trim() ||
      evidence.liveApprovalReference === evidence.approvedRoute?.approvalReference ||
      !route || evidence.request.endpointTag !== route.endpointTag ||
      !knownFixture ||
      evidence.request.outputTokens !== 350 || evidence.request.reasoningTokens < evidence.request.outputTokens ||
      typeof env.OPENROUTER_API_KEY !== 'string' ||
      evidence.accountPrivacy?.keySha256 !== await hashIdempotencyPayload([env.OPENROUTER_API_KEY.trim()])) {
    throw new GatewayError(403, 'EXACT_SMOKE_APPROVAL_REQUIRED', 'Exact smoke requires server-bound owner, key, and Q1 evidence.');
  }
  const { model, endpoints, zdrEndpoints } = evidence.snapshot || {};
  if (evidence.snapshot?.metadataSha256 !== await hashIdempotencyPayload([model, endpoints, zdrEndpoints])) {
    throw new GatewayError(422, 'EXACT_ENDPOINT_METADATA_UNVERIFIED', 'Endpoint evidence does not match its approved digest.');
  }
  return prepareExactOpenRouterSmokeRehearsal({ ...evidence, env, nowMs });
}

// Resolve the exact envelope only from a grant issued after atomic reservation.
// Run again at the transport boundary to check the time-bound evidence.
export async function resolveExactSmokeGrantPayload({ grant, controlStore, model, outputTokens, promptTokens, env, nowMs, consume = false }) {
  const record = RESERVATION_GRANTS.get(grant);
  const evidence = record?.exactSmokeEvidence;
  if (!getExactEditorRoute(model) || !evidence || evidence.request.modelId !== model ||
      record.controlStore !== controlStore ||
      outputTokens !== evidence.request.outputTokens || !Number.isSafeInteger(promptTokens) ||
      !(promptTokens > 0 && promptTokens <= evidence.request.inputTokens) ||
      typeof env?.OPENROUTER_API_KEY !== 'string' ||
      evidence.accountPrivacy.keySha256 !== await hashIdempotencyPayload([env.OPENROUTER_API_KEY.trim()])) {
    throw new GatewayError(403, 'EXACT_SMOKE_GRANT_REQUIRED', 'Exact smoke requires a reservation for this model, store and token limits.');
  }
  const quote = prepareExactOpenRouterSmokeRehearsal({ ...evidence, env, nowMs });
  verifyGatewayGrant({ grant, providerId: 'openrouter', modelId: model, controlStore, estimatedSpendUsd: quote.reservedUsd, nowMs });
  if (record.exactSmokeConsumed) {
    throw new GatewayError(409, 'EXACT_SMOKE_GRANT_CONSUMED', 'Exact smoke grant was already used for a dispatch attempt.');
  }
  if (consume) record.exactSmokeConsumed = true;
  return quote.wirePayload;
}

export function recordGatewayGrantUsage(grant, actualCostUsd = 0) {
  const record = grant ? RESERVATION_GRANTS.get(grant) : null;
  if (!record) return null;
  const delta = Math.max(0, Number(actualCostUsd || 0));
  if (Number.isFinite(delta)) {
    record.spentUsd = Number((record.spentUsd + delta).toFixed(6));
  }
  return record.spentUsd;
}

export function revokeGatewayGrant(grant) {
  const record = grant ? RESERVATION_GRANTS.get(grant) : null;
  if (!record) return false;
  record.revoked = true;
  return true;
}

/**
 * Clamp server reservation TTL safely within gateway bounds regardless of client input.
 */
export function resolveServerReservationTtlMs(env = {}) {
  const envTtl = Number(env?.AI_RESERVATION_TTL_MS || SERVER_DEFAULT_RESERVATION_TTL_MS);
  if (!Number.isFinite(envTtl) || envTtl <= 0) return SERVER_DEFAULT_RESERVATION_TTL_MS;
  return Math.max(SERVER_MIN_RESERVATION_TTL_MS, Math.min(envTtl, SERVER_MAX_RESERVATION_TTL_MS));
}

/**
 * Centralized rate-limit + emergency-stop + budget reservation + unforgeable grant issuance.
 */
export async function hashIdempotencyPayload(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function reserveGatewayBudgetAndIssueGrant({
  controlStore,
  actorKey = 'anonymous',
  routeKey = 'ai-agent',
  rateLimitMaxRequests = 30,
  rateLimitWindowMs = 60_000,
  requestKey = '',
  idempotencyKey = '',
  payloadFingerprint = '',
  reservationId = '',
  workflowId = '',
  chapterCode = '',
  mode = 'demo',
  providerId = 'openrouter',
  allowedProviders = [],
  modelId = '',
  allowedModels = [],
  dayKey,
  monthKey,
  experimentKey = 'tw-ui-ai-001',
  reservedUsd = 0,
  config = {},
  env = {},
  isSmokeTest = false,
  ttlMs = null,
  metadata = {},
  exactSmokeEvidence = null,
  allowZeroReservationForDemo = false,
  nowProvider = () => Date.now()
}) {
  if (!controlStore) {
    throw new GatewayError(500, 'AI_CONTROL_STORE_MISSING', 'Server AI_CONTROL_DB store is required by Security Gateway.');
  }
  const nowMs = Number(nowProvider()) || Date.now();

  let boundExactSmoke = null;
  if (isSmokeTest && providerId === 'openrouter' && getExactEditorRoute(modelId)) {
    if (mode !== 'live' ||
        !Array.isArray(allowedProviders) || allowedProviders.some(provider => provider !== providerId) ||
        !Array.isArray(allowedModels) || allowedModels.some(model => model !== modelId)) {
      throw new GatewayError(403, 'EXACT_SMOKE_APPROVAL_REQUIRED', 'Exact smoke requires a single-provider, single-model grant.');
    }
    boundExactSmoke = structuredClone(exactSmokeEvidence);
    if (boundExactSmoke?.request?.modelId !== modelId) {
      throw new GatewayError(403, 'EXACT_SMOKE_APPROVAL_REQUIRED', 'Smoke approval belongs to another model.');
    }
    const quote = await authorizeExactSmokeEvidence({ evidence: boundExactSmoke, actorKey, env, nowMs });
    if (Number(reservedUsd) !== quote.reservedUsd) {
      throw new GatewayError(402, 'EXACT_SMOKE_RESERVATION_MISMATCH', 'Reservation must equal the verified exact endpoint ceiling.');
    }
  } else if (exactSmokeEvidence) {
    throw new GatewayError(403, 'EXACT_SMOKE_APPROVAL_REQUIRED', 'Exact smoke evidence is restricted to the approved smoke model.');
  }

  const emergency = await controlStore.getEmergencyStop?.();
  if (emergency?.active) {
    throw new GatewayError(503, 'EMERGENCY_STOP_ACTIVE', `AI inference halted by Emergency Stop: ${emergency.reason || 'Operator stop active'}.`);
  }

  if (typeof controlStore.checkAndIncrementRateLimit === 'function') {
    const rl = await controlStore.checkAndIncrementRateLimit({
      actorKey: `${routeKey}:${actorKey}`,
      maxRequests: Number(env?.AI_RATE_LIMIT_MAX || rateLimitMaxRequests),
      windowMs: Number(env?.AI_RATE_LIMIT_WINDOW_MS || rateLimitWindowMs),
      nowMs
    });
    if (!rl.allowed) {
      throw new GatewayError(429, 'RATE_LIMIT_EXCEEDED', 'Rate limit exceeded. Retry later.', {
        retryAfterSec: rl.retryAfterSec || Math.ceil(rateLimitWindowMs / 1000),
        retryable: true
      });
    }
  }

  const idemCacheKey = idempotencyKey ? await hashIdempotencyPayload([routeKey, actorKey, idempotencyKey]) : '';
  const idemClaimToken = idemCacheKey ? `tok_${crypto.randomUUID()}` : '';
  let idempotencyClaim = null;
  if (idemCacheKey && typeof controlStore.claimIdempotencyAtomic === 'function') {
    idempotencyClaim = await controlStore.claimIdempotencyAtomic({
      cacheKey: idemCacheKey,
      actorKey,
      payloadFingerprint,
      claimToken: idemClaimToken,
      processingTtlMs: Math.max(resolveServerReservationTtlMs(env), 120_000),
      nowMs
    });
    if (!idempotencyClaim.claimed) {
      if (idempotencyClaim.conflict === 'PAYLOAD_MISMATCH') {
        throw new GatewayError(409, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency key was reused with a different payload or canon revision.');
      }
      if (idempotencyClaim.status === 'processing') {
        throw new GatewayError(409, 'IDEMPOTENCY_IN_PROGRESS', 'An identical request is currently processing.', { retryable: true });
      }
      if (idempotencyClaim.status === 'pending_reconciliation') {
        throw new GatewayError(409, 'IDEMPOTENCY_PENDING_RECONCILIATION', 'Prior request with this idempotencyKey has un-reconciled cost.', {
          reservationId: idempotencyClaim.reservationId || null
        });
      }
      return {
        replay: true,
        idempotencyClaim,
        httpStatus: idempotencyClaim.httpStatus || 200,
        response: {
          ...idempotencyClaim.response,
          ok: idempotencyClaim.response?.ok ?? idempotencyClaim.status === 'completed',
          status: idempotencyClaim.httpStatus || 200,
          code: 'IDEMPOTENCY_REPLAY',
          deduplicated: true,
          fullResultAvailable: false
        }
      };
    }
    idempotencyClaim.cacheKey = idemCacheKey;
  }

  if (typeof controlStore.expireStaleReservations === 'function') {
    await controlStore.expireStaleReservations(nowMs);
  }

  const effectiveResId = reservationId || `res_${crypto.randomUUID()}`;
  const serverTtlMs = Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0
    ? Math.max(SERVER_MIN_RESERVATION_TTL_MS, Math.min(Number(ttlMs), SERVER_MAX_RESERVATION_TTL_MS))
    : resolveServerReservationTtlMs(env);

  const safeReservedUsd = Number(Number(reservedUsd || 0).toFixed(6));
  const maxWorkflowCap = isSmokeTest
    ? Math.min(SERVER_BUDGET_CEILINGS_USD.smokeCumulativeUsd, Number(config?.budget?.maxCostPerWorkflowUsd ?? SERVER_BUDGET_CEILINGS_USD.smokeCumulativeUsd))
    : Math.min(Number(config?.budget?.maxCostPerWorkflowUsd ?? SERVER_BUDGET_CEILINGS_USD.maxCostPerWorkflowUsd), SERVER_BUDGET_CEILINGS_USD.maxCostPerWorkflowUsd);

  if (!allowZeroReservationForDemo && safeReservedUsd > maxWorkflowCap + 1e-9) {
    if (idempotencyClaim?.claimed && typeof controlStore.finalizeIdempotencyClaim === 'function') {
      await controlStore.finalizeIdempotencyClaim({
        cacheKey: idemCacheKey,
        claimToken: idemClaimToken,
        status: 'failed',
        httpStatus: 402,
        responseObj: { ok: false, error: { code: isSmokeTest ? 'SMOKE_BUDGET_EXCEEDED' : 'WORKFLOW_BUDGET_EXCEEDED' } }
      });
    }
    throw new GatewayError(
      402,
      isSmokeTest ? 'SMOKE_BUDGET_EXCEEDED' : 'WORKFLOW_BUDGET_EXCEEDED',
      `Reserved cost USD ${safeReservedUsd.toFixed(6)} exceeds workflow cap USD ${maxWorkflowCap.toFixed(4)}.`,
      { reservedUsd: safeReservedUsd, capUsd: maxWorkflowCap }
    );
  }

  const now = new Date(nowMs);
  const dKey = dayKey || now.toISOString().slice(0, 10);
  const mKey = monthKey || now.toISOString().slice(0, 7);

  const dailyCapUsd = Math.min(Number(config?.budget?.dailyUsd ?? SERVER_BUDGET_CEILINGS_USD.dailyUsd), SERVER_BUDGET_CEILINGS_USD.dailyUsd);
  const globalLifetimeCapUsd = SERVER_BUDGET_CEILINGS_USD.globalLifetimeUsd;
  const experimentCapUsd = Math.min(Number(config?.budget?.experimentTotalUsd ?? globalLifetimeCapUsd), globalLifetimeCapUsd);
  const monthCapUsd = Math.min(Number(config?.budget?.monthlyUsd ?? globalLifetimeCapUsd), globalLifetimeCapUsd);
  const smokeCapUsd = SERVER_BUDGET_CEILINGS_USD.smokeCumulativeUsd;

  const modelList = Array.from(new Set(
    [modelId, ...(Array.isArray(allowedModels) ? allowedModels : [])].map((m) => String(m || '').trim()).filter(Boolean)
  ));
  const providerList = Array.from(new Set(
    [providerId, ...(Array.isArray(allowedProviders) ? allowedProviders : [])].map((p) => String(p || '').trim().toLowerCase()).filter(Boolean)
  ));

  let exactSmokeApproval = null;
  if (boundExactSmoke) {
    const reference = boundExactSmoke.liveApprovalReference;
    const legacyActors = await controlStore.getLegacyExactSmokeActors?.(modelId) ?? [];
    const legacyKeys = await Promise.all([...new Set([actorKey, ...legacyActors])].map(actor =>
      hashIdempotencyPayload(['ai-smoke', actor, 'exact-smoke:' + reference])
    ));
    // Consume the approval in the same write that creates the reservation, before a grant can escape.
    exactSmokeApproval = { hash: await hashIdempotencyPayload(['exact-smoke-approval', reference.trim()]), legacyKeys };
  }

  const res = await controlStore.reserveBudgetAtomic({
    reservationId: effectiveResId,
    actorKey,
    workflowId,
    providerId: providerList[0] || providerId,
    dayKey: dKey,
    monthKey: mKey,
    experimentKey: String(experimentKey || 'exp_phase5'),
    reservedUsd: safeReservedUsd,
    estimatedUsd: safeReservedUsd,
    dailyLimitUsd: dailyCapUsd,
    monthlyLimitUsd: monthCapUsd,
    experimentLimitUsd: experimentCapUsd,
    globalLifetimeLimitUsd: globalLifetimeCapUsd,
    isSmokeTest: Boolean(isSmokeTest),
    smokeLimitUsd: smokeCapUsd,
    authorizedModels: modelList,
    idempotencyCacheKey: idemCacheKey || null,
    exactSmokeApproval,
    ttlMs: serverTtlMs,
    nowMs
  });

  if (!res.ok) {
    const code = res.code || res.reason || 'BUDGET_EXCEEDED';
    const status = code === 'EXACT_SMOKE_APPROVAL_CONSUMED' ? 409 : code === 'EMERGENCY_STOP_ACTIVE' ? 503 : 402;
    if (idempotencyClaim?.claimed && typeof controlStore.finalizeIdempotencyClaim === 'function') {
      await controlStore.finalizeIdempotencyClaim({
        cacheKey: idemCacheKey,
        claimToken: idemClaimToken,
        status: 'failed',
        httpStatus: status,
        responseObj: { ok: false, error: { code, reason: res.reason } },
        nowMs
      });
    }
    throw new GatewayError(status, code, res.reason || 'Budget reservation rejected.', res);
  }

  if (idempotencyClaim?.claimed && typeof controlStore.attachIdempotencyReservation === 'function') {
    await controlStore.attachIdempotencyReservation({
      cacheKey: idemCacheKey,
      claimToken: idemClaimToken,
      reservationId: effectiveResId,
      nowMs
    });
  }

  const expiresAtMs = res.expiresAt || Date.parse(res.reservation?.expires_at || '') || (nowMs + serverTtlMs);
  const grant = issueServerReservationGrant({
    reservationId: effectiveResId,
    requestKey: requestKey || payloadFingerprint || effectiveResId,
    providerId: providerList[0] || providerId,
    allowedProviders: providerList,
    allowedModels: modelList,
    maxBudgetUsd: Math.max(safeReservedUsd, 0),
    expiresAtMs,
    controlStore,
    isSmokeTest: Boolean(isSmokeTest),
    workflowId
  });
  if (boundExactSmoke) RESERVATION_GRANTS.get(grant).exactSmokeEvidence = boundExactSmoke;

  return {
    replay: false,
    grant,
    reservation: res.reservation || res,
    reservationId: effectiveResId,
    idempotencyClaim
  };
}
