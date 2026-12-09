import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixture } from './fixture.mjs';
import { parseJsonc, verifyPublicAssetsAndConfigs } from '../scripts/build-public-assets.mjs';
import { buildStagingSyntheticBundle } from '../scripts/seed-staging-synthetic.mjs';
import { createD1AiControlStore } from '../worker/ai-control-store.js';
import {
  buildOpenRouterRoutingConfig,
  createDefaultAiConfig,
  createProviderAdapter,
  sanitizeAiConfig,
  validatePrivacyPolicy
} from '../worker/ai-providers.js';
import { createAiAgentService } from '../worker/ai-orchestrator.js';
import {
  BENCHMARK_VERSION,
  SYNTHETIC_BENCHMARK_FIXTURES,
  assertSyntheticFixturesClean,
  runSyntheticBenchmarkSuite
} from '../worker/ai-benchmark.js';
import {
  OPENROUTER_SMOKE_HARD_MAX_USD,
  PROPOSED_OPENROUTER_SMOKE_MODEL,
  buildOpenRouterSmokeTestPlan,
  runOpenRouterSmokePlan
} from '../worker/ai-smoke.js';

function makeJsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function makeSmokeMockOpenRouterFetch({ capturePayloads = null } = {}) {
  return async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/api/v1/models')) {
      return makeJsonResponse({
        data: [
          {
            id: 'openai/gpt-4.1-nano',
            name: 'OpenAI: GPT-4.1 Nano',
            context_length: 1000000,
            pricing: { prompt: '0.0000001', completion: '0.0000004' },
            supported_parameters: ['max_tokens', 'response_format', 'structured_outputs']
          },
          {
            id: 'google/gemini-2.5-pro',
            name: 'Google: Gemini 2.5 Pro',
            context_length: 1000000,
            pricing: { prompt: '0.00000125', completion: '0.00001' },
            supported_parameters: ['max_tokens', 'response_format']
          }
        ]
      }, 200);
    }
    if (u.endsWith('/api/v1/endpoints/zdr')) {
      return makeJsonResponse({
        data: [
          {
            model_id: 'openai/gpt-4.1-nano',
            model_name: 'OpenAI: GPT-4.1 Nano',
            provider_name: 'Azure',
            tag: 'azure',
            safety_retention: false,
            context_length: 1000000,
            supported_parameters: ['max_tokens', 'response_format', 'structured_outputs']
          },
          {
            model_id: 'google/gemini-2.5-pro',
            model_name: 'Google: Gemini 2.5 Pro',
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
      let content = '';
      if (userPrompt.includes('SYN-01')) {
        content = 'Pintu bengkel ditutup sebelum hujan turun pada malam 2009 itu. Raka menaruh kunci pas di atas meja kayu sambil menatap air hujan. "Besok kita periksa lagi," ujarnya.';
      } else if (userPrompt.includes('SYN-03')) {
        content = JSON.stringify({
          agentId: 'guardian',
          verdict: 'FAIL',
          summary: 'Terdeteksi penyebutan Proyek Merpati 2012 pada adegan berlatar tahun 2008.',
          findings: [
            {
              severity: 'high',
              canonReference: 'FLKR Sintetis 2008',
              evidence: 'Proyek Merpati yang baru akan disahkan empat tahun lagi',
              explanation: 'Melanggar batas pengetahuan tahun 2008 karena Proyek Merpati baru dimulai pada 2012.',
              recommendedCorrection: 'Hapus rujukan Proyek Merpati 2012.'
            }
          ]
        });
      } else if (userPrompt.includes('SYN-04')) {
        content = JSON.stringify({
          agentId: 'auditor',
          verdict: 'NEEDS_REVISION',
          summary: 'Kunci loker 14 dipakai langsung meski hilang pada akhir adegan sebelumnya.',
          findings: [
            {
              severity: 'high',
              canonReference: 'Handover V8.E.3',
              evidence: 'Dimas langsung memutar kunci loker 14',
              explanation: 'Jangkar serah terima menyatakan kunci loker 14 hilang di parkiran.',
              recommendedCorrection: 'Tambahkan transisi penemuan kunci.'
            }
          ]
        });
      } else if (userPrompt.includes('SYN-05')) {
        content = JSON.stringify({
          agentId: 'author',
          summary: 'Adegan 14 Oktober 2007 di Stasiun Kota Lama menjaga arsip bernomor 09.',
          proposedText: 'Pada malam 14 Oktober 2007 di Stasiun Kota Lama, Raka menyimpan arsip bernomor 09 ke dalam tas kulit tanpa sepatah kata.',
          adheredFacts: ['14 Oktober 2007', 'Stasiun Kota Lama', 'arsip bernomor 09']
        });
      } else {
        content = 'Ia menatap tajam ke arah meja, lalu tersenyum tipis. "Kita mulai besok pagi," katanya ketika hujan mengetuk kaca. Catatan serah terima disimpan di sudut meja.';
      }
      return makeJsonResponse({
        model: body.model || 'openai/gpt-4.1-nano',
        choices: [{ message: { content } }],
        usage: { prompt_tokens: 240, completion_tokens: 95, cost: 0.000062 }
      }, 200);
    }
    return new Response(null, { status: 404 });
  };
}

test('P5C-1. Konfigurasi Isolated Staging (wrangler.staging.jsonc), Synthetic Canon/Manuscript, & Worker /api/status', async () => {
  const verify = verifyPublicAssetsAndConfigs();
  assert.equal(verify.ok, true, `verifyPublicAssetsAndConfigs gagal:\n${verify.errors.join('\n')}`);

  const stageCfg = parseJsonc(path.resolve('wrangler.staging.jsonc'));
  assert.equal(stageCfg.name, 'the-world-studio-staging');
  assert.equal(stageCfg.workers_dev, false);
  assert.equal(stageCfg.routes, undefined, 'Staging tidak boleh memiliki custom domain atau routes production');
  assert.equal(stageCfg.assets.directory, './public');
  assert.equal(stageCfg.assets.binding, 'ASSETS');
  assert.equal(stageCfg.assets.run_worker_first, true);
  assert.equal(stageCfg.vars.ENVIRONMENT, 'staging');
  assert.equal(stageCfg.vars.SYNTHETIC_ONLY, 'true');
  assert.equal(stageCfg.vars.PIN_AUTH_DISABLED, 'true');
  assert.equal(stageCfg.vars.CF_ACCESS_ENABLED, 'true');
  assert.equal(stageCfg.vars.MCP_OAUTH_DIAGNOSTICS, '0');
  assert.equal(stageCfg.vars.AI_LIVE_OPENROUTER, 'false');
  assert.equal(stageCfg.vars.AI_LIVE_OPENAI, 'false');
  assert.equal(stageCfg.vars.AI_LIVE_ANTHROPIC, 'false');
  assert.equal(stageCfg.vars.AI_LIVE_GEMINI, 'false');

  const authDb = stageCfg.d1_databases.find((d) => d.binding === 'AUTH_DB');
  const ctrlDb = stageCfg.d1_databases.find((d) => d.binding === 'AI_CONTROL_DB');
  const kv = stageCfg.kv_namespaces.find((k) => k.binding === 'TW_KV');
  assert.equal(authDb.database_name, 'the-world-auth-staging');
  assert.notEqual(authDb.database_id, 'e8268c28-0281-414a-bdaa-c046e49364f5');
  assert.equal(ctrlDb.database_name, 'the-world-ai-control-staging');
  assert.equal(ctrlDb.migrations_dir, 'migrations/ai-control');
  assert.ok(kv && kv.id !== '919b8407f0ca454c9aeede3d3527a4c6');

  // Synthetic seeder terisolasi dari data/bible.md
  const synthBundle = buildStagingSyntheticBundle();
  assert.equal(synthBundle.syntheticOnly, true);
  assert.equal(synthBundle.productionDataCopied, false);
  assert.ok(synthBundle.bibleMarkdown.includes('SYNTHETIC CANON STAGING'));
  assert.equal(/228\.?938|550 bab/i.test(synthBundle.bibleMarkdown), false);

  // Uji Worker staging bindings di Miniflare
  const f = await fixture({
    assetsDirectory: 'public',
    frontendAssetSha: null,
    seedBible: false,
    extraBindings: {
      ENVIRONMENT: 'staging',
      SYNTHETIC_ONLY: 'true',
      PIN_AUTH_DISABLED: 'true'
    }
  });
  try {
    await f.kv.put(synthBundle.bibleKey, synthBundle.bibleMarkdown);
    const statusRes = await f.mf.dispatchFetch(`${f.origin}/api/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.phase, 'phase5c-r3-closure');
    assert.equal(statusJson.environment, 'staging');
    assert.equal(statusJson.syntheticOnly, true);
    assert.equal(statusJson.pinAllowed, false);
    assert.equal(statusJson.bibleStorageMode, 'private_kv_only');
    assert.equal(statusJson.githubRuntimeBibleFetch, false);
  } finally {
    await f.mf.dispose();
  }
});

test('P5C-2. Budget $1/hari, $5 Experiment Total Tidak Reset Bulanan, Pending Reconciliation, & Atomic Idempotency Lintas Instance', async () => {
  const f = await fixture();
  try {
    const storeA = createD1AiControlStore(f.aiControlDb);
    const storeB = createD1AiControlStore(f.aiControlDb);

    // Simulasikan pengeluaran kumulatif $4.85 di akhir bulan Nov 2026 (2026-11-25 s.d. 2026-11-30)
    const novDates = [
      Date.UTC(2026, 10, 25, 10, 0, 0),
      Date.UTC(2026, 10, 26, 10, 0, 0),
      Date.UTC(2026, 10, 27, 10, 0, 0),
      Date.UTC(2026, 10, 28, 10, 0, 0),
      Date.UTC(2026, 10, 29, 10, 0, 0)
    ];
    for (let i = 0; i < novDates.length; i++) {
      const rId = `res_nov_${i}`;
      const r = await storeA.reserveBudgetAtomic({
        reservationId: rId,
        actorKey: 'author@example.test',
        workflowId: 'audit_canon',
        providerId: 'openrouter',
        experimentKey: 'exp_phase5c_staging',
        reservedUsd: 0.97,
        dailyLimitUsd: 1.0,
        experimentLimitUsd: 5.0,
        monthlyLimitUsd: 5.0,
        nowMs: novDates[i]
      });
      assert.equal(r.ok, true);
      await storeA.markReservationDispatched({ reservationId: rId, stageIndex: 1, nowMs: novDates[i] });
      await storeA.settleReservation({
        reservationId: rId,
        status: 'settled',
        actualUsd: 0.97,
        estimatedUsd: 0,
        nowMs: novDates[i] + 500
      });
    }

    // Masuk bulan baru: 1 Desember 2026! Batas harian ($1) & bulanan ($5) untuk 2026-12 segar,
    // TETAPI batas $5 total eksperimen (exp_phase5c_staging) TIDAK BOLEH reset -> hanya tersisa $0.15!
    const dec1Ms = Date.UTC(2026, 11, 1, 9, 0, 0);
    const overExp = await storeB.reserveBudgetAtomic({
      reservationId: 'res_dec_over',
      actorKey: 'author@example.test',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      experimentKey: 'exp_phase5c_staging',
      reservedUsd: 0.20,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0,
      nowMs: dec1Ms
    });
    assert.equal(overExp.ok, false, 'Pagu $5 total tidak boleh otomatis reset saat berganti bulan ke Desember!');
    assert.ok(['GLOBAL_LIFETIME_LIMIT_EXCEEDED', 'EXPERIMENT_LIMIT_EXCEEDED'].includes(overExp.reason));

    // Reservasi $0.15 masih masuk sisa pagu $5.00 eksperimen
    const withinExp = await storeB.reserveBudgetAtomic({
      reservationId: 'res_dec_ok',
      actorKey: 'author@example.test',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      experimentKey: 'exp_phase5c_staging',
      reservedUsd: 0.15,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0,
      ttlMs: 400,
      nowMs: dec1Ms
    });
    assert.equal(withinExp.ok, true);

    // Simulasi timeout setelah dispatch: TTL habis + expireStaleReservations -> tetap pending_reconciliation ($0.15 tertahan), BUKAN $0 released!
    await storeB.markReservationDispatched({ reservationId: 'res_dec_ok', stageIndex: 1, nowMs: dec1Ms + 10 });
    await storeA.expireStaleReservations(dec1Ms + 2000);
    const afterExpire = await storeA.getReservation('res_dec_ok');
    assert.equal(afterExpire.status, 'pending_reconciliation');

    const blockedByPending = await storeA.reserveBudgetAtomic({
      reservationId: 'res_dec_after_pending',
      actorKey: 'author@example.test',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      experimentKey: 'exp_phase5c_staging',
      reservedUsd: 0.05,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0,
      nowMs: dec1Ms + 2500
    });
    assert.equal(blockedByPending.ok, false);

    // Rekonsiliasi idempotent lintas instance
    const recFirst = await storeA.reconcileReservation({
      reservationId: 'res_dec_ok',
      reconciliationId: 'rec_dec_ok_1',
      outcome: 'settled',
      actualUsd: 0.05,
      estimatedUsd: 0,
      nowMs: dec1Ms + 3000
    });
    const recReplay = await storeB.reconcileReservation({
      reservationId: 'res_dec_ok',
      reconciliationId: 'rec_dec_ok_1',
      outcome: 'settled',
      actualUsd: 0.05,
      estimatedUsd: 0,
      nowMs: dec1Ms + 3100
    });
    assert.equal(recFirst.ok, true);
    assert.equal(recReplay.alreadyReconciled, true);

    // Klaim idempotency atomik lintas 2 instance dengan payload sama -> 1 sukses, 1 konflik
    const [claim1, claim2] = await Promise.all([
      storeA.claimIdempotencyAtomic({ cacheKey: 'idem:p5c:1', actorKey: 'a', payloadFingerprint: 'fp1', claimToken: 'c1', nowMs: dec1Ms }),
      storeB.claimIdempotencyAtomic({ cacheKey: 'idem:p5c:1', actorKey: 'a', payloadFingerprint: 'fp1', claimToken: 'c2', nowMs: dec1Ms })
    ]);
    assert.equal([claim1.claimed, claim2.claimed].filter(Boolean).length, 1);
  } finally {
    await f.mf.dispose();
  }
});

test('P5C-3. Privacy Fail-Closed, Safety Retention Default-Deny, & Fallback Hanya Dalam Allowlist Compliant', () => {
  const cfg = createDefaultAiConfig();
  assert.equal(cfg.privacy.allowSafetyRetention, false);

  // Bila allowFallbacks aktif dengan strictPrivacyFallbackOnly: true dan allowSafetyRetention: false,
  // provider Safety Retention (google-vertex) wajib tersaring keluar dari only[] dan masuk ignore[],
  // dan only[] dibatasi ketat pada irisan allowlist dan strictZdrProviders model!
  const fbCfg = sanitizeAiConfig({
    privacy: {
      zdr: true,
      allowSafetyRetention: false,
      dataCollection: 'deny',
      providerAllowlist: ['amazon-bedrock', 'azure'],
      allowFallbacks: true,
      strictPrivacyFallbackOnly: true
    }
  });
  const fbCheck = validatePrivacyPolicy({
    providerId: 'openrouter',
    config: fbCfg,
    modelMetadata: {
      id: 'openai/gpt-4.1-nano',
      zdrSupported: true,
      strictZdrSupported: true,
      zdrCatalogVerified: true,
      strictZdrProviders: ['azure'],
      safetyRetentionProviders: ['google-vertex']
    }
  });
  assert.equal(fbCheck.ok, true);
  assert.deepEqual(fbCheck.enforcedRouting.only, ['azure']);
  assert.ok(fbCheck.enforcedRouting.ignore.includes('google-vertex'));

  // Bila allowlist hanya berisi google-vertex (Safety Retention) -> ditolak fail-closed!
  const onlySafetyAllow = sanitizeAiConfig({
    privacy: {
      zdr: true,
      allowSafetyRetention: false,
      dataCollection: 'deny',
      providerAllowlist: ['google-vertex'],
      allowFallbacks: true,
      strictPrivacyFallbackOnly: true
    }
  }, null, { enforceExperimentPrivacyPolicy: true });
  const rejectedSafetyOnly = validatePrivacyPolicy({
    providerId: 'openrouter',
    config: onlySafetyAllow,
    modelMetadata: {
      id: 'google/gemini-2.5-pro',
      zdrSupported: true,
      strictZdrSupported: false,
      zdrCatalogVerified: true,
      safetyRetentionOnly: true,
      safetyRetentionProviders: ['google-vertex']
    }
  });
  assert.equal(rejectedSafetyOnly.ok, false);
  assert.equal(rejectedSafetyOnly.code, 'PRIVACY_POLICY_VIOLATION');

  // Wire routing payload ikut menyingkirkan provider yang diabaikan/Safety Retention
  const wireCfg = buildOpenRouterRoutingConfig(fbCfg.privacy, {
    excludeNonStrictFromOnly: true,
    modelMetadata: { strictZdrProviders: ['azure'], safetyRetentionProviders: ['google-vertex'] }
  });
  assert.equal(wireCfg.only.includes('google-vertex'), false);
  assert.equal(wireCfg.ignore.includes('google-vertex'), true);
});

test('P5C-4. Tidak Ada Jalur Live yang Melewati Budget Reservation Atomik', async () => {
  let upstreamCalls = 0;
  const countedFetch = async () => {
    upstreamCalls++;
    return makeJsonResponse({}, 500);
  };

  // 1) Low-level adapter wajib menolak jika tidak memiliki server reservationGrant (WeakMap) & reservationId
  const guardedAdapter = createProviderAdapter('openrouter', {
    env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
    fetchImpl: countedFetch,
    requireBudgetReservation: true
  });
  await assert.rejects(
    async () => guardedAdapter.invoke({
      model: 'openai/gpt-4.1-nano',
      messages: [{ role: 'user', content: 'Hi' }],
      maxOutputTokens: 256,
      config: { liveFeatureFlags: { openrouter: true } }
    }),
    (err) => err && (err.code === 'GATEWAY_GRANT_REQUIRED' || err.code === 'BUDGET_RESERVATION_REQUIRED')
  );
  assert.equal(upstreamCalls, 0);

  // 2) Service runBenchmark dengan requireDistributedStoreForLive: true menolak live candidate bila AI_CONTROL_DB tidak terpasang
  const svcNoDb = createAiAgentService({
    controlStore: null,
    requireDistributedStoreForLive: true,
    enforceHardBudgetCeilings: true
  });
  const benchBlocked = await svcNoDb.runBenchmark({
    candidates: [
      {
        providerId: 'openrouter',
        modelId: 'openai/gpt-4.1-nano',
        configOverride: { liveFeatureFlags: { openrouter: true } }
      }
    ],
    env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
    fetchImpl: countedFetch
  });
  assert.equal(benchBlocked.status, 503);
  assert.equal(benchBlocked.payload.code, 'AI_CONTROL_STORE_UNAVAILABLE');
  assert.equal(upstreamCalls, 0);
});

test('P5C-5. OpenRouter Live Smoke Plan (<= $0.05), Model Usulan Resmi, Fail-Closed Without Approval, & Mocked 7-Step Execution', async () => {
  assert.equal(OPENROUTER_SMOKE_HARD_MAX_USD, 0.05);
  assert.equal(PROPOSED_OPENROUTER_SMOKE_MODEL.modelId, 'openai/gpt-4.1-nano');
  assert.equal(PROPOSED_OPENROUTER_SMOKE_MODEL.verifiedUpstreamProvider, 'azure');
  assert.equal(PROPOSED_OPENROUTER_SMOKE_MODEL.safetyRetention, false);
  assert.ok(PROPOSED_OPENROUTER_SMOKE_MODEL.estimatedSmokeTotalUsd <= 0.05);

  const plan = buildOpenRouterSmokeTestPlan({ maxTotalUsd: 2.0 }); // diclamp paksa ke <= 0.05!
  assert.equal(plan.budgetCapUsd, 0.05);
  assert.equal(plan.steps.length, 7);
  assert.equal(plan.realManuscriptAllowed, false);

  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    let netCalls = 0;

    // Tanpa explicitOwnerApproval -> 0 panggilan ke OpenRouter
    const unapproved = await runOpenRouterSmokePlan({
      controlStore: store,
      env: { OPENROUTER_API_KEY: 'sk-or-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      config: { liveFeatureFlags: { openrouter: true } },
      explicitOwnerApproval: false,
      fetchImpl: async () => {
        netCalls++;
        return makeJsonResponse({}, 500);
      }
    });
    assert.equal(unapproved.ok, false);
    assert.equal(unapproved.code, 'OWNER_APPROVAL_REQUIRED');
    assert.equal(unapproved.paidCallsExecuted, 0);
    assert.equal(netCalls, 0);

    // Mocked E2E 7-step smoke run melewati OpenRouter endpoints & D1 atomic budget reservation
    const captured = [];
    const smokeRes = await runOpenRouterSmokePlan({
      controlStore: store,
      env: { OPENROUTER_API_KEY: 'sk-or-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      config: { liveFeatureFlags: { openrouter: true } },
      explicitOwnerApproval: true,
      fetchImpl: makeSmokeMockOpenRouterFetch({ capturePayloads: captured })
    });
    assert.equal(smokeRes.ok, true);
    assert.equal(smokeRes.code, 'SMOKE_PLAN_VERIFIED');
    assert.equal(smokeRes.realManuscriptSent, false);
    assert.equal(smokeRes.modelId, 'openai/gpt-4.1-nano');
    assert.equal(smokeRes.budgetCapUsd, 0.05);
    assert.equal(smokeRes.paidCallsExecuted, 1);
    assert.ok(smokeRes.totalCostUsd > 0 && smokeRes.totalCostUsd <= 0.05);
    assert.equal(smokeRes.steps.length, 7);
    assert.ok(smokeRes.steps.every((s) => s.ok === true));
    assert.equal(captured.length, 1);
    assert.equal(captured[0].provider.zdr, true);
    assert.equal(captured[0].provider.data_collection, 'deny');
    assert.ok(captured[0].response_format && captured[0].response_format.type === 'json_schema');
  } finally {
    await f.mf.dispose();
  }
});

test('P5C-6. AI Model Benchmark v2.0 (SYN-01..SYN-05, 7 Kapabilitas, Cost Efficiency, & Larangan Pemenang Mock)', async () => {
  assert.equal(BENCHMARK_VERSION, '2.0');
  assert.equal(SYNTHETIC_BENCHMARK_FIXTURES.length, 5);
  assert.deepEqual(SYNTHETIC_BENCHMARK_FIXTURES.map((f) => f.id), ['SYN-01', 'SYN-02', 'SYN-03', 'SYN-04', 'SYN-05']);
  assert.equal(assertSyntheticFixturesClean(SYNTHETIC_BENCHMARK_FIXTURES).ok, true);

  // 1) Demo offline mencakup 7 kapabilitas & DILARANG menetapkan pemenang mock
  const demoBench = await runSyntheticBenchmarkSuite();
  assert.equal(demoBench.ok, true);
  assert.equal(demoBench.benchmarkVersion, '2.0');
  assert.equal(demoBench.fixturesCount, 5);
  assert.equal(demoBench.usedMockResponses, true);
  assert.equal(demoBench.winnerDeclaredFromMock, false);
  assert.equal(demoBench.recommendedModel, null);
  assert.equal(demoBench.recommendationStatus, 'BELUM_DITETAPKAN');
  assert.deepEqual(demoBench.capabilitiesCovered, [
    'author',
    'guardian',
    'editor',
    'auditor',
    'context_adherence',
    'structured_output',
    'cost_efficiency'
  ]);

  const demoCaps = demoBench.results[0].capabilityScores;
  assert.ok(typeof demoCaps.author === 'number' && demoCaps.author >= 80);
  assert.ok(typeof demoCaps.guardian === 'number' && demoCaps.guardian >= 80);
  assert.ok(typeof demoCaps.editor === 'number' && demoCaps.editor >= 80);
  assert.ok(typeof demoCaps.auditor === 'number' && demoCaps.auditor >= 80);
  assert.ok(typeof demoCaps.context_adherence === 'number' && demoCaps.context_adherence >= 85);
  assert.equal(demoCaps.structured_output, 100);
  assert.equal(demoCaps.cost_efficiency, null);

  // 2) Mock adapter OpenRouter pada AI_CONTROL_DB: menghitung cost_efficiency & structured response_format + reservasi D1
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    await store.upsertVerifiedPricing({
      providerId: 'openrouter',
      modelId: 'openai/gpt-4.1-nano',
      inputUsdPerMillion: 0.1,
      outputUsdPerMillion: 0.4,
      zdrSupported: true,
      strictZdrSupported: true,
      zdrCatalogVerified: true,
      safetyRetentionOnly: false,
      upstreamProviders: ['azure'],
      strictZdrProviders: ['azure'],
      source: 'openrouter_api_test'
    });
    const svc = createAiAgentService({
      controlStore: store,
      requireDistributedStoreForLive: true,
      enforceHardBudgetCeilings: true
    });
    const captured = [];
    const adapterRes = await svc.runBenchmark({
      candidates: [
        {
          providerId: 'openrouter',
          modelId: 'openai/gpt-4.1-nano'
        }
      ],
      workspace: {
        aiConfig: {
          ...createDefaultAiConfig(),
          liveFeatureFlags: { openrouter: true }
        }
      },
      env: {
        OPENROUTER_API_KEY: 'sk-or-test-key',
        AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
        AI_VERIFIED_PRICING_JSON: JSON.stringify({ 'openrouter:openai/gpt-4.1-nano': { fetchedAt: new Date().toISOString(), input: 0.1, output: 0.4 } })
      },
      fetchImpl: makeSmokeMockOpenRouterFetch({ capturePayloads: captured })
    });
    assert.equal(adapterRes.status, 200);
    assert.equal(adapterRes.payload.allLiveCallsReservedBudget, true);
    assert.equal(adapterRes.payload.reservationIds.length, 1);
    assert.equal(adapterRes.payload.recommendedModel, null);
    assert.equal(captured.length, 5);
    assert.ok(captured[2].response_format && captured[2].response_format.type === 'json_schema'); // SYN-03
    assert.ok(captured[3].response_format && captured[3].response_format.type === 'json_schema'); // SYN-04
    assert.ok(captured[4].response_format && captured[4].response_format.type === 'json_schema'); // SYN-05

    const caps = adapterRes.payload.results[0].capabilityScores;
    assert.equal(caps.structured_output, 100);
    assert.ok(typeof caps.cost_efficiency === 'number' && caps.cost_efficiency > 0);
  } finally {
    await f.mf.dispose();
  }
});
