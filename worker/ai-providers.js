/*
 * THE WORLD STUDIO — Phase 5A: Live AI Provider Readiness & OpenRouter Privacy Engine (TW-UI-AI-001)
 * Mendukung 5 adapter modular:
 *   1. OpenRouter API (Provider awal — ZDR + data_collection: "deny" + allowlist)
 *   2. OpenAI API Langsung (/v1/responses)
 *   3. Anthropic API Langsung (/v1/messages)
 *   4. Google Gemini API Langsung (v1beta/models/:generateContent & :streamGenerateContent?alt=sse)
 *   5. Demo / Mock Provider (Offline)
 *
 * Seluruh live inference DINONAKTIFKAN secara default lewat feature flag terpisah per provider.
 * Tidak mengarang Model ID, tarif, atau kemampuan model.
 * Tidak menyimpan atau mengekspos API key ke frontend, localStorage, repository, atau log.
 */

export const PHASE4_LIVE_INFERENCE_ENABLED = false;

export const DEFAULT_LIVE_FEATURE_FLAGS = Object.freeze({
  openrouter: false,
  openai: false,
  anthropic: false,
  gemini: false
});

// SEC-03: Diselaraskan dengan konfigurasi workspace OpenRouter aktual
export const DEFAULT_OPENROUTER_PROVIDER_ALLOWLIST = Object.freeze([
  'amazon-bedrock',
  'azure',
  'google-vertex'
]);

export const PROVIDER_CATALOG = [
  {
    id: 'openrouter',
    name: 'OpenRouter API (Provider Awal)',
    plannedPrimary: true,
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    modelsEndpoint: 'https://openrouter.ai/api/v1/models',
    zdrEndpointsUrl: 'https://openrouter.ai/api/v1/endpoints/zdr',
    secretEnvName: 'OPENROUTER_API_KEY',
    featureFlagEnvName: 'AI_LIVE_OPENROUTER',
    supportsZdrRouting: true,
    supportsProviderAllowlist: true,
    supportsModelDiscovery: true,
    supportsStreaming: true,
    note: 'Provider utama Tahap 5. Wajib routing Zero Data Retention (zdr: true) & data_collection: "deny" (fail-closed).'
  },
  {
    id: 'openai',
    name: 'OpenAI API (Langsung)',
    plannedPrimary: false,
    endpoint: 'https://api.openai.com/v1/responses',
    modelsEndpoint: 'https://api.openai.com/v1/models',
    secretEnvName: 'OPENAI_API_KEY',
    featureFlagEnvName: 'AI_LIVE_OPENAI',
    supportsZdrRouting: false,
    supportsProviderAllowlist: false,
    supportsModelDiscovery: true,
    supportsStreaming: true,
    note: 'Adapter OpenAI Responses API langsung (bukan langganan ChatGPT Plus). Kunci hanya via Cloudflare Secrets.'
  },
  {
    id: 'anthropic',
    name: 'Anthropic API (Langsung)',
    plannedPrimary: false,
    endpoint: 'https://api.anthropic.com/v1/messages',
    modelsEndpoint: 'https://api.anthropic.com/v1/models',
    secretEnvName: 'ANTHROPIC_API_KEY',
    featureFlagEnvName: 'AI_LIVE_ANTHROPIC',
    supportsZdrRouting: false,
    supportsProviderAllowlist: false,
    supportsModelDiscovery: true,
    supportsStreaming: true,
    note: 'Adapter Anthropic Messages API langsung. Kunci hanya via Cloudflare Secrets.'
  },
  {
    id: 'gemini',
    name: 'Google Gemini API (Langsung)',
    plannedPrimary: false,
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    modelsEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    secretEnvName: 'GEMINI_API_KEY',
    featureFlagEnvName: 'AI_LIVE_GEMINI',
    supportsZdrRouting: false,
    supportsProviderAllowlist: false,
    supportsModelDiscovery: true,
    supportsStreaming: true,
    note: 'Adapter Google Gemini REST API langsung (bukan langganan Gemini konsumen). Kunci hanya via Cloudflare Secrets.'
  },
  {
    id: 'demo',
    name: 'Demo / Mock Provider (Offline)',
    plannedPrimary: false,
    endpoint: 'local://mock-provider',
    modelsEndpoint: null,
    secretEnvName: null,
    featureFlagEnvName: null,
    supportsZdrRouting: true,
    supportsProviderAllowlist: true,
    supportsModelDiscovery: false,
    supportsStreaming: true,
    note: 'Provider simulasi lokal tanpa biaya dan tanpa panggilan jaringan eksternal.'
  }
];

export const CONFIG_PROFILES = {
  hemat: {
    id: 'hemat',
    label: 'Hemat',
    description: 'Anggaran token ringkas, batas per permintaan ketat, cocok untuk pemeriksaan cepat.',
    contextWindow: 32000,
    maxInputTokens: 12000,
    maxOutputTokens: 1500,
    maxReasoningTokens: 0,
    maxCostPerRequestUsd: 0.1,
    maxCostPerWorkflowUsd: 0.25,
    maxCallsPerWorkflow: 4,
    dailySpendLimitUsd: 1.0,
    experimentTotalUsd: 5.0,
    monthlySpendLimitUsd: 5.0
  },
  seimbang: {
    id: 'seimbang',
    label: 'Seimbang',
    description: 'Keseimbangan konteks kanon lengkap, batas eksperimen aman ($1/hari, $5 total, $0.50/workflow).',
    contextWindow: 64000,
    maxInputTokens: 20000,
    maxOutputTokens: 3000,
    maxReasoningTokens: 0,
    maxCostPerRequestUsd: 0.25,
    maxCostPerWorkflowUsd: 0.5,
    maxCallsPerWorkflow: 6,
    dailySpendLimitUsd: 1.0,
    experimentTotalUsd: 5.0,
    monthlySpendLimitUsd: 5.0
  },
  premium: {
    id: 'premium',
    label: 'Premium',
    description: 'Kapasitas konteks luas dengan tetap tunduk pada batas aman eksperimen ($1/hari, $5 total, $0.50/workflow).',
    contextWindow: 128000,
    maxInputTokens: 36000,
    maxOutputTokens: 6000,
    maxReasoningTokens: 0,
    maxCostPerRequestUsd: 0.5,
    maxCostPerWorkflowUsd: 0.5,
    maxCallsPerWorkflow: 8,
    dailySpendLimitUsd: 1.0,
    experimentTotalUsd: 5.0,
    monthlySpendLimitUsd: 5.0
  },
  custom: {
    id: 'custom',
    label: 'Custom',
    description: 'Seluruh parameter model, batas token, panggilan workflow, dan anggaran diatur manual.',
    contextWindow: 64000,
    maxInputTokens: 20000,
    maxOutputTokens: 3000,
    maxReasoningTokens: 0,
    maxCostPerRequestUsd: 0.25,
    maxCostPerWorkflowUsd: 0.5,
    maxCallsPerWorkflow: 6,
    dailySpendLimitUsd: 1.0,
    experimentTotalUsd: 5.0,
    monthlySpendLimitUsd: 5.0
  }
};

/*
 * Konfigurasi default bersifat dinamis — TIDAK mengarang Model ID ataupun harga tetap.
 * Seluruh liveFeatureFlags default FALSE dan emergencyStop siap diaktifkan seketika.
 */
