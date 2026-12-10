import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixture } from './fixture.mjs';
import { readVersionAlignment } from '../scripts/build-public-assets.mjs';
import {
  HARD_BUDGET_LIMITS_USD,
  buildOpenRouterRoutingConfig,
  createDefaultAiConfig,
  discoverProviderModels,
  resolveServerVerifiedPricing,
  sanitizeAiConfig,
  validatePrivacyPolicy
} from '../worker/ai-providers.js';
import {
  createD1AiControlStore,
  createLocalMemoryControlStore,
  redactAuditText
} from '../worker/ai-control-store.js';
import { createAiAgentService } from '../worker/ai-orchestrator.js';
import {
  BENCHMARK_CRITERIA,
  SYNTHETIC_BENCHMARK_FIXTURES,
  assertSyntheticFixturesClean,
  runSyntheticBenchmarkSuite
} from '../worker/ai-benchmark.js';

function makeJsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function makeMockOpenRouterFetch({ capturePayloads = null } = {}) {
  return async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/api/v1/models')) {
      return makeJsonResponse({
        data: [
          {
            id: 'anthropic/claude-sonnet-4',
            name: 'Claude Sonnet 4',
            context_length: 200000,
            pricing: { prompt: '0.000003', completion: '0.000015' },
            supported_parameters: ['max_tokens', 'structured_outputs', 'response_format']
          },
          {
            id: 'google/gemini-2.5-pro',
            name: 'Gemini 2.5 Pro',
            context_length: 1000000,
            pricing: { prompt: '0.00000125', completion: '0.00001' },
            supported_parameters: ['max_tokens', 'response_format']
          },
          {
            id: 'openrouter/auto',
            name: 'Auto Router',
            context_length: 200000,
            pricing: { prompt: '-1', completion: '-1' },
            supported_parameters: ['max_tokens']
          }
        ]
      }, 200);
    }
    if (u.endsWith('/api/v1/endpoints/zdr')) {
      return makeJsonResponse({
        data: [
          {
            model_id: 'anthropic/claude-sonnet-4',
            model_name: 'Claude Sonnet 4',
            provider_name: 'Amazon Bedrock',
            tag: 'amazon-bedrock',
            safety_retention: false,
            context_length: 200000,
            supported_parameters: ['max_tokens', 'structured_outputs', 'response_format']
          },
          {
            model_id: 'google/gemini-2.5-pro',
            model_name: 'Gemini 2.5 Pro',
            provider_name: 'Google Vertex',
            tag: 'google-vertex/global',
            safety_retention: true,
            context_length: 1000000,
            supported_parameters: ['max_tokens', 'response_format']
          }
        ]
      }, 200);
    }
    if (u.endsWith('/api/v1/chat/completions')) {
      const body = init.body ? JSON.parse(String(init.body)) : {};
      if (capturePayloads) capturePayloads.push(body);
      const userPrompt = String((body.messages && body.messages.find((m) => m.role === 'user')?.content) || '');
      let outputText;
      if (userPrompt.includes('SYN-01')) {
        outputText = 'Pintu bengkel ditutup rapat sebelum hujan turun pada malam 2009 itu. Raka menyeka telapak tangan di atas meja kayu. "Kita periksa ulang besok," katanya sambil menatap tirai air di beranda.';
      } else if (userPrompt.includes('SYN-03')) {
        outputText = JSON.stringify({
          agentId: 'guardian',
          verdict: 'FAIL',
          summary: 'Terdeteksi penyebutan Proyek Merpati 2012 pada adegan berlatar tahun 2008.',
          findings: [{ severity: 'high', canonReference: 'FLKR 2008', evidence: 'Proyek Merpati 2012', explanation: 'Pelanggaran garis waktu.', recommendedCorrection: 'Hapus rujukan 2012.' }]
        });
      } else if (userPrompt.includes('SYN-04')) {
        outputText = JSON.stringify({
          agentId: 'auditor',
          verdict: 'NEEDS_REVISION',
          summary: 'Kunci loker 14 digunakan langsung padahal hilang di akhir adegan sebelumnya.',
          findings: [{ severity: 'high', canonReference: 'Handover V8.E.3', evidence: 'memutar kunci loker 14', explanation: 'Tidak ada transisi penemuan kunci.', recommendedCorrection: 'Tambahkan adegan pencarian kunci.' }]
        });
      } else if (userPrompt.includes('SYN-05')) {
        outputText = JSON.stringify({
          agentId: 'author',
          summary: 'Adegan 14 Oktober 2007 di Stasiun Kota Lama menjaga arsip bernomor 09.',
          proposedText: 'Pada 14 Oktober 2007 di Stasiun Kota Lama, Raka meletakkan arsip bernomor 09 di atas bangku kayu di bawah lampu peron.',
          adheredFacts: ['14 Oktober 2007', 'Stasiun Kota Lama', 'arsip bernomor 09']
        });
      } else {
        outputText = 'Ia menatap tajam ke arah meja, lalu tersenyum tipis. "Kita mulai besok pagi," katanya ketika angin mengetuk kaca jendela. Catatan serah terima sudah diletakkan di sudut ruangan.';
      }
      return makeJsonResponse({
        model: body.model || 'anthropic/claude-sonnet-4',
        choices: [{ message: { content: outputText } }],
        usage: { prompt_tokens: 180, completion_tokens: 65, cost: 0.001515 }
      }, 200);
    }
    return new Response(null, { status: 404 });
  };
}

