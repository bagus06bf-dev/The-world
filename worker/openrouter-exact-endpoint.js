import { GatewayError, getExactEditorRoute, isZdrMetadataExpired, SERVER_BUDGET_CEILINGS_USD } from './ai-security-gateway.js';

const pinnedModelId = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;
const fullEndpointTag = /^[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*$/;
const digest = /^[a-f0-9]{64}$/;
const bindingKeys = new Set(['modelId', 'endpointTag', 'inputTokens', 'outputTokens', 'reasoningTokens']);
const chargeFields = new Set(['prompt', 'completion', 'internal_reasoning', 'reasoning', 'request', 'input_cache_read',
  'input_cache_write', 'input_cache_write_1h', 'discount', 'overrides']);
const excludedFeatures = new Set(['web_search', 'image', 'audio', 'input_audio_cache']);
const tierConditions = new Set(['min_prompt_tokens', 'max_prompt_tokens', 'min_completion_tokens', 'max_completion_tokens',
  'min_total_tokens', 'utc_start', 'utc_end', 'utc_days']);

const deny = (code, message, status = 422) => { throw new GatewayError(status, code, message); };
const positiveInt = (value) => Number.isSafeInteger(value) && value > 0;
const nonnegativeInt = (value) => Number.isSafeInteger(value) && value >= 0;
const numeric = (value) => {
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return typeof value === 'number' ? value : NaN;
};

function exactEndpointPricing(pricing) {
  if (!pricing || typeof pricing !== 'object' ||
      (pricing.overrides !== undefined && (!Array.isArray(pricing.overrides) ||
        pricing.overrides.some((tier) => !tier || typeof tier !== 'object' || Array.isArray(tier))))) {
    deny('EXACT_ENDPOINT_PRICING_UNVERIFIED', 'Metadata tarif endpoint belum lengkap.');
  }
  const { overrides = [], ...base } = pricing;
  const tiers = [base, ...overrides.map((override) => ({ ...base, ...override }))];
  for (const tier of tiers) {
    if (Object.keys(tier).some((key) => !chargeFields.has(key) && !excludedFeatures.has(key) && !tierConditions.has(key)) ||
        ![tier.prompt, tier.completion].every((rate) => Number.isFinite(numeric(rate)) && numeric(rate) > 0) ||
        !(tier.discount === undefined || (Number.isFinite(numeric(tier.discount)) &&
          numeric(tier.discount) >= 0 && numeric(tier.discount) < 1))) {
      deny('EXACT_ENDPOINT_PRICING_UNVERIFIED', 'Skema tarif teks atau biaya tambahan endpoint belum diverifikasi.');
    }
    for (const [key, value] of Object.entries(tier)) {
      if (chargeFields.has(key) && !(Number.isFinite(numeric(value)) && numeric(value) >= 0)) {
        deny('EXACT_ENDPOINT_PRICING_UNVERIFIED', 'Nilai tarif endpoint tidak sah.');
      }
    }
  }
  // Bound every published tier; no discounts, cache savings or tool charges are assumed.
  const highest = (...keys) => Math.max(0, ...tiers.flatMap((tier) => keys.filter((key) => key in tier)
    .map((key) => numeric(tier[key]) / (1 - numeric(tier.discount ?? 0)))));
  const prompt = highest('prompt');
  const completion = highest('completion');
  const request = highest('request');
  const input = Math.max(prompt, highest('input_cache_read')) + highest('input_cache_write', 'input_cache_write_1h');
  const reasoning = highest('completion', 'reasoning', 'internal_reasoning');
  const maxPrice = { prompt: Math.ceil(prompt * 1e12) / 1e6, completion: Math.ceil(completion * 1e12) / 1e6, request };
  if (![input, reasoning, ...Object.values(maxPrice)].every(Number.isFinite)) {
    deny('EXACT_ENDPOINT_PRICING_UNVERIFIED', 'Pagu tarif endpoint tidak sah.');
  }
  return { input, completion, reasoning, request, maxPrice };
}

function sameEndpoint(row, match) {
  return row?.model_id === match.model_id && row?.tag === match.tag && row?.name === match.name &&
    row?.provider_name === match.provider_name;
}

/**
 * Construct an offline readiness envelope from a server-owned approval record
 * and fresh exact endpoint evidence. There is no live dispatch entry point.
 */
export function prepareExactOpenRouterSmokeRehearsal({
  request, approvedRoute, snapshot, accountPrivacy, env = {}, nowMs = Date.now()
} = {}) {
  if (!request || Object.keys(request).some((key) => !bindingKeys.has(key))) {
    deny('EXACT_ENDPOINT_REQUEST_INVALID', 'Permintaan exact route hanya dapat memuat model, endpoint, dan batas token.');
  }
  const { modelId, endpointTag, inputTokens, outputTokens, reasoningTokens } = request;
  if (!pinnedModelId.test(modelId ?? '') || /(?:\/|[-.])(?:auto|latest)$/.test(modelId) ||
      !fullEndpointTag.test(endpointTag ?? '') || !positiveInt(inputTokens) ||
      !positiveInt(outputTokens) || !nonnegativeInt(reasoningTokens)) {
    deny('EXACT_ENDPOINT_REQUEST_INVALID', 'Model, tag endpoint, atau batas token tidak sah.');
  }
  if (approvedRoute?.scope !== 'CONTROLLED_SYNTHETIC_SMOKE_REHEARSAL' ||
      approvedRoute.modelId !== modelId || approvedRoute.endpointTag !== endpointTag ||
      typeof approvedRoute.approvalReference !== 'string' || !approvedRoute.approvalReference.trim() ||
      !digest.test(approvedRoute.metadataSha256 ?? '') || approvedRoute.metadataSha256 !== snapshot?.metadataSha256) {
    deny('EXACT_ENDPOINT_NOT_APPROVED', 'Exact model dan tag endpoint belum terikat pada persetujuan serta snapshot server.', 403);
  }
  if (isZdrMetadataExpired(snapshot, env, nowMs) || isZdrMetadataExpired(accountPrivacy, env, nowMs)) {
    deny('ZDR_METADATA_EXPIRED', 'Bukti metadata endpoint atau privasi akun belum segar.');
  }
  if (typeof accountPrivacy.evidenceReference !== 'string' || !accountPrivacy.evidenceReference.trim() ||
      accountPrivacy.keyBoundToWorkspace !== true || accountPrivacy.zdrOnly !== true ||
      accountPrivacy.allowSafetyRetentionGoogle !== false || accountPrivacy.allowSafetyRetentionOther !== false ||
      accountPrivacy.inputOutputLogging !== false || accountPrivacy.responseCache !== false ||
      accountPrivacy.dataCollection !== 'deny' || accountPrivacy.byok !== false || accountPrivacy.privateEndpoints !== false) {
    deny('EXACT_ENDPOINT_PRIVACY_UNVERIFIED', 'Bukti akun dan key belum menunjukkan privasi serta routing yang diperlukan.');
  }
  const { model, endpoints, zdrEndpoints } = snapshot;
  if (model?.id !== modelId || !pinnedModelId.test(approvedRoute.modelRevision ?? '') ||
      model.canonical_slug !== approvedRoute.modelRevision || model.alias_target ||
      (model.expiration_date != null && !(Date.parse(model.expiration_date) > nowMs)) ||
      !Array.isArray(endpoints) || !Array.isArray(zdrEndpoints)) {
    deny('EXACT_ENDPOINT_METADATA_UNVERIFIED', 'Identitas atau revisi katalog model belum terverifikasi.');
  }

  // OpenRouter's only/order selectors are prefixes when a provider has variants.
  // Include unavailable siblings in the ambiguity check so recovery cannot reroute.
  const matches = endpoints.filter((endpoint) => endpoint?.model_id === modelId &&
    (endpoint.tag === endpointTag || (typeof endpoint.tag === 'string' && endpoint.tag.startsWith(endpointTag + '/'))));
  if (matches.length !== 1 || matches[0].tag !== endpointTag) {
    deny('EXACT_ENDPOINT_AMBIGUOUS', 'Tag harus menunjuk tepat satu endpoint pada seluruh daftar model.');
  }
  const endpoint = matches[0];
  if (typeof endpoint.name !== 'string' || !endpoint.name.endsWith(' | ' + approvedRoute.modelRevision) ||
      typeof endpoint.provider_name !== 'string' || !endpoint.provider_name.trim() ||
      endpoint.status !== 0) {
    deny('EXACT_ENDPOINT_METADATA_UNVERIFIED', 'Endpoint bukan revisi yang dibolehkan atau statusnya tidak tersedia.');
  }
  const zdrRows = zdrEndpoints.filter((row) => sameEndpoint(row, endpoint));
  if (zdrRows.length !== 1 || zdrRows[0].safety_retention !== false) {
    deny('EXACT_ENDPOINT_ZDR_UNVERIFIED', 'Route persis tidak memiliki bukti ZDR dengan Safety Retention ditolak.');
  }
  const documentedRoute = getExactEditorRoute(modelId);
  const sharedContext = documentedRoute?.documentedContextLength &&
    documentedRoute.endpointTag === endpointTag && documentedRoute.providerName === endpoint.provider_name &&
    documentedRoute.revision === approvedRoute.modelRevision ? documentedRoute.documentedContextLength : null;
  const contextLength = sharedContext ? Math.min(endpoint.context_length, sharedContext) : endpoint.context_length;
  const promptLimit = endpoint.max_prompt_tokens === null && sharedContext ? contextLength : endpoint.max_prompt_tokens;
  const completionBudget = outputTokens + reasoningTokens;
  if (!positiveInt(endpoint.context_length) || !positiveInt(promptLimit) ||
      !positiveInt(endpoint.max_completion_tokens) || inputTokens > promptLimit ||
      completionBudget > endpoint.max_completion_tokens || inputTokens + completionBudget > contextLength) {
    deny('EXACT_ENDPOINT_CAPACITY_UNVERIFIED', 'Kapasitas prompt, completion, atau konteks tidak terverifikasi untuk envelope.');
  }
  if (!Array.isArray(endpoint.supported_parameters) || !endpoint.supported_parameters.includes('response_format') ||
      !endpoint.supported_parameters.includes('structured_outputs')) {
    deny('EXACT_ENDPOINT_FORMAT_UNVERIFIED', 'Endpoint harus mendukung format JSON schema ketat.');
  }
  const rates = exactEndpointPricing(endpoint.pricing);
  const reservedUsd = Math.ceil((inputTokens * rates.input + outputTokens * rates.completion +
    reasoningTokens * rates.reasoning + rates.request) * 1e6) / 1e6;
  const maxSmokeUsd = Math.min(documentedRoute?.maxSmokeUsd ?? Infinity, SERVER_BUDGET_CEILINGS_USD.smokeCumulativeUsd);
  if (!Number.isFinite(reservedUsd) || reservedUsd <= 0 || reservedUsd > maxSmokeUsd) {
    deny('SMOKE_BUDGET_EXCEEDED', 'Estimasi konservatif untuk smoke melewati pagu.', 402);
  }

  return {
    dispatchAuthorized: false,
    mode: 'OFFLINE_TRANSPORT_REHEARSAL',
    reservedUsd,
    wirePayload: {
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      headersMeta: { 'Content-Type': 'application/json', 'X-OpenRouter-Cache': 'false' },
      body: {
        model: modelId,
        max_tokens: outputTokens,
        stream: false,
        provider: {
          only: [endpointTag],
          order: [endpointTag],
          allow_fallbacks: false,
          require_parameters: true,
          zdr: true,
          data_collection: 'deny',
          max_price: rates.maxPrice
        }
      }
    }
  };
}