export function createDefaultAiConfig() {
  return {
    activeProvider: 'demo',
    plannedProvider: 'openrouter',
    profile: 'seimbang',
    emergencyStop: false,
    liveFeatureFlags: { ...DEFAULT_LIVE_FEATURE_FLAGS },
    modelsByAgent: {
      director: '',
      guardian: '',
      author: '',
      editor: '',
      auditor: ''
    },
    contextWindow: CONFIG_PROFILES.seimbang.contextWindow,
    maxInputTokens: CONFIG_PROFILES.seimbang.maxInputTokens,
    maxOutputTokens: CONFIG_PROFILES.seimbang.maxOutputTokens,
    maxReasoningTokens: CONFIG_PROFILES.seimbang.maxReasoningTokens,
    // Catatan SEC-04: pricingUsdPerMillion dari UI hanya pratinjau lokal, BUKAN otoritas tunggal live budget!
    pricingUsdPerMillion: {
      input: null,
      output: null
    },
    budgetLimits: {
      dailyUsd: CONFIG_PROFILES.seimbang.dailySpendLimitUsd,
      experimentTotalUsd: CONFIG_PROFILES.seimbang.experimentTotalUsd,
      monthlyUsd: CONFIG_PROFILES.seimbang.monthlySpendLimitUsd,
      maxCostPerWorkflowUsd: CONFIG_PROFILES.seimbang.maxCostPerWorkflowUsd,
      maxCostPerRequestUsd: CONFIG_PROFILES.seimbang.maxCostPerRequestUsd,
      maxCallsPerWorkflow: CONFIG_PROFILES.seimbang.maxCallsPerWorkflow
    },
    privacy: {
      zdr: true,
      dataCollection: 'deny',
      providerAllowlist: [...DEFAULT_OPENROUTER_PROVIDER_ALLOWLIST],
      providerIgnore: [],
      allowFallbacks: false,
      strictPrivacyFallbackOnly: true,
      contextMinimization: true
    }
  };
}

export function sanitizeAiConfig(raw, existing = null) {
  const base = existing ? JSON.parse(JSON.stringify(existing)) : createDefaultAiConfig();
  if (!base.liveFeatureFlags) base.liveFeatureFlags = { ...DEFAULT_LIVE_FEATURE_FLAGS };
  if (typeof base.emergencyStop !== 'boolean') base.emergencyStop = false;
  if (typeof base.maxReasoningTokens !== 'number') base.maxReasoningTokens = 0;
  if (!base.budgetLimits) base.budgetLimits = { ...createDefaultAiConfig().budgetLimits };
  if (typeof base.budgetLimits.maxCostPerRequestUsd !== 'number') {
    base.budgetLimits.maxCostPerRequestUsd = CONFIG_PROFILES.seimbang.maxCostPerRequestUsd;
  }
  if (typeof base.budgetLimits.maxCostPerWorkflowUsd !== 'number') {
    base.budgetLimits.maxCostPerWorkflowUsd = CONFIG_PROFILES.seimbang.maxCostPerWorkflowUsd;
  }
  if (typeof base.budgetLimits.experimentTotalUsd !== 'number') {
    base.budgetLimits.experimentTotalUsd = CONFIG_PROFILES.seimbang.experimentTotalUsd;
  }
  if (typeof base.budgetLimits.maxCallsPerWorkflow !== 'number') {
    base.budgetLimits.maxCallsPerWorkflow = CONFIG_PROFILES.seimbang.maxCallsPerWorkflow;
  }

  if (!raw || typeof raw !== 'object') return base;

  const validProviders = new Set(PROVIDER_CATALOG.map((p) => p.id));
  if (typeof raw.activeProvider === 'string' && validProviders.has(raw.activeProvider)) {
    base.activeProvider = raw.activeProvider;
  }
  if (typeof raw.plannedProvider === 'string' && validProviders.has(raw.plannedProvider) && raw.plannedProvider !== 'demo') {
    base.plannedProvider = raw.plannedProvider;
  }
  if (typeof raw.emergencyStop === 'boolean') {
    base.emergencyStop = raw.emergencyStop;
  }

  if (raw.liveFeatureFlags && typeof raw.liveFeatureFlags === 'object') {
    for (const pid of ['openrouter', 'openai', 'anthropic', 'gemini']) {
      if (typeof raw.liveFeatureFlags[pid] === 'boolean') {
        base.liveFeatureFlags[pid] = raw.liveFeatureFlags[pid];
      }
    }
  }

  if (typeof raw.profile === 'string' && CONFIG_PROFILES[raw.profile]) {
    base.profile = raw.profile;
    if (raw.profile !== 'custom' && raw.applyProfileDefaults) {
      const p = CONFIG_PROFILES[raw.profile];
      base.contextWindow = p.contextWindow;
      base.maxInputTokens = p.maxInputTokens;
      base.maxOutputTokens = p.maxOutputTokens;
      base.maxReasoningTokens = p.maxReasoningTokens || 0;
      base.budgetLimits.dailyUsd = p.dailySpendLimitUsd;
      base.budgetLimits.experimentTotalUsd = p.experimentTotalUsd;
      base.budgetLimits.monthlyUsd = p.monthlySpendLimitUsd;
      base.budgetLimits.maxCostPerWorkflowUsd = p.maxCostPerWorkflowUsd;
      base.budgetLimits.maxCostPerRequestUsd = p.maxCostPerRequestUsd;
      base.budgetLimits.maxCallsPerWorkflow = p.maxCallsPerWorkflow;
    }
  }

  if (raw.modelsByAgent && typeof raw.modelsByAgent === 'object') {
    for (const role of ['director', 'guardian', 'author', 'editor', 'auditor']) {
      if (typeof raw.modelsByAgent[role] === 'string') {
        base.modelsByAgent[role] = raw.modelsByAgent[role].trim().slice(0, 120);
      }
    }
  }

  const clampInt = (val, min, max, fallback) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };
  const clampUsd = (val, min, max, fallback) => {
    if (val === null || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Number(n.toFixed(4)))) : fallback;
  };

  if (raw.contextWindow !== undefined) base.contextWindow = clampInt(raw.contextWindow, 4000, 1000000, base.contextWindow);
  if (raw.maxInputTokens !== undefined) base.maxInputTokens = clampInt(raw.maxInputTokens, 1000, base.contextWindow, base.maxInputTokens);
  if (raw.maxOutputTokens !== undefined) base.maxOutputTokens = clampInt(raw.maxOutputTokens, 256, 32000, base.maxOutputTokens);
  if (raw.maxReasoningTokens !== undefined) base.maxReasoningTokens = clampInt(raw.maxReasoningTokens, 0, 32000, base.maxReasoningTokens);

  if (raw.pricingUsdPerMillion && typeof raw.pricingUsdPerMillion === 'object') {
    base.pricingUsdPerMillion.input = clampUsd(raw.pricingUsdPerMillion.input, 0, 500, base.pricingUsdPerMillion.input);
    base.pricingUsdPerMillion.output = clampUsd(raw.pricingUsdPerMillion.output, 0, 500, base.pricingUsdPerMillion.output);
  }

  if (raw.budgetLimits && typeof raw.budgetLimits === 'object') {
    const d = clampUsd(raw.budgetLimits.dailyUsd, 0, 1000, base.budgetLimits.dailyUsd);
    const exp = clampUsd(raw.budgetLimits.experimentTotalUsd, 0, 1000, base.budgetLimits.experimentTotalUsd);
    const m = clampUsd(raw.budgetLimits.monthlyUsd, 0, 10000, base.budgetLimits.monthlyUsd);
    const wfMax = clampUsd(raw.budgetLimits.maxCostPerWorkflowUsd, 0, 500, base.budgetLimits.maxCostPerWorkflowUsd);
    const reqMax = clampUsd(raw.budgetLimits.maxCostPerRequestUsd, 0, 500, base.budgetLimits.maxCostPerRequestUsd);
    const maxCalls = clampInt(raw.budgetLimits.maxCallsPerWorkflow, 1, 20, base.budgetLimits.maxCallsPerWorkflow);
    if (d !== null) base.budgetLimits.dailyUsd = d;
    if (exp !== null) base.budgetLimits.experimentTotalUsd = exp;
    if (m !== null) base.budgetLimits.monthlyUsd = m;
    if (wfMax !== null) base.budgetLimits.maxCostPerWorkflowUsd = wfMax;
    if (reqMax !== null) base.budgetLimits.maxCostPerRequestUsd = reqMax;
    base.budgetLimits.maxCallsPerWorkflow = maxCalls;
  }

  if (raw.privacy && typeof raw.privacy === 'object') {
    if (typeof raw.privacy.zdr === 'boolean') base.privacy.zdr = raw.privacy.zdr;
    if (raw.privacy.dataCollection === 'deny' || raw.privacy.dataCollection === 'allow') {
      base.privacy.dataCollection = raw.privacy.dataCollection;
    }
    if (Array.isArray(raw.privacy.providerAllowlist)) {
      base.privacy.providerAllowlist = Array.from(new Set(
        raw.privacy.providerAllowlist
          .map((s) => String(s || '').trim().toLowerCase())
          .filter((s) => /^[a-z0-9._-]{2,48}$/.test(s))
      )).slice(0, 20);
    }
    if (Array.isArray(raw.privacy.providerIgnore)) {
      base.privacy.providerIgnore = Array.from(new Set(
        raw.privacy.providerIgnore
          .map((s) => String(s || '').trim().toLowerCase())
          .filter((s) => /^[a-z0-9._-]{2,48}$/.test(s))
      )).slice(0, 20);
    }
    if (typeof raw.privacy.allowFallbacks === 'boolean') base.privacy.allowFallbacks = raw.privacy.allowFallbacks;
    if (typeof raw.privacy.strictPrivacyFallbackOnly === 'boolean') {
      base.privacy.strictPrivacyFallbackOnly = raw.privacy.strictPrivacyFallbackOnly;
    }
    if (typeof raw.privacy.contextMinimization === 'boolean') {
      base.privacy.contextMinimization = raw.privacy.contextMinimization;
    }
  }

  return base;
}