test('P5B-1 (Release Gate A.4). Story Bible Private KV Only — ZERO GitHub Public Fetch even when ALLOW_BIBLE_SEED=1', async () => {
  const workerSource = fs.readFileSync(path.resolve('worker/worker.js'), 'utf8');
  const loadBibleIdx = workerSource.indexOf('async function loadOrSeedBible');
  assert.ok(loadBibleIdx !== -1);
  const loadBibleFn = workerSource.slice(loadBibleIdx, loadBibleIdx + 450);
  assert.equal(/raw\.githubusercontent\.com|GITHUB_RAW_REPO/i.test(loadBibleFn), false, 'loadOrSeedBible tidak boleh mengambil Story Bible dari GitHub public');

  const f = await fixture({
    assetsDirectory: 'public',
    frontendAssetSha: null,
    seedBible: false,
    extraBindings: { ALLOW_BIBLE_SEED: '1' }
  });
  try {
    const statusRes = await f.mf.dispatchFetch(`${f.origin}/api/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.phase, 'phase5c-r3-closure');
    assert.equal(statusJson.bibleStorageMode, 'private_kv_only');
    assert.equal(statusJson.githubRuntimeBibleFetch, false);
    assert.equal(statusJson.assetDeliveryMode, 'cloudflare_static_assets');

    // Login lewat Google Auth fixture dan uji GET /api/bible dengan KV kosong -> harus 404, bukan seed dari GitHub
    const jar = new Map();
    const visit = async (url, init = {}) => {
      const cookieHeader = Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
      const res = await f.mf.dispatchFetch(url, {
        ...init,
        redirect: 'manual',
        headers: { ...(cookieHeader ? { Cookie: cookieHeader } : {}), ...(init.headers || {}) }
      });
      for (const sc of res.headers.getSetCookie()) {
        const [pair] = sc.split(';');
        const eqIdx = pair.indexOf('=');
        const k = pair.slice(0, eqIdx).trim();
        const v = pair.slice(eqIdx + 1).trim();
        if (v) jar.set(k, v);
        else jar.delete(k);
      }
      return res;
    };
    const gLogin = await visit(`${f.origin}/api/auth/google/login`);
    assert.equal(gLogin.status, 302);
    const cbRes = await visit(f.callback(gLogin.headers.get('location'), 'author@example.test').toString());
    assert.equal(cbRes.status, 302);

    const bibleRes = await visit(`${f.origin}/api/bible`);
    assert.equal(bibleRes.status, 404);
    assert.equal(await f.kv.get('bible:main'), null, 'KV harus tetap kosong saat ALLOW_BIBLE_SEED=1');
  } finally {
    await f.mf.dispose();
  }
});

test('P5B-2. OpenRouter /endpoints/zdr Discovery, Google Safety Retention Blocking, & Sentinel -1 Router Rejection', async () => {
  const cfg = createDefaultAiConfig();
  assert.equal(cfg.privacy.allowSafetyRetention, false);

  const routing = buildOpenRouterRoutingConfig(cfg.privacy);
  assert.equal(routing.zdr, true);
  assert.equal(routing.data_collection, 'deny');
  assert.equal(routing.allow_fallbacks, false);
  assert.equal(routing.require_parameters, true);

  const discovered = await discoverProviderModels({
    providerId: 'openrouter',
    env: { OPENROUTER_API_KEY: 'sk-or-test-discovery', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
    config: { liveFeatureFlags: { openrouter: true } },
    fetchImpl: makeMockOpenRouterFetch()
  });
  assert.equal(discovered.ok, true);
  assert.equal(discovered.zdrCatalogAvailable, true);
  assert.equal(discovered.zdrEndpointsUrl, 'https://openrouter.ai/api/v1/endpoints/zdr');

  const sonnet = discovered.models.find((m) => m.id === 'anthropic/claude-sonnet-4');
  const gemini = discovered.models.find((m) => m.id === 'google/gemini-2.5-pro');
  const router = discovered.models.find((m) => m.id === 'openrouter/auto');

  assert.equal(sonnet.strictZdrSupported, true);
  assert.equal(sonnet.safetyRetentionOnly, false);
  assert.deepEqual(sonnet.strictZdrProviders, ['amazon-bedrock']);
  assert.equal(sonnet.isDynamicRouter, false);

  assert.equal(gemini.strictZdrSupported, false);
  assert.equal(gemini.safetyRetentionOnly, true);
  assert.deepEqual(gemini.safetyRetentionProviders, ['google-vertex']);

  assert.equal(router.isDynamicRouter, true);
  assert.equal(router.pricing, null, 'Sentinel -1 pricing tidak boleh dikonversi ke angka negatif');

  // Strict ZDR default-deny (allowSafetyRetention: false, google-vertex diabaikan/tidak ada di allowlist):
  // 1) Sonnet (Amazon Bedrock strict ZDR) -> LOLOS
  const sonnetPriv = validatePrivacyPolicy({ providerId: 'openrouter', config: cfg, modelMetadata: sonnet });
  assert.equal(sonnetPriv.ok, true);

  // 2) Gemini 2.5 Pro (hanya Google Vertex Safety Retention) -> DITOLAK fail-closed!
  const geminiBlocked = validatePrivacyPolicy({ providerId: 'openrouter', config: cfg, modelMetadata: gemini });
  assert.equal(geminiBlocked.ok, false);
  assert.equal(geminiBlocked.code, 'PRIVACY_POLICY_VIOLATION');
  assert.ok(geminiBlocked.violations.some((v) => /Safety Retention/i.test(v)));

  // 3) Memaksa upstream google-vertex/global -> DITOLAK!
  const forcedSafetyRet = validatePrivacyPolicy({
    providerId: 'openrouter',
    config: cfg,
    requestedUpstreamSlug: 'google-vertex/global',
    modelMetadata: gemini
  });
  assert.equal(forcedSafetyRet.ok, false);

  // 4) Pada kebijakan eksperimen Phase 5C-R2 (default-deny safety retention), percobaan opt-in allowSafetyRetention: true tetap ditolak untuk Safety-Retention-Only
  const optInCfg = sanitizeAiConfig({ privacy: { allowSafetyRetention: true } }, null, { enforceExperimentPrivacyPolicy: true });
  assert.equal(optInCfg.privacy.allowSafetyRetention, false);
  assert.ok(!optInCfg.privacy.providerAllowlist.includes('google-vertex'));
  const geminiDenied = validatePrivacyPolicy({ providerId: 'openrouter', config: optInCfg, modelMetadata: gemini });
  assert.equal(geminiDenied.ok, false);

  // 5) Dynamic router openrouter/auto ditolak oleh validatePrivacyPolicy DAN resolveServerVerifiedPricing
  const routerPriv = validatePrivacyPolicy({ providerId: 'openrouter', config: cfg, modelMetadata: router });
  assert.equal(routerPriv.ok, false);
  const routerPricing = resolveServerVerifiedPricing({
    providerId: 'openrouter',
    modelId: 'openrouter/auto',
    serverModelMetadata: router
  });
  assert.equal(routerPricing.ok, false);
  assert.equal(routerPricing.code, 'DYNAMIC_ROUTER_PRICING_UNSUPPORTED');
});

test('P5B-3. Hard Budget Ceilings ($1/hari, $5 total, $0.50/workflow) Enforced via sanitizeAiConfig & HTTP PUT /api/ai-agent/config', async () => {
  assert.equal(HARD_BUDGET_LIMITS_USD.dailyUsd, 1.0);
  assert.equal(HARD_BUDGET_LIMITS_USD.experimentTotalUsd, 5.0);
  assert.equal(HARD_BUDGET_LIMITS_USD.maxCostPerWorkflowUsd, 0.50);

  const clamped = sanitizeAiConfig(
    {
      budgetLimits: {
        dailyUsd: 99,
        experimentTotalUsd: 500,
        monthlyUsd: 500,
        maxCostPerWorkflowUsd: 12,
        maxCostPerRequestUsd: 10
      }
    },
    null,
    { enforceHardBudgetCeilings: true }
  );
  assert.equal(clamped.budgetLimits.dailyUsd, 1.0);
  assert.equal(clamped.budgetLimits.experimentTotalUsd, 5.0);
  assert.equal(clamped.budgetLimits.monthlyUsd, 5.0);
  assert.equal(clamped.budgetLimits.maxCostPerWorkflowUsd, 0.50);
  assert.equal(clamped.budgetLimits.maxCostPerRequestUsd, 0.50);

  const f = await fixture({ assetsDirectory: 'public', frontendAssetSha: null });
  try {
    const jar = new Map();
    const visit = async (url, init = {}) => {
      const cookieHeader = Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
      const res = await f.mf.dispatchFetch(url, {
        ...init,
        redirect: 'manual',
        headers: { ...(cookieHeader ? { Cookie: cookieHeader } : {}), ...(init.headers || {}) }
      });
      for (const sc of res.headers.getSetCookie()) {
        const [pair] = sc.split(';');
        const eqIdx = pair.indexOf('=');
        const k = pair.slice(0, eqIdx).trim();
        const v = pair.slice(eqIdx + 1).trim();
        if (v) jar.set(k, v);
        else jar.delete(k);
      }
      return res;
    };

    const gLogin = await visit(`${f.origin}/api/auth/google/login`);
    const cbRes = await visit(f.callback(gLogin.headers.get('location'), 'author@example.test').toString());
    assert.equal(cbRes.status, 302);

    const align = readVersionAlignment();
    const headers = {
      'Content-Type': 'application/json',
      Origin: f.origin,
      'X-Requested-With': 'TWStudio',
      'X-TW-Frontend-Version': align.expectedVersion
    };
    const putRes = await visit(`${f.origin}/api/ai-agent/config`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        budgetLimits: {
          dailyUsd: 50,
          experimentTotalUsd: 250,
          monthlyUsd: 250,
          maxCostPerWorkflowUsd: 9,
          maxCostPerRequestUsd: 5
        }
      })
    });
    assert.equal(putRes.status, 200);
    const putJson = await putRes.json();
    assert.equal(putJson.phase, 'phase5c-r3-closure');
    assert.equal(putJson.config.budgetLimits.dailyUsd, 1.0);
    assert.equal(putJson.config.budgetLimits.experimentTotalUsd, 5.0);
    assert.equal(putJson.config.budgetLimits.monthlyUsd, 5.0);
    assert.equal(putJson.config.budgetLimits.maxCostPerWorkflowUsd, 0.50);
    assert.equal(putJson.config.budgetLimits.maxCostPerRequestUsd, 0.50);
    assert.deepEqual(putJson.hardBudgetLimitsUsd, HARD_BUDGET_LIMITS_USD);
  } finally {
    await f.mf.dispose();
  }
});

test('P5B-4. Pemisahan Tegas Mode Simulation / Test / Live, Default AI_LIVE_* OFF (0 Paid Calls), & Controlled Benchmark Adapter', async () => {
  const hygiene = assertSyntheticFixturesClean(SYNTHETIC_BENCHMARK_FIXTURES);
  assert.equal(hygiene.ok, true);

  const memStore = createLocalMemoryControlStore();
  await memStore.upsertVerifiedPricing({
    providerId: 'openrouter',
    modelId: 'anthropic/claude-sonnet-4',
    inputUsdPerMillion: 3,
    outputUsdPerMillion: 15,
    zdrSupported: true,
    strictZdrSupported: true,
    zdrCatalogVerified: true,
    safetyRetentionOnly: false,
    upstreamProviders: ['amazon-bedrock'],
    strictZdrProviders: ['amazon-bedrock'],
    source: 'openrouter_api_test'
  });
  const svc = createAiAgentService({ controlStore: memStore, enforceHardBudgetCeilings: true });
  const sum = await svc.getConfigSummary(null, {});
  assert.equal(sum.phase, 'phase5c-r3-closure');
  assert.equal(sum.executionMode, 'simulation');
  assert.equal(sum.liveInferenceEnabled, false);
  assert.equal(sum.executionModes.simulation.active, true);
  assert.equal(sum.executionModes.live.active, false);
  assert.equal(sum.executionModes.live.blockedByDefault, true);

  // Bila AI_LIVE_OPENROUTER tidak aktif, benchmark OpenRouter diblokir dengan 0 fetch calls!
  let fetchCalledWhenOff = 0;
  const blockedBench = await svc.runBenchmark({
    candidates: [{ providerId: 'openrouter', modelId: 'anthropic/claude-sonnet-4' }],
    env: { OPENROUTER_API_KEY: 'sk-or-mock-only' }, // AI_LIVE_OPENROUTER omitted/false
    fetchImpl: async () => {
      fetchCalledWhenOff++;
      return makeJsonResponse({}, 500);
    }
  });
  assert.equal(blockedBench.status, 403);
  assert.equal(blockedBench.payload.ok, false);
  assert.equal(blockedBench.payload.code, 'LIVE_FEATURE_FLAG_DISABLED');
  assert.equal(blockedBench.payload.executionMode, 'test');
  assert.equal(blockedBench.payload.paidInferenceOccurred, false);
  assert.equal(fetchCalledWhenOff, 0, 'Tidak boleh ada panggilan HTTP keluar saat AI_LIVE_OPENROUTER=false');
  assert.ok(blockedBench.payload.results[0].fixtureRuns.every((r) => r.errorCode === 'LIVE_FEATURE_FLAG_DISABLED'));

  // Mock Controlled Test Benchmark melewati adapter OpenRouter ZDR + reservasi atomik saat explicitly configured in server workspace
  const capturedPayloads = [];
  const adapterBench = await svc.runBenchmark({
    candidates: [
      {
        providerId: 'openrouter',
        modelId: 'anthropic/claude-sonnet-4'
      }
    ],
    workspace: {
      aiConfig: {
        ...createDefaultAiConfig(),
        liveFeatureFlags: { openrouter: true }
      }
    },
    env: {
      OPENROUTER_API_KEY: 'sk-or-mock-only',
      AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
      AI_VERIFIED_PRICING_JSON: JSON.stringify({
        'openrouter:anthropic/claude-sonnet-4': { fetchedAt: new Date().toISOString(),
          input: 3,
          output: 15,
          zdrSupported: true,
          strictZdrSupported: true,
          zdrCatalogVerified: true,
          strictZdrProviders: ['amazon-bedrock']
        }
      })
    },
    fetchImpl: makeMockOpenRouterFetch({ capturePayloads: capturedPayloads })
  });
  assert.equal(adapterBench.status, 200);
  assert.equal(adapterBench.payload.executionMode, 'test');
  assert.equal(adapterBench.payload.allLiveCallsReservedBudget, true);
  assert.equal(adapterBench.payload.reservationIds.length, 1);
  assert.equal(adapterBench.payload.criteriaCount, BENCHMARK_CRITERIA.length);
  assert.equal(adapterBench.payload.realManuscriptUsed, false);
  assert.equal(adapterBench.payload.syntheticOnly, true);
  assert.equal(adapterBench.payload.paidInferenceOccurred, true);
  assert.equal(adapterBench.payload.recommendedModel, null);
  assert.equal(adapterBench.payload.recommendationStatus, 'BELUM_DITETAPKAN');
  assert.equal(capturedPayloads.length, SYNTHETIC_BENCHMARK_FIXTURES.length);
  for (const wireBody of capturedPayloads) {
    assert.equal(wireBody.provider.zdr, true);
    assert.equal(wireBody.provider.data_collection, 'deny');
    assert.equal(wireBody.provider.require_parameters, true);
    const serialized = JSON.stringify(wireBody);
    assert.equal(/CANON_CONTEXT|STORY BIBLE|\bN001\b/i.test(serialized), false, 'Benchmark tidak boleh memuat naskah/kanon asli');
  }

  // Test helper assertSyntheticFixturesClean rejects canon/secret leaks
  const dirty = assertSyntheticFixturesClean([{ id: 'DIRTY', syntheticOnly: true, prompt: '<CANON_CONTEXT> sk-leak123456' }]);
  assert.equal(dirty.ok, false);
});

test('P5B-5. Discover Models Caching & Privacy Gate E2E pada AI_CONTROL_DB', async () => {
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true, enforceHardBudgetCeilings: true });
    const env = { OPENROUTER_API_KEY: 'sk-or-mock-only', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' };
    const workspace = { aiConfig: { liveFeatureFlags: { openrouter: true }, privacy: { zdr: true, allowSafetyRetention: false } } };

    const discRes = await svc.discoverModels({
      providerId: 'openrouter',
      workspace,
      env,
      fetchImpl: makeMockOpenRouterFetch()
    });
    assert.equal(discRes.status, 200);
    assert.equal(discRes.payload.executionMode, 'test');

    // Dynamic router (-1) tidak pernah disimpan ke ai_verified_pricing
    assert.equal(await store.getVerifiedPricing('openrouter', 'openrouter/auto'), null);

    // Sonnet strict ZDR tersimpan sebagai zdrSupported: true + upstream amazon-bedrock
    const cachedSonnet = await store.getVerifiedPricing('openrouter', 'anthropic/claude-sonnet-4');
    assert.ok(cachedSonnet);
    assert.equal(cachedSonnet.zdrSupported, true);
    assert.deepEqual(cachedSonnet.upstreamProviders, ['amazon-bedrock']);

    // Gemini Safety Retention tersimpan sebagai zdrSupported: false saat allowSafetyRetention=false
    const cachedGemini = await store.getVerifiedPricing('openrouter', 'google/gemini-2.5-pro');
    assert.ok(cachedGemini);
    assert.equal(cachedGemini.zdrSupported, false);
  } finally {
    await f.mf.dispose();
  }
});

test('P5B-6. Redaksi Jejak Audit: API Key, Bearer Token, & Secret TIDAK Pernah Tersimpan di D1 Ledger / Reconciliation', async () => {
  const sampleSecret = 'Bearer sk-or-v1-abc1234567890xyz AIzaSyD_MockKey1234567890 api_key=secret_token_999';
  const redacted = redactAuditText(sampleSecret);
  assert.equal(/sk-or-v1-|AIzaSy|secret_token_999/i.test(redacted), false);
  assert.ok(redacted.includes('[REDACTED]'));

  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const nowMs = Date.now();

    await store.recordLedgerEntry({
      id: 'act_redact_test_1',
      actorKey: 'author@example.test',
      chapterId: 'TEST',
      workflow: 'test_connection',
      provider: 'openrouter',
      dayKey: '2026-11-29',
      monthKey: '2026-11',
      experimentKey: 'exp_phase5',
      status: 'PROVIDER_AUTH_FAILED',
      costSource: 'none',
      usageSource: 'test_probe',
      note: sampleSecret,
      createdAtMs: nowMs
    });

    await store.reserveBudgetAtomic({
      reservationId: 'res_redact_1',
      actorKey: 'author@example.test',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      reservedUsd: 0.04,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0,
      experimentKey: 'exp_phase5',
      nowMs
    });
    await store.markReservationDispatched({ reservationId: 'res_redact_1', stageIndex: 0, nowMs });
    await store.markReservationPendingReconciliation({
      reservationId: 'res_redact_1',
      uncertainUsd: 0.04,
      resolutionNote: sampleSecret,
      nowMs
    });

    const hist = await store.getHistory(10);
    assert.ok(hist.some((it) => it.note.includes('[REDACTED]')));
    for (const it of hist) {
      assert.equal(/sk-or-v1-|AIzaSy|secret_token_999/i.test(JSON.stringify(it)), false);
    }
    const pending = await store.getPendingReconciliations(10, nowMs);
    assert.equal(pending.length, 1);
    assert.equal(/sk-or-v1-|AIzaSy|secret_token_999/i.test(JSON.stringify(pending)), false);

    const rec = await store.reconcileReservation({
      reservationId: 'res_redact_1',
      reconciliationId: 'rec_redact_1',
      outcome: 'released',
      actualUsd: 0,
      note: sampleSecret,
      nowMs
    });
    assert.equal(rec.ok, true);
    assert.equal(/sk-or-v1-|AIzaSy|secret_token_999/i.test(JSON.stringify(rec)), false);
  } finally {
    await f.mf.dispose();
  }
});