/* ---------- Pemeriksaan Status Rahasia & Feature Flag Server (Zero Secret Exposure) ---------- */

export function resolveProviderFeatureFlags(env = {}, config = null) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const cfgFlags = (config && config.liveFeatureFlags) || {};
  const out = {};
  for (const p of PROVIDER_CATALOG) {
    if (p.id === 'demo') {
      out.demo = { envEnabled: true, configEnabled: true, effectiveEnabled: true };
      continue;
    }
    const envRaw = String(safeEnv[p.featureFlagEnvName] || '').trim().toLowerCase();
    const envEnabled = envRaw === 'true' || envRaw === '1';
    const configEnabled = Boolean(cfgFlags[p.id]);
    // Kedua gerbang (env server + flag konfigurasi) harus aktif secara eksplisit untuk live inference!
    out[p.id] = {
      envName: p.featureFlagEnvName,
      envEnabled,
      configEnabled,
      effectiveEnabled: envEnabled && configEnabled
    };
  }
  return out;
}

export function inspectServerSecrets(env = {}, config = null) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const flags = resolveProviderFeatureFlags(safeEnv, config);
  const hasSecret = (key) => typeof safeEnv[key] === 'string' && safeEnv[key].trim().length >= 8;
  const statuses = {};
  for (const p of PROVIDER_CATALOG) {
    if (p.id === 'demo') {
      statuses[p.id] = {
        configured: true,
        liveFlagEnabled: true,
        status: 'DEMO_MODE',
        secretLocation: 'offline-mock'
      };
    } else {
      const configured = hasSecret(p.secretEnvName);
      const liveFlagEnabled = Boolean(flags[p.id] && flags[p.id].effectiveEnabled);
      let status = 'NOT_CONFIGURED';
      if (configured && liveFlagEnabled) status = 'READY_LIVE_ENABLED';
      else if (configured) status = 'SECRET_PRESENT_FLAG_OFF';
      statuses[p.id] = {
        configured,
        liveFlagEnabled,
        flagState: flags[p.id],
        status,
        secretLocation: `Cloudflare Secret (${p.secretEnvName})`
      };
    }
  }
  return statuses;
}

function getServerApiKey(providerId, env = {}) {
  const meta = PROVIDER_CATALOG.find((p) => p.id === providerId);
  if (!meta || !meta.secretEnvName) return '';
  const raw = env && typeof env[meta.secretEnvName] === 'string' ? env[meta.secretEnvName].trim() : '';
  return raw.length >= 8 ? raw : '';
}

/* ---------- Validasi Model ID & Context Window ---------- */

export function validateModelId(providerId, modelId) {
  if (providerId === 'demo') {
    return { ok: true, normalizedModelId: 'demo-mock-local' };
  }
  const m = String(modelId || '').trim();
  if (!m || m === 'UNCONFIGURED_MODEL_ID') {
    return {
      ok: false,
      code: 'INVALID_MODEL_ID',
      error: `Model ID untuk provider "${providerId}" belum diisi. Pilih atau isi Model ID resmi di AI Control Center.`
    };
  }
  if (m.length > 120 || /\s/.test(m)) {
    return {
      ok: false,
      code: 'INVALID_MODEL_ID',
      error: `Format Model ID "${m.slice(0, 40)}" tidak valid (tidak boleh mengandung spasi atau melebihi 120 karakter).`
    };
  }
  if (providerId === 'openrouter') {
    if (!/^[a-z0-9._-]+\/[a-z0-9._:@-]+$/i.test(m)) {
      return {
        ok: false,
        code: 'INVALID_MODEL_ID',
        error: `Model ID OpenRouter harus berbentuk "vendor/nama-model" (contoh resmi dari katalog OpenRouter).`
      };
    }
  } else if (!/^[a-z0-9._:@\/-]+$/i.test(m)) {
    return {
      ok: false,
      code: 'INVALID_MODEL_ID',
      error: `Model ID "${m}" mengandung karakter yang tidak diizinkan untuk provider "${providerId}".`
    };
  }
  return { ok: true, normalizedModelId: m };
}

export function validateContextWindowFit({ inputTokens = 0, maxOutputTokens = 0, configContextWindow = 64000, modelContextLength = null }) {
  const effectiveWindow = (typeof modelContextLength === 'number' && modelContextLength > 0)
    ? Math.min(configContextWindow, modelContextLength)
    : configContextWindow;
  const required = Math.max(0, Number(inputTokens) || 0) + Math.max(0, Number(maxOutputTokens) || 0);
  if (required > effectiveWindow) {
    return {
      ok: false,
      code: 'CONTEXT_WINDOW_EXCEEDED',
      effectiveWindow,
      requiredTokens: required,
      error: `Total token input + batas output (${required.toLocaleString('id-ID')}) melampaui context window efektif (${effectiveWindow.toLocaleString('id-ID')}).`
    };
  }
  return { ok: true, effectiveWindow, requiredTokens: required };
}

/* ---------- OpenRouter Privacy & Security Policy Validator ---------- */

export function buildOpenRouterRoutingConfig(privacy) {
  const p = privacy || {};
  return {
    zdr: Boolean(p.zdr),
    data_collection: p.dataCollection === 'deny' ? 'deny' : 'allow',
    only: Array.isArray(p.providerAllowlist) ? p.providerAllowlist.slice() : [],
    ignore: Array.isArray(p.providerIgnore) ? p.providerIgnore.slice() : [],
    allow_fallbacks: Boolean(p.allowFallbacks)
  };
}

export function validatePrivacyPolicy({
  providerId,
  config,
  requestedUpstreamSlug = null,
  modelMetadata = null
}) {
  const privacy = (config && config.privacy) || createDefaultAiConfig().privacy;
  const violations = [];

  if (providerId === 'demo') {
    return {
      ok: true,
      code: 'PRIVACY_OK_OFFLINE_DEMO',
      violations: [],
      enforcedRouting: buildOpenRouterRoutingConfig(privacy),
      summary: 'Mode Demo Offline — nol transmisi data eksternal; kebijakan ZDR & data_collection: deny siap untuk aktivasi OpenRouter Tahap 5B.'
    };
  }

  if (privacy.zdr !== true) {
    violations.push('Zero Data Retention (provider.zdr: true) wajib aktif; permintaan diblokir (fail-closed).');
  }
  if (privacy.dataCollection !== 'deny') {
    violations.push('Kebijakan provider.data_collection wajib bernilai "deny"; permintaan diblokir (fail-closed).');
  }
  if (providerId === 'openrouter') {
    if (!Array.isArray(privacy.providerAllowlist) || privacy.providerAllowlist.length === 0) {
      violations.push('OpenRouter provider allowlist (provider.only) tidak boleh kosong agar tidak merutekan ke penyedia tak terverifikasi.');
    }
    if (requestedUpstreamSlug && !privacy.providerAllowlist.includes(String(requestedUpstreamSlug).toLowerCase())) {
      violations.push(`Upstream provider "${requestedUpstreamSlug}" berada di luar allowlist privasi (${privacy.providerAllowlist.join(', ')}).`);
    }
    if (privacy.allowFallbacks && !privacy.strictPrivacyFallbackOnly) {
      violations.push('Fallback otomatis tanpa pembatasan kebijakan privasi ketat ditolak. Aktifkan strictPrivacyFallbackOnly atau matikan allow_fallbacks.');
    }
    if (modelMetadata && modelMetadata.zdrSupported === false) {
      violations.push(`Model "${modelMetadata.id || 'terpilih'}" tidak memiliki endpoint Zero Data Retention (ZDR) yang kompatibel.`);
    }
    const modelUpstreamList = modelMetadata
      ? (Array.isArray(modelMetadata.providers) ? modelMetadata.providers
        : (Array.isArray(modelMetadata.upstreamProviders) ? modelMetadata.upstreamProviders : []))
      : [];
    if (modelUpstreamList.length > 0) {
      const allowedMatch = modelUpstreamList.some((slug) => privacy.providerAllowlist.includes(String(slug).toLowerCase()));
      if (!allowedMatch) {
        violations.push(`Tidak ada upstream provider yang cocok antara model "${modelMetadata.id}" (${modelUpstreamList.join(', ')}) dan allowlist (${privacy.providerAllowlist.join(', ')}).`);
      }
    }
  }

  if (violations.length > 0) {
    return {
      ok: false,
      code: 'PRIVACY_POLICY_VIOLATION',
      violations,
      enforcedRouting: buildOpenRouterRoutingConfig(privacy),
      summary: 'Permintaan dihentikan (fail-closed) karena melanggar kebijakan privasi & ZDR. Sistem menolak fallback ke provider yang kurang aman.'
    };
  }

  return {
    ok: true,
    code: 'PRIVACY_COMPLIANT',
    violations: [],
    enforcedRouting: buildOpenRouterRoutingConfig(privacy),
    summary: `Memenuhi kebijakan ZDR (zdr: true), data_collection: "deny", allowlist [${privacy.providerAllowlist.join(', ')}], allow_fallbacks: ${Boolean(privacy.allowFallbacks)}.`
  };
}

/* ---------- SEC-04: Server-Verified Pricing & Worst-Case Cost Engine ---------- */

export function parseServerVerifiedPricingMap(env = {}) {
  const raw = env && typeof env.AI_VERIFIED_PRICING_JSON === 'string' ? env.AI_VERIFIED_PRICING_JSON.trim() : '';
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function resolveServerVerifiedPricing({
  providerId,
  modelId,
  storedPricing = null,
  env = {},
  serverModelMetadata = null
} = {}) {
  if (providerId === 'demo') {
    return {
      ok: true,
      source: 'offline_demo',
      pricing: { input: 0, output: 0, reasoning: 0 }
    };
  }

  const normalizeEntry = (entry, source) => {
    if (!entry || typeof entry !== 'object') return null;
    const inRate = Number(entry.input ?? entry.inputPerMillion ?? entry.inputUsdPerMillion);
    const outRate = Number(entry.output ?? entry.outputPerMillion ?? entry.outputUsdPerMillion);
    if (!Number.isFinite(inRate) || !Number.isFinite(outRate) || inRate < 0 || outRate < 0) return null;
    const isFreeVerified = Boolean(entry.isFreeTierVerified === true);
    if (inRate === 0 && outRate === 0 && !isFreeVerified) return null;
    const reasonRaw = entry.reasoning ?? entry.reasoningPerMillion ?? entry.reasoningUsdPerMillion;
    const reasonRate = reasonRaw !== null && reasonRaw !== undefined && Number.isFinite(Number(reasonRaw)) && Number(reasonRaw) >= 0
      ? Number(reasonRaw)
      : outRate;
    return {
      ok: true,
      source,
      pricing: {
        input: Number(inRate.toFixed(6)),
        output: Number(outRate.toFixed(6)),
        reasoning: Number(reasonRate.toFixed(6))
      }
    };
  };

  // 1. Metadata hasil discovery server yang tersimpan di AI_CONTROL_DB
  if (storedPricing && storedPricing.verifiedByServer === true) {
    const res = normalizeEntry(storedPricing, storedPricing.source || 'd1_verified_discovery');
    if (res) return res;
  }

  // 2. Server-side verified pricing JSON env (AI_VERIFIED_PRICING_JSON)
  const envMap = parseServerVerifiedPricingMap(env);
  const compositeKey = `${providerId}:${modelId || ''}`;
  if (envMap[compositeKey]) {
    const res = normalizeEntry(envMap[compositeKey], 'server_env_verified_pricing');
    if (res) return res;
  }
  if (modelId && envMap[modelId]) {
    const res = normalizeEntry(envMap[modelId], 'server_env_verified_pricing');
    if (res) return res;
  }

  // 3. Server-internal metadata (bukan input frontend tak tepercaya)
  if (serverModelMetadata && serverModelMetadata.verifiedByServer === true && serverModelMetadata.pricing) {
    const res = normalizeEntry(serverModelMetadata.pricing, serverModelMetadata.pricingSource || 'server_verified_metadata');
    if (res) return res;
  }

  // SEC-04: JANGAN PERNAH mengembalikan $0 bila tarif model live tidak terverifikasi server!
  return {
    ok: false,
    code: 'MODEL_PRICING_UNVERIFIED',
    error: `Tarif resmi terverifikasi server untuk model "${modelId || '(kosong)'}" pada provider "${providerId}" belum tersedia. Jalankan model discovery sisi server atau konfigurasi AI_VERIFIED_PRICING_JSON; permintaan berbayar diblokir (fail-closed) dan tidak boleh dihitung $0.`
  };
}

export function calculateWorstCaseWorkflowCost({
  providerId = 'demo',
  stageInputTokensList = [],
  maxOutputTokens = 0,
  reasoningTokensPerStage = 0,
  maxRetries = 2,
  verifiedPricing = null
} = {}) {
  const list = Array.isArray(stageInputTokensList) && stageInputTokensList.length
    ? stageInputTokensList.map((n) => Math.max(0, Number(n) || 0))
    : [0];
  const stageCount = list.length;
  const outPerStage = Math.max(0, Number(maxOutputTokens) || 0);
  const reasonPerStage = Math.max(0, Number(reasoningTokensPerStage) || 0);
  const retries = Math.max(0, Math.min(3, Math.round(Number(maxRetries) || 0)));
  const retryMultiplier = 1 + retries;

  if (providerId === 'demo') {
    return {
      ok: true,
      worstCaseWorkflowUsd: 0,
      worstCasePerStageUsd: 0,
      singleAttemptWorkflowUsd: 0,
      retryMultiplier: 1,
      stageCount,
      totalInputTokens: list.reduce((a, b) => a + b, 0),
      totalMaxOutputTokens: outPerStage * stageCount,
      totalReasoningTokens: reasonPerStage * stageCount,
      pricingSource: 'offline_demo'
    };
  }

  if (!verifiedPricing || typeof verifiedPricing.input !== 'number' || typeof verifiedPricing.output !== 'number') {
    return {
      ok: false,
      code: 'MODEL_PRICING_UNVERIFIED',
      error: 'Tarif model terverifikasi server wajib tersedia untuk menghitung estimasi biaya terburuk.'
    };
  }

  const inRate = verifiedPricing.input;
  const outRate = verifiedPricing.output;
  const reasonRate = typeof verifiedPricing.reasoning === 'number' ? verifiedPricing.reasoning : outRate;

  let singleAttemptWorkflowUsd = 0;
  let maxSingleStageUsd = 0;
  for (const stageIn of list) {
    const stageCost = ((stageIn / 1e6) * inRate) + ((outPerStage / 1e6) * outRate) + ((reasonPerStage / 1e6) * reasonRate);
    singleAttemptWorkflowUsd += stageCost;
    if (stageCost > maxSingleStageUsd) maxSingleStageUsd = stageCost;
  }

  const worstCaseWorkflowUsd = Number((singleAttemptWorkflowUsd * retryMultiplier).toFixed(6));
  const worstCasePerStageUsd = Number((maxSingleStageUsd * retryMultiplier).toFixed(6));

  return {
    ok: true,
    worstCaseWorkflowUsd,
    worstCasePerStageUsd,
    singleAttemptWorkflowUsd: Number(singleAttemptWorkflowUsd.toFixed(6)),
    retryMultiplier,
    stageCount,
    totalInputTokens: list.reduce((a, b) => a + b, 0),
    totalMaxOutputTokens: outPerStage * stageCount,
    totalReasoningTokens: reasonPerStage * stageCount,
    pricingRatesUsed: { input: inRate, output: outRate, reasoning: reasonRate }
  };
}

export function estimateTokenCost({
  inputTokens = 0,
  outputTokens = 0,
  reasoningTokens = 0,
  providerId = 'demo',
  pricingUsdPerMillion = null
}) {
  if (providerId === 'demo') {
    return {
      currency: 'USD',
      pricingConfigured: true,
      estimatedUsd: 0,
      display: '$0.00 (Demo Mode)'
    };
  }
  const inRate = pricingUsdPerMillion && typeof pricingUsdPerMillion.input === 'number' ? pricingUsdPerMillion.input : null;
  const outRate = pricingUsdPerMillion && typeof pricingUsdPerMillion.output === 'number' ? pricingUsdPerMillion.output : null;
  if (inRate === null || outRate === null) {
    return {
      currency: 'USD',
      pricingConfigured: false,
      estimatedUsd: null,
      display: 'Tarif belum terverifikasi'
    };
  }
  const reasonRate = pricingUsdPerMillion && typeof pricingUsdPerMillion.reasoning === 'number'
    ? pricingUsdPerMillion.reasoning
    : outRate;
  const usd = ((Math.max(0, Number(inputTokens) || 0) / 1e6) * inRate) +
    ((Math.max(0, Number(outputTokens) || 0) / 1e6) * outRate) +
    ((Math.max(0, Number(reasoningTokens) || 0) / 1e6) * reasonRate);
  return {
    currency: 'USD',
    pricingConfigured: true,
    estimatedUsd: Number(usd.toFixed(6)),
    display: `$${usd.toFixed(4)}`
  };
}

/* ---------- Official Wire Request Builders ---------- */

export function buildProviderRequestPayload({ providerId, model, messages, maxOutputTokens, privacy, stream = false }) {
  const safeMessages = Array.isArray(messages) ? messages : [];
  if (providerId === 'openrouter') {
    return {
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      headersMeta: {
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://theworld.my.id',
        'X-Title': 'THE WORLD — Canon & Writing Studio'
      },
      body: {
        model: model || 'UNCONFIGURED_MODEL_ID',
        messages: safeMessages,
        max_tokens: maxOutputTokens,
        stream: Boolean(stream),
        provider: buildOpenRouterRoutingConfig(privacy)
      }
    };
  }
  if (providerId === 'anthropic') {
    const sysParts = safeMessages.filter((m) => m.role === 'system').map((m) => m.content);
    const nonSys = safeMessages.filter((m) => m.role !== 'system').map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '')
    }));
    return {
      endpoint: 'https://api.anthropic.com/v1/messages',
      headersMeta: {
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01'
      },
      body: {
        model: model || 'UNCONFIGURED_MODEL_ID',
        max_tokens: maxOutputTokens,
        ...(sysParts.length ? { system: sysParts.join('\n\n') } : {}),
        messages: nonSys.length ? nonSys : [{ role: 'user', content: '' }],
        ...(stream ? { stream: true } : {})
      }
    };
  }
  if (providerId === 'gemini') {
    const sysParts = safeMessages.filter((m) => m.role === 'system').map((m) => ({ text: String(m.content || '') }));
    const nonSys = safeMessages.filter((m) => m.role !== 'system').map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }]
    }));
    const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    return {
      endpoint: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || 'UNCONFIGURED_MODEL_ID')}:${action}`,
      headersMeta: {
        'Content-Type': 'application/json',
        'User-Agent': 'aistudio-build'
      },
      body: {
        ...(sysParts.length ? { systemInstruction: { parts: sysParts } } : {}),
        contents: nonSys.length ? nonSys : [{ role: 'user', parts: [{ text: '' }] }],
        generationConfig: { maxOutputTokens }
      }
    };
  }
  if (providerId === 'openai') {
    return {
      endpoint: 'https://api.openai.com/v1/responses',
      headersMeta: { 'Content-Type': 'application/json' },
      body: {
        model: model || 'UNCONFIGURED_MODEL_ID',
        input: safeMessages,
        max_output_tokens: maxOutputTokens,
        ...(stream ? { stream: true } : {})
      }
    };
  }
  return {
    endpoint: 'local://mock-provider',
    headersMeta: {},
    body: { model: 'demo-mock-local', messages: safeMessages, max_tokens: maxOutputTokens, stream: Boolean(stream) }
  };
}

function buildAuthHeaders(providerId, apiKey, baseHeaders) {
  const headers = { ...(baseHeaders || {}) };
  if (!apiKey) return headers;
  if (providerId === 'openrouter' || providerId === 'openai') {
    headers.Authorization = `Bearer ${apiKey}`;
  } else if (providerId === 'anthropic') {
    headers['x-api-key'] = apiKey;
  } else if (providerId === 'gemini') {
    headers['x-goog-api-key'] = apiKey;
  }
  return headers;
}

/* ---------- HTTP Error Mapping & Limited Retry ---------- */

function mapUpstreamHttpError(providerId, status, rawBodyText) {
  let detail = '';
  try {
    const parsed = JSON.parse(rawBodyText || '{}');
    detail = (parsed.error && (parsed.error.message || parsed.error)) || parsed.message || '';
  } catch {
    detail = String(rawBodyText || '').slice(0, 180);
  }
  const safeDetail = String(detail || '').replace(/(?:sk-[a-zA-Z0-9_-]+|AIza[0-9A-Za-z_-]+)/g, '[REDACTED]').slice(0, 220);

  if (status === 401 || status === 403) {
    const err = new Error(`Autentikasi ditolak oleh ${providerId} (HTTP ${status}). Periksa secret API key di Cloudflare Secrets.${safeDetail ? ' Detail: ' + safeDetail : ''}`);
    err.code = 'PROVIDER_AUTH_FAILED';
    err.httpStatus = status;
    err.retryable = false;
    return err;
  }
  if (status === 404) {
    const err = new Error(`Model atau endpoint tidak ditemukan pada ${providerId} (HTTP 404).${safeDetail ? ' Detail: ' + safeDetail : ''}`);
    err.code = 'MODEL_NOT_FOUND';
    err.httpStatus = 404;
    err.retryable = false;
    return err;
  }
  if (status === 429) {
    const err = new Error(`Provider ${providerId} mengembalikan batas laju / kuota (HTTP 429).${safeDetail ? ' Detail: ' + safeDetail : ''}`);
    err.code = 'PROVIDER_RATE_LIMITED';
    err.httpStatus = 429;
    err.retryable = true;
    return err;
  }
  if (status === 400 || status === 422) {
    const isPrivacy = /zdr|zero data retention|data_collection|no endpoints found matching your data policy/i.test(safeDetail);
    const err = new Error(
      isPrivacy
        ? `Provider ${providerId} menolak permintaan karena kebijakan privasi ZDR / data_collection tidak terpenuhi (fail-closed).`
        : `Permintaan ditolak oleh ${providerId} (HTTP ${status}).${safeDetail ? ' Detail: ' + safeDetail : ''}`
    );
    err.code = isPrivacy ? 'PRIVACY_POLICY_VIOLATION' : 'PROVIDER_BAD_REQUEST';
    err.httpStatus = status;
    err.retryable = false;
    return err;
  }
  if (status >= 500) {
    const err = new Error(`Gangguan upstream sementara pada ${providerId} (HTTP ${status}).`);
    err.code = 'PROVIDER_UPSTREAM_ERROR';
    err.httpStatus = status;
    err.retryable = true;
    return err;
  }
  const err = new Error(`Kesalahan tidak terduga dari ${providerId} (HTTP ${status}).`);
  err.code = 'PROVIDER_HTTP_ERROR';
  err.httpStatus = status;
  err.retryable = false;
  return err;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      const e = new Error('Permintaan dibatalkan.');
      e.code = 'REQUEST_CANCELLED';
      reject(e);
      return;
    }
    const t = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      const e = new Error('Permintaan dibatalkan.');
      e.code = 'REQUEST_CANCELLED';
      reject(e);
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

/* ---------- Response & SSE Stream Parsers per Official Provider Format ---------- */

function parseNonStreamResponse(providerId, json) {
  if (!json || typeof json !== 'object') {
    const err = new Error(`Respons JSON dari ${providerId} tidak valid.`);
    err.code = 'INVALID_PROVIDER_RESPONSE';
    throw err;
  }

  if (providerId === 'openrouter') {
    const text = json.choices && json.choices[0] && json.choices[0].message ? String(json.choices[0].message.content || '') : '';
    const u = json.usage || {};
    const reasonTok = (u.completion_tokens_details && typeof u.completion_tokens_details.reasoning_tokens === 'number')
      ? u.completion_tokens_details.reasoning_tokens
      : (typeof u.reasoning_tokens === 'number' ? u.reasoning_tokens : 0);
    return {
      outputText: text,
      actualInputTokens: typeof u.prompt_tokens === 'number' ? u.prompt_tokens : null,
      actualOutputTokens: typeof u.completion_tokens === 'number' ? u.completion_tokens : null,
      actualReasoningTokens: reasonTok,
      actualCostUsd: typeof u.cost === 'number' ? u.cost : null,
      providerModelReturned: json.model || null
    };
  }

  if (providerId === 'openai') {
    let text = typeof json.output_text === 'string' ? json.output_text : '';
    if (!text && Array.isArray(json.output)) {
      text = json.output
        .flatMap((o) => (Array.isArray(o.content) ? o.content : []))
        .map((c) => c.text || '')
        .join('');
    }
    const u = json.usage || {};
    const reasonTok = (u.output_tokens_details && typeof u.output_tokens_details.reasoning_tokens === 'number')
      ? u.output_tokens_details.reasoning_tokens
      : 0;
    return {
      outputText: text,
      actualInputTokens: typeof u.input_tokens === 'number' ? u.input_tokens : null,
      actualOutputTokens: typeof u.output_tokens === 'number' ? u.output_tokens : null,
      actualReasoningTokens: reasonTok,
      actualCostUsd: null,
      providerModelReturned: json.model || null
    };
  }

  if (providerId === 'anthropic') {
    const text = Array.isArray(json.content)
      ? json.content.filter((b) => b && b.type === 'text').map((b) => b.text || '').join('')
      : '';
    const u = json.usage || {};
    return {
      outputText: text,
      actualInputTokens: typeof u.input_tokens === 'number' ? u.input_tokens : null,
      actualOutputTokens: typeof u.output_tokens === 'number' ? u.output_tokens : null,
      actualReasoningTokens: typeof u.thinking_tokens === 'number' ? u.thinking_tokens : 0,
      actualCostUsd: null,
      providerModelReturned: json.model || null
    };
  }

  if (providerId === 'gemini') {
    const cand = Array.isArray(json.candidates) ? json.candidates[0] : null;
    const parts = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
    const text = parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('');
    const u = json.usageMetadata || {};
    return {
      outputText: text,
      actualInputTokens: typeof u.promptTokenCount === 'number' ? u.promptTokenCount : null,
      actualOutputTokens: typeof u.candidatesTokenCount === 'number' ? u.candidatesTokenCount : null,
      actualReasoningTokens: typeof u.thoughtsTokenCount === 'number' ? u.thoughtsTokenCount : 0,
      actualCostUsd: null,
      providerModelReturned: json.modelVersion || null
    };
  }

  return { outputText: '', actualInputTokens: null, actualOutputTokens: null, actualReasoningTokens: 0, actualCostUsd: null, providerModelReturned: null };
}

async function parseSseStreamResponse(providerId, response, onChunk = null, signal = null) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const err = new Error(`Stream body dari ${providerId} tidak tersedia.`);
    err.code = 'STREAM_FAILED';
    throw err;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let outputText = '';
  let actualInputTokens = null;
  let actualOutputTokens = null;
  let actualReasoningTokens = 0;
  let actualCostUsd = null;
  let chunkCount = 0;

  try {
    while (true) {
      if (signal && signal.aborted) {
        await reader.cancel().catch(() => {});
        const reason = signal.reason && signal.reason.message;
        const err = new Error(reason === 'REQUEST_TIMEOUT' ? 'Streaming melampaui batas waktu.' : 'Streaming dibatalkan.');
        err.code = reason === 'REQUEST_TIMEOUT' ? 'REQUEST_TIMEOUT' : 'REQUEST_CANCELLED';
        throw err;
      }

      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(':')) continue;
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;

        let evt;
        try {
          evt = JSON.parse(dataStr);
        } catch {
          const err = new Error(`Chunk SSE dari ${providerId} rusak / terpotong.`);
          err.code = 'STREAM_FAILED';
          throw err;
        }

        if (evt.error) {
          const err = new Error(`Kesalahan stream dari ${providerId}: ${evt.error.message || JSON.stringify(evt.error)}`);
          err.code = 'STREAM_FAILED';
          throw err;
        }

        let delta = '';
        if (providerId === 'openrouter') {
          delta = (evt.choices && evt.choices[0] && evt.choices[0].delta && evt.choices[0].delta.content) || '';
          if (evt.usage) {
            if (typeof evt.usage.prompt_tokens === 'number') actualInputTokens = evt.usage.prompt_tokens;
            if (typeof evt.usage.completion_tokens === 'number') actualOutputTokens = evt.usage.completion_tokens;
            if (evt.usage.completion_tokens_details && typeof evt.usage.completion_tokens_details.reasoning_tokens === 'number') {
              actualReasoningTokens = evt.usage.completion_tokens_details.reasoning_tokens;
            }
            if (typeof evt.usage.cost === 'number') actualCostUsd = evt.usage.cost;
          }
        } else if (providerId === 'openai') {
          if (evt.type === 'response.output_text.delta' && typeof evt.delta === 'string') delta = evt.delta;
          if (evt.type === 'response.completed' && evt.response && evt.response.usage) {
            actualInputTokens = evt.response.usage.input_tokens ?? actualInputTokens;
            actualOutputTokens = evt.response.usage.output_tokens ?? actualOutputTokens;
            if (evt.response.usage.output_tokens_details && typeof evt.response.usage.output_tokens_details.reasoning_tokens === 'number') {
              actualReasoningTokens = evt.response.usage.output_tokens_details.reasoning_tokens;
            }
          }
        } else if (providerId === 'anthropic') {
          if (evt.type === 'content_block_delta' && evt.delta && typeof evt.delta.text === 'string') delta = evt.delta.text;
          if (evt.type === 'message_start' && evt.message && evt.message.usage) {
            actualInputTokens = evt.message.usage.input_tokens ?? actualInputTokens;
          }
          if (evt.type === 'message_delta' && evt.usage) {
            actualOutputTokens = evt.usage.output_tokens ?? actualOutputTokens;
          }
        } else if (providerId === 'gemini') {
          const parts = evt.candidates && evt.candidates[0] && evt.candidates[0].content && evt.candidates[0].content.parts;
          if (Array.isArray(parts)) delta = parts.map((p) => p.text || '').join('');
          if (evt.usageMetadata) {
            actualInputTokens = evt.usageMetadata.promptTokenCount ?? actualInputTokens;
            actualOutputTokens = evt.usageMetadata.candidatesTokenCount ?? actualOutputTokens;
            if (typeof evt.usageMetadata.thoughtsTokenCount === 'number') {
              actualReasoningTokens = evt.usageMetadata.thoughtsTokenCount;
            }
          }
        }

        if (delta) {
          chunkCount++;
          outputText += delta;
          if (typeof onChunk === 'function') onChunk({ delta, chunkIndex: chunkCount });
        }
      }
    }
  } catch (err) {
    if (err && (err.code === 'REQUEST_TIMEOUT' || err.code === 'REQUEST_CANCELLED' || err.code === 'STREAM_FAILED')) {
      throw err;
    }
    const wrapped = new Error(`Kegagalan streaming dari ${providerId}: ${(err && err.message) || 'koneksi terputus'}`);
    wrapped.code = 'STREAM_FAILED';
    throw wrapped;
  }

  return {
    outputText,
    actualInputTokens,
    actualOutputTokens,
    actualReasoningTokens,
    actualCostUsd,
    streamedChunks: chunkCount
  };
}

/* ---------- Official Model Discovery (Read-Only, Zero Hardcoded Fabrication) ---------- */

export async function discoverProviderModels({
  providerId,
  env = {},
  config = null,
  fetchImpl = globalThis.fetch,
  signal = null
} = {}) {
  const meta = PROVIDER_CATALOG.find((p) => p.id === providerId);
  if (!meta) return { ok: false, code: 'UNKNOWN_PROVIDER', error: 'Provider tidak dikenal.', models: [] };

  if (providerId === 'demo') {
    return {
      ok: true,
      providerId: 'demo',
      source: 'offline_demo',
      models: [{ id: 'demo-mock-local', name: 'Demo / Mock Local (Offline)', contextLength: 64000, zdrSupported: true }]
    };
  }

  const flags = resolveProviderFeatureFlags(env, config);
  if (!flags[providerId] || !flags[providerId].effectiveEnabled) {
    return {
      ok: false,
      code: 'LIVE_FEATURE_FLAG_DISABLED',
      error: `Model discovery live untuk "${meta.name}" nonaktif secara default (feature flag ${meta.featureFlagEnvName} & konfigurasi belum diaktifkan).`,
      models: []
    };
  }

  const apiKey = getServerApiKey(providerId, env);
  if (!apiKey) {
    return {
      ok: false,
      code: 'NOT_CONFIGURED',
      error: `API key ${meta.secretEnvName} belum tersedia di Cloudflare Secrets.`,
      models: []
    };
  }

  const headers = buildAuthHeaders(providerId, apiKey, {
    Accept: 'application/json',
    ...(providerId === 'anthropic' ? { 'anthropic-version': '2023-06-01' } : {}),
    ...(providerId === 'gemini' ? { 'User-Agent': 'aistudio-build' } : {})
  });

  const res = await fetchImpl(meta.modelsEndpoint, { method: 'GET', headers, signal });
  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    const err = mapUpstreamHttpError(providerId, res.status, raw);
    return { ok: false, code: err.code, error: err.message, models: [] };
  }

  const json = await res.json().catch(() => ({}));
  let models = [];
  if (providerId === 'openrouter' && Array.isArray(json.data)) {
    models = json.data.slice(0, 100).map((m) => ({
      id: String(m.id || ''),
      name: String(m.name || m.id || ''),
      contextLength: typeof m.context_length === 'number' ? m.context_length : null,
      pricing: m.pricing
        ? {
            inputPerMillion: m.pricing.prompt !== undefined && m.pricing.prompt !== null ? Number((Number(m.pricing.prompt) * 1e6).toFixed(4)) : null,
            outputPerMillion: m.pricing.completion !== undefined && m.pricing.completion !== null ? Number((Number(m.pricing.completion) * 1e6).toFixed(4)) : null,
            reasoningPerMillion: m.pricing.internal_reasoning !== undefined && m.pricing.internal_reasoning !== null
              ? Number((Number(m.pricing.internal_reasoning) * 1e6).toFixed(4))
              : null
          }
        : null,
      zdrSupported: typeof m.zdr === 'boolean' ? m.zdr : null,
      upstreamProviders: Array.isArray(m.providers) ? m.providers : (Array.isArray(m.upstream_providers) ? m.upstream_providers : null),
      verifiedByServer: true
    }));
  } else if ((providerId === 'openai' || providerId === 'anthropic') && Array.isArray(json.data)) {
    models = json.data.slice(0, 100).map((m) => ({
      id: String(m.id || ''),
      name: String(m.display_name || m.id || ''),
      contextLength: typeof m.context_length === 'number' ? m.context_length : null,
      pricing: null
    }));
  } else if (providerId === 'gemini' && Array.isArray(json.models)) {
    models = json.models.slice(0, 100).map((m) => ({
      id: String(m.name || '').replace(/^models\//, ''),
      name: String(m.displayName || m.name || ''),
      contextLength: typeof m.inputTokenLimit === 'number' ? m.inputTokenLimit : null,
      pricing: null
    }));
  }

  return {
    ok: true,
    providerId,
    source: 'provider_discovery_api',
    count: models.length,
    models
  };
}

/* ---------- Explicit-Consent Synthetic Test Connection (ZERO Manuscript Data) ---------- */

export async function testProviderConnection({
  providerId,
  explicitConsent = false,
  env = {},
  config = null,
  fetchImpl = globalThis.fetch,
  signal = null
} = {}) {
  const safeCfg = sanitizeAiConfig(config);
  if (safeCfg.emergencyStop) {
    return {
      ok: false,
      status: 503,
      code: 'EMERGENCY_STOP_ACTIVE',
      realManuscriptSent: false,
      error: 'Emergency Stop aktif: seluruh pengujian koneksi dan inference AI diblokir hingga dihentikan oleh pengarang.'
    };
  }
  if (explicitConsent !== true) {
    return {
      ok: false,
      status: 400,
      code: 'EXPLICIT_CONSENT_REQUIRED',
      realManuscriptSent: false,
      error: 'Test Connection memerlukan persetujuan eksplisit pengarang (explicitConsent: true). Tidak ada data naskah asli yang dikirim.'
    };
  }

  const meta = PROVIDER_CATALOG.find((p) => p.id === providerId);
  if (!meta) {
    return { ok: false, status: 400, code: 'UNKNOWN_PROVIDER', realManuscriptSent: false, error: 'Provider tidak dikenal.' };
  }

  if (providerId === 'demo') {
    return {
      ok: true,
      status: 200,
      code: 'DEMO_CONNECTION_OK',
      providerId: 'demo',
      realManuscriptSent: false,
      probeType: 'local_offline_self_check',
      latencyMs: 1,
      message: 'Demo / Mock Provider siap secara lokal tanpa panggilan eksternal dan tanpa biaya.'
    };
  }

  const privacyCheck = validatePrivacyPolicy({ providerId, config: safeCfg });
  if (!privacyCheck.ok) {
    return {
      ok: false,
      status: 422,
      code: 'PRIVACY_POLICY_VIOLATION',
      error: privacyCheck.summary,
      violations: privacyCheck.violations,
      realManuscriptSent: false
    };
  }

  const flags = resolveProviderFeatureFlags(env, safeCfg);
  if (!flags[providerId] || !flags[providerId].effectiveEnabled) {
    return {
      ok: false,
      status: 503,
      code: 'LIVE_FEATURE_FLAG_DISABLED',
      providerId,
      realManuscriptSent: false,
      error: `Feature flag live untuk ${meta.name} masih NONAKTIF (env ${meta.featureFlagEnvName}=false atau sakelar konfigurasi mati). Tidak ada panggilan jaringan eksternal yang dilakukan.`
    };
  }

  const apiKey = getServerApiKey(providerId, env);
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      code: 'NOT_CONFIGURED',
      providerId,
      realManuscriptSent: false,
      error: `Secret ${meta.secretEnvName} belum dikonfigurasi pada Cloudflare Secrets.`
    };
  }

  // Gunakan endpoint GET /models read-only (0 biaya token, 0 teks naskah asli!)
  const started = Date.now();
  const discovery = await discoverProviderModels({ providerId, env, config: safeCfg, fetchImpl, signal });
  const latencyMs = Math.max(1, Date.now() - started);

  if (!discovery.ok) {
    return {
      ok: false,
      status: discovery.code === 'PROVIDER_AUTH_FAILED' ? 401 : 502,
      code: discovery.code,
      providerId,
      realManuscriptSent: false,
      latencyMs,
      error: discovery.error
    };
  }

  return {
    ok: true,
    status: 200,
    code: 'CONNECTION_VERIFIED',
    providerId,
    realManuscriptSent: false,
    probeType: 'read_only_models_discovery',
    modelsDiscovered: discovery.count,
    latencyMs,
    privacyReport: privacyCheck,
    message: `Koneksi ${meta.name} terverifikasi (probe read-only tanpa naskah asli; ${discovery.count} model ditemukan dalam ${latencyMs} ms).`
  };
}

/* ---------- Modular Multi-Provider Adapter Factory (Phase 5A Live-Ready) ---------- */

export function createProviderAdapter(providerId, {
  mockExecutor = null,
  env = {},
  fetchImpl = globalThis.fetch,
  maxRetries = 2,
  retryBaseDelayMs = 40
} = {}) {
  const meta = PROVIDER_CATALOG.find((p) => p.id === providerId) || PROVIDER_CATALOG[PROVIDER_CATALOG.length - 1];

  return {
    id: meta.id,
    name: meta.name,
    meta,
    async invoke({
      model,
      messages,
      maxOutputTokens,
      inputTokensEstimate = 0,
      config,
      signal,
      stream = false,
      onChunk = null,
      requestedUpstreamSlug = null,
      modelMetadata = null,
      stageContext = null
    }) {
      if (signal && signal.aborted) {
        const reason = signal.reason && signal.reason.message;
        const err = new Error(reason === 'REQUEST_TIMEOUT' ? 'Permintaan AI melampaui batas waktu.' : 'Permintaan AI dibatalkan oleh pemanggil.');
        err.code = reason === 'REQUEST_TIMEOUT' ? 'REQUEST_TIMEOUT' : 'REQUEST_CANCELLED';
        throw err;
      }

      const safeCfg = sanitizeAiConfig(config);
      if (safeCfg.emergencyStop) {
        const err = new Error('Emergency Stop aktif: seluruh inference AI dihentikan sementara oleh pengarang.');
        err.code = 'EMERGENCY_STOP_ACTIVE';
        throw err;
      }

      // 1. Validasi kebijakan privasi fail-closed (termasuk kompatibilitas model & routing ZDR)
      const privacyCheck = validatePrivacyPolicy({
        providerId: meta.id,
        config: safeCfg,
        requestedUpstreamSlug,
        modelMetadata
      });
      if (!privacyCheck.ok) {
        const err = new Error(privacyCheck.violations.join(' '));
        err.code = 'PRIVACY_POLICY_VIOLATION';
        err.privacyReport = privacyCheck;
        throw err;
      }

      const wirePayload = buildProviderRequestPayload({
        providerId: meta.id,
        model,
        messages,
        maxOutputTokens,
        privacy: safeCfg.privacy,
        stream
      });

      // 2. Demo Provider atau mockExecutor unit test
      if (meta.id === 'demo') {
        if (typeof mockExecutor === 'function') {
          return await mockExecutor({ providerId: 'demo', wirePayload, privacyCheck, stageContext });
        }
        return {
          providerId: 'demo',
          model: 'demo-mock-local',
          isSimulation: true,
          outputText: '',
          outputTokens: 0,
          actualInputTokens: null,
          actualOutputTokens: null,
          actualCostUsd: 0,
          usageSource: 'demo_mock',
          privacyReport: privacyCheck,
          wirePayload
        };
      }

      if (typeof mockExecutor === 'function') {
        return await mockExecutor({ providerId: meta.id, wirePayload, privacyCheck, stageContext });
      }

      // 3. Gerbang Feature Flag per Provider (default OFF pada Tahap 5A)
      const flags = resolveProviderFeatureFlags(env, safeCfg);
      const apiKey = getServerApiKey(meta.id, env);
      if (!apiKey) {
        const err = new Error(
          `Provider "${meta.name}" berstatus NOT CONFIGURED (${meta.secretEnvName} belum tersedia di Cloudflare Secrets).`
        );
        err.code = 'NOT_CONFIGURED';
        err.wirePayloadPreview = { endpoint: wirePayload.endpoint, providerRouting: wirePayload.body.provider || null };
        throw err;
      }

      if (!flags[meta.id] || !flags[meta.id].effectiveEnabled) {
        const err = new Error(
          `Live inference untuk "${meta.name}" dinonaktifkan oleh feature flag (${meta.featureFlagEnvName} & sakelar provider harus aktif keduanya).`
        );
        err.code = 'LIVE_FEATURE_FLAG_DISABLED';
        err.wirePayloadPreview = { endpoint: wirePayload.endpoint, providerRouting: wirePayload.body.provider || null };
        throw err;
      }

      // 4. Validasi Model ID & Context Window sebelum panggilan jaringan
      const modelCheck = validateModelId(meta.id, model);
      if (!modelCheck.ok) {
        const err = new Error(modelCheck.error);
        err.code = modelCheck.code;
        throw err;
      }

      const ctxCheck = validateContextWindowFit({
        inputTokens: inputTokensEstimate,
        maxOutputTokens,
        configContextWindow: safeCfg.contextWindow,
        modelContextLength: modelMetadata && modelMetadata.contextLength
      });
      if (!ctxCheck.ok) {
        const err = new Error(ctxCheck.error);
        err.code = ctxCheck.code;
        throw err;
      }

      // 5. Panggilan HTTP resmi dengan retry terbatas (hanya error transien 429/5xx/network)
      const headers = buildAuthHeaders(meta.id, apiKey, wirePayload.headersMeta);
      let lastErr = null;
      const attempts = Math.max(1, Number(maxRetries) + 1);

      for (let attempt = 1; attempt <= attempts; attempt++) {
        if (signal && signal.aborted) {
          const reason = signal.reason && signal.reason.message;
          const err = new Error(reason === 'REQUEST_TIMEOUT' ? 'Permintaan AI melampaui batas waktu.' : 'Permintaan AI dibatalkan.');
          err.code = reason === 'REQUEST_TIMEOUT' ? 'REQUEST_TIMEOUT' : 'REQUEST_CANCELLED';
          throw err;
        }

        try {
          const res = await fetchImpl(wirePayload.endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(wirePayload.body),
            signal
          });

          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            const mapped = mapUpstreamHttpError(meta.id, res.status, errText);
            if (mapped.retryable && attempt < attempts) {
              lastErr = mapped;
              await sleep(retryBaseDelayMs * Math.pow(2, attempt - 1), signal);
              continue;
            }
            throw mapped;
          }

          if (stream) {
            const streamed = await parseSseStreamResponse(meta.id, res, onChunk, signal);
            return {
              providerId: meta.id,
              model: modelCheck.normalizedModelId,
              isSimulation: false,
              streamed: true,
              streamedChunks: streamed.streamedChunks,
              outputText: streamed.outputText,
              outputTokens: streamed.actualOutputTokens || 0,
              actualInputTokens: streamed.actualInputTokens,
              actualOutputTokens: streamed.actualOutputTokens,
              actualReasoningTokens: streamed.actualReasoningTokens || 0,
              actualCostUsd: streamed.actualCostUsd,
              providerReportedCostUsd: streamed.actualCostUsd,
              usageSource: (streamed.actualInputTokens !== null || streamed.actualOutputTokens !== null)
                ? 'provider_actual'
                : 'estimated_unverified',
              privacyReport: privacyCheck,
              wirePayload: { endpoint: wirePayload.endpoint, providerRouting: wirePayload.body.provider || null }
            };
          }

          const json = await res.json();
          const parsed = parseNonStreamResponse(meta.id, json);
          return {
            providerId: meta.id,
            model: parsed.providerModelReturned || modelCheck.normalizedModelId,
            isSimulation: false,
            streamed: false,
            outputText: parsed.outputText,
            outputTokens: parsed.actualOutputTokens || 0,
            actualInputTokens: parsed.actualInputTokens,
            actualOutputTokens: parsed.actualOutputTokens,
            actualReasoningTokens: parsed.actualReasoningTokens || 0,
            actualCostUsd: parsed.actualCostUsd,
            providerReportedCostUsd: parsed.actualCostUsd,
            usageSource: (parsed.actualInputTokens !== null || parsed.actualOutputTokens !== null)
              ? 'provider_actual'
              : 'estimated_unverified',
            privacyReport: privacyCheck,
            wirePayload: { endpoint: wirePayload.endpoint, providerRouting: wirePayload.body.provider || null }
          };
        } catch (err) {
          if (err && (err.name === 'AbortError' || err.code === 'REQUEST_TIMEOUT' || err.code === 'REQUEST_CANCELLED')) {
            const reason = signal && signal.reason && signal.reason.message;
            const abortErr = new Error(reason === 'REQUEST_TIMEOUT' ? 'Permintaan AI melampaui batas waktu (timeout).' : 'Permintaan AI dibatalkan.');
            abortErr.code = reason === 'REQUEST_TIMEOUT' ? 'REQUEST_TIMEOUT' : 'REQUEST_CANCELLED';
            throw abortErr;
          }
          if (err && (err.code === 'STREAM_FAILED' || err.retryable === false)) {
            throw err;
          }
          lastErr = err;
          if (attempt < attempts) {
            await sleep(retryBaseDelayMs * Math.pow(2, attempt - 1), signal);
            continue;
          }
          throw err;
        }
      }

      throw lastErr || new Error(`Gagal menghubungi provider ${meta.id}.`);
    }
  };
}
