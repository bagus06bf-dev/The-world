/*
 * THE WORLD STUDIO — Phase 5A Hardening Verification Suite (TW-UI-AI-001)
 * Menguji seluruh remediasi audit keamanan independen (SEC-01 s.d. SEC-08 & CAN-01)
 * menggunakan D1 nyata pada Miniflare (AI_CONTROL_DB) lintas beberapa instance independen
 * serta mock transport HTTP resmi (ZERO panggilan jaringan berbayar, ZERO naskah asli).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import { DEMO_MOCK_FLKR_V1H_TEXT, validateCanonVersion } from '../worker/canon-knowledge-engine.js';
import {
  DEFAULT_OPENROUTER_PROVIDER_ALLOWLIST,
  buildOpenRouterRoutingConfig,
  calculateWorstCaseWorkflowCost,
  createDefaultAiConfig,
  resolveServerVerifiedPricing,
  validatePrivacyPolicy
} from '../worker/ai-providers.js';
import {
  createD1AiControlStore,
  createLocalMemoryControlStore
} from '../worker/ai-control-store.js';
import {
  MAX_SINGLE_PASS_MANUSCRIPT_CHARS,
  createAiAgentService,
  prepareManuscriptPayload
} from '../worker/ai-orchestrator.js';
import { fixture } from './fixture.mjs';

const require = createRequire(import.meta.url);
const TWParser = require('../js/parser.js');

const BIBLE_MD = fs.readFileSync(path.resolve('data/bible.md'), 'utf8');
const BIBLE_DOC = TWParser.parse(BIBLE_MD);

function buildInMemoryV119Fixture() {
  let md = BIBLE_MD.replace(/v1\.18/g, 'v1.19');
  const v1hSection = '\n\n## H. FLKR — Framework Logika Kausalitas Realistis (TW-DEV-002)\n\n' + DEMO_MOCK_FLKR_V1H_TEXT + '\n';
  md = md.replace(/(# VOLUME 2\b)/i, v1hSection + '\n$1');
  md = md.replace(/(# VOLUME 9\b)/i, '\n## J. Indeks Protokol Penulisan Bab (v1.19)\n\nAturan tambahan kartu bab v1.19.\n\n$1');
  md = md.replace(/(# VOLUME 10\b)/i, '\n## O. Matriks Audit FLKR & Editorial (v1.19)\n\nChecklist pemeriksaan FLKR sebelum kelulusan bab.\n\n$1');
  return { md, doc: TWParser.parse(md) };
}
const V119 = buildInMemoryV119Fixture();

function makeMemoryChapterLoader(map = {}) {
  return async (id) => map[id] || {
    id,
    title: '',
    timelineNote: '',
    content: '',
    handoverNote: '',
    authorNote: '',
    snapshots: [],
    updatedAt: null
  };
}

function makeJsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

const VERIFIED_PRICING_SONNET = JSON.stringify({
  'openrouter:anthropic/claude-sonnet-4': { fetchedAt: new Date().toISOString(),
    inputPerMillion: 1,
    outputPerMillion: 5,
    reasoningPerMillion: 5,
    contextLength: 200000,
    zdrSupported: true,
    strictZdrSupported: true,
    zdrCatalogVerified: true,
    safetyRetentionOnly: false,
    upstreamProviders: ['amazon-bedrock'],
    strictZdrProviders: ['amazon-bedrock']
  },
  'openai:gpt-4.1': { fetchedAt: new Date().toISOString(),
    inputPerMillion: 2,
    outputPerMillion: 8,
    contextLength: 128000
  },
  'anthropic:claude-sonnet-4-20250514': { fetchedAt: new Date().toISOString(),
    inputPerMillion: 1,
    outputPerMillion: 5,
    contextLength: 200000
  },
  'gemini:gemini-2.5-flash': { fetchedAt: new Date().toISOString(),
    inputPerMillion: 0.3,
    outputPerMillion: 2.5,
    contextLength: 1000000
  }
});

test('H-01 (SEC-01). Fail-closed (503 AI_CONTROL_STORE_UNAVAILABLE) saat AI_CONTROL_DB tidak ada, non-distributed, atau gagal diakses', async () => {
  const baseEnv = {
    OPENROUTER_API_KEY: 'sk-or-test-only',
    AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
    AI_VERIFIED_PRICING_JSON: VERIFIED_PRICING_SONNET
  };
  const wsH01 = {
    aiConfig: {
      liveFeatureFlags: { openrouter: true },
      modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
      maxRetries: 0
    }
  };
  const liveBody = {
    chapterId: 'N001',
    workflow: 'audit_canon',
    providerId: 'openrouter',
    idempotencyKey: 'h01-clean-1'
  };

  // Client configOverride tetap ditolak Gateway 403 CLIENT_POLICY_OVERRIDE_FORBIDDEN
  const clientTamperSvc = createAiAgentService({ controlStore: createLocalMemoryControlStore(), requireDistributedStoreForLive: true });
  const rTamper = await clientTamperSvc.handleAgentRequest({
    body: { ...liveBody, configOverride: wsH01.aiConfig },
    actorKey: 'h01-tamper',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: baseEnv
  });
  assert.equal(rTamper.status, 403);
  assert.equal(rTamper.payload.code, 'CLIENT_POLICY_OVERRIDE_FORBIDDEN');

  // 1) Tanpa controlStore sama sekali + requireDistributedStoreForLive: true -> 503 AI_CONTROL_STORE_UNAVAILABLE
  const noStoreSvc = createAiAgentService({ controlStore: null, requireDistributedStoreForLive: true });
  const rNoStore = await noStoreSvc.handleAgentRequest({
    body: liveBody,
    workspace: wsH01,
    actorKey: 'h01-nostore',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: baseEnv
  });
  assert.equal(rNoStore.status, 503);
  assert.equal(rNoStore.payload.code, 'AI_CONTROL_STORE_UNAVAILABLE');

  // 2) Hanya local memory store sementara requireDistributedStoreForLive: true -> 503 AI_CONTROL_STORE_UNAVAILABLE
  const memOnlySvc = createAiAgentService({
    controlStore: createLocalMemoryControlStore(),
    requireDistributedStoreForLive: true
  });
  const rMemOnly = await memOnlySvc.handleAgentRequest({
    body: liveBody,
    workspace: wsH01,
    actorKey: 'h01-memonly',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: baseEnv
  });
  assert.equal(rMemOnly.status, 503);
  assert.equal(rMemOnly.payload.code, 'AI_CONTROL_STORE_UNAVAILABLE');

  // 3) Store yang melempar error DB -> fail-closed 503 AI_CONTROL_STORE_UNAVAILABLE
  const brokenDb = {
    prepare() {
      return {
        bind() { return this; },
        async first() { throw new Error('D1 connection lost'); },
        async all() { throw new Error('D1 connection lost'); },
        async run() { throw new Error('D1 connection lost'); }
      };
    },
    async batch() { throw new Error('D1 batch error'); }
  };
  const brokenSvc = createAiAgentService({
    controlStore: createD1AiControlStore(brokenDb),
    requireDistributedStoreForLive: true
  });
  const rBroken = await brokenSvc.handleAgentRequest({
    body: liveBody,
    actorKey: 'h01-broken',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: baseEnv
  });
  assert.equal(rBroken.status, 503);
  assert.equal(rBroken.payload.code, 'AI_CONTROL_STORE_UNAVAILABLE');

  // 4) Miniflare Worker tanpa binding AI_CONTROL_DB: /api/status melaporkan aiControlDbBound: false
  const f = await fixture({ includeAiControlDb: false });
  try {
    const stRes = await f.mf.dispatchFetch('https://studio.example.test/api/status');
    assert.equal(stRes.status, 200);
    const stJson = await stRes.json();
    assert.equal(stJson.aiControlDbBound, false);
  } finally {
    await f.mf.dispose();
  }
});

test('H-02 (SEC-01). Budget Terdistribusi D1 Lintas 2 Instance Independen: batas $1/hari, $5/eksperimen, $0.50/workflow, stale expiry, & reset UTC', async () => {
  const f = await fixture();
  try {
    let clockMs = Date.UTC(2026, 4, 10, 12, 0, 0);
    const nowProvider = () => clockMs;

    // Dua service instance independen yang berbagi SATU D1 AI_CONTROL_DB nyata (tanpa shared JS memory!)
    const storeA = createD1AiControlStore(f.aiControlDb, { nowProvider });
    const storeB = createD1AiControlStore(f.aiControlDb, { nowProvider });
    const svcA = createAiAgentService({ controlStore: storeA, requireDistributedStoreForLive: true, rateLimitMaxRequests: 50, nowProvider });
    const svcB = createAiAgentService({ controlStore: storeB, requireDistributedStoreForLive: true, rateLimitMaxRequests: 50, nowProvider });

    // A) Verifikasi batas per workflow $0.50 (402 WORKFLOW_COST_LIMIT_EXCEEDED)
    const highPricing = JSON.stringify({
      'openrouter:anthropic/claude-sonnet-4': { fetchedAt: new Date(clockMs).toISOString(),
        inputPerMillion: 20,
        outputPerMillion: 80,
        zdrSupported: true,
        strictZdrSupported: true,
        zdrCatalogVerified: true,
        upstreamProviders: ['amazon-bedrock'],
        strictZdrProviders: ['amazon-bedrock']
      }
    });
    const wfCapCfg = {
      liveFeatureFlags: { openrouter: true },
      modelsByAgent: {
        director: 'anthropic/claude-sonnet-4',
        author: 'anthropic/claude-sonnet-4',
        guardian: 'anthropic/claude-sonnet-4',
        auditor: 'anthropic/claude-sonnet-4'
      },
      maxOutputTokens: 2000,
      maxRetries: 0,
      budgetLimits: { dailyUsd: 1, experimentTotalUsd: 5, maxCostPerWorkflowUsd: 0.50, maxCostPerRequestUsd: 0.25 }
    };
    const wfCapRes = await svcA.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'new_chapter', // 4 stages
        providerId: 'openrouter',
        idempotencyKey: 'h02-wfcap-1'
      },
      workspace: { aiConfig: wfCapCfg },
      actorKey: 'h02-wfcap',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env: { OPENROUTER_API_KEY: 'sk-or-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true', AI_VERIFIED_PRICING_JSON: highPricing }
    });
    assert.equal(wfCapRes.status, 402);
    assert.equal(wfCapRes.payload.code, 'WORKFLOW_COST_LIMIT_EXCEEDED');

    // B) Cross-instance parallel burst across svcA + svcB dengan dailyUsd = $0.10
    // Setiap request full-canon (~30k token input * $1/M + 1k output * $5/M) worst-case ~$0.035-$0.045
    // Hanya maksimal 2 dari 6 permintaan paralel lintas instance yang boleh lolos!
    const slowFetch = async () => {
      await new Promise((r) => setTimeout(r, 25));
      return makeJsonResponse({
        model: 'anthropic/claude-sonnet-4',
        choices: [{ message: { content: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'Audit lintas instance OK.', findings: [] }) } }],
        usage: { prompt_tokens: 1200, completion_tokens: 150, cost: 0.04 }
      }, 200);
    };
    const burstPricing = JSON.stringify({
      'openrouter:anthropic/claude-sonnet-4': { fetchedAt: new Date(clockMs).toISOString(),
        inputPerMillion: 1,
        outputPerMillion: 5,
        contextLength: 200000,
        zdrSupported: true,
        strictZdrSupported: true,
        zdrCatalogVerified: true,
        upstreamProviders: ['amazon-bedrock'],
        strictZdrProviders: ['amazon-bedrock']
      }
    });
    const burstCfg = {
      liveFeatureFlags: { openrouter: true },
      modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
      maxOutputTokens: 1000,
      maxRetries: 0,
      budgetLimits: { dailyUsd: 0.10, experimentTotalUsd: 0.15, maxCostPerWorkflowUsd: 0.50, maxCostPerRequestUsd: 0.25 }
    };
    const burstEnv = {
      OPENROUTER_API_KEY: 'sk-or-test',
      AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
      AI_VERIFIED_PRICING_JSON: burstPricing,
      AI_EXPERIMENT_KEY: 'exp_h02_cross'
    };

    const batch = await Promise.all(
      [0, 1, 2, 3, 4, 5].map((i) => {
        const targetSvc = i % 2 === 0 ? svcA : svcB;
        return targetSvc.handleAgentRequest({
          body: {
            chapterId: 'N001',
            workflow: 'audit_canon',
            providerId: 'openrouter',
            prompt: `Cross-instance burst #${i}`,
            idempotencyKey: `h02-burst-${i}`
          },
          workspace: { aiConfig: burstCfg },
          actorKey: 'h02-burst',
          doc: V119.doc,
          rawMarkdown: V119.md,
          sourceKind: 'cloud_kv',
          loadChapter: makeMemoryChapterLoader(),
          env: burstEnv,
          fetchImpl: slowFetch
        });
      })
    );

    const passed = batch.filter((r) => r.status === 200);
    const blocked = batch.filter((r) => r.status === 402 && r.payload.code === 'SPEND_LIMIT_EXCEEDED');
    assert.ok(passed.length >= 1 && passed.length <= 2, `Hanya 1-2 request lintas instance boleh lolos $0.10 (lolos: ${passed.length})`);
    assert.ok(blocked.length >= 4, `Minimal 4 dari 6 request paralel lintas instance harus ditolak 402 (ditolak: ${blocked.length})`);

    // C) Verifikasi stale reservation expiration: buat reservasi manual dengan TTL 5000ms ($0.85 + $0.08 dari Part B = $0.93 <= $1.00), majukan jam, lalu pastikan expired & tidak menahan kuota!
    const staleRes = await storeA.reserveBudgetAtomic({
      reservationId: 'res_stale_test_01',
      actorKey: 'h02-stale',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      dayKey: '2026-05-10',
      monthKey: '2026-05',
      experimentKey: 'exp_h02_stale',
      reservedUsd: 0.85,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0,
      ttlMs: 5000,
      nowMs: clockMs
    });
    assert.equal(staleRes.ok, true);

    // Sebelum kedaluwarsa (+2000ms), reservasi $0.20 kedua pada hari sama HARUS ditolak
    const blockedWhileActive = await storeB.reserveBudgetAtomic({
      reservationId: 'res_stale_test_02',
      actorKey: 'h02-stale',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      dayKey: '2026-05-10',
      monthKey: '2026-05',
      experimentKey: 'exp_h02_stale',
      reservedUsd: 0.20,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0,
      ttlMs: 60000,
      nowMs: clockMs + 2000
    });
    assert.equal(blockedWhileActive.ok, false);
    assert.equal(blockedWhileActive.reason, 'DAILY_LIMIT_EXCEEDED');

    // Majukan jam +6500ms -> reservasi pertama kedaluwarsa otomatis, reservasi kedua berhasil!
    const okAfterExpiry = await storeB.reserveBudgetAtomic({
      reservationId: 'res_stale_test_03',
      actorKey: 'h02-stale',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      dayKey: '2026-05-10',
      monthKey: '2026-05',
      experimentKey: 'exp_h02_stale',
      reservedUsd: 0.20,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0,
      ttlMs: 60000,
      nowMs: clockMs + 6500
    });
    assert.equal(okAfterExpiry.ok, true);
    await storeB.settleReservation({ reservationId: 'res_stale_test_03', status: 'released', actualUsd: 0, nowMs: clockMs + 6600 });

    // D) Verifikasi reset periode UTC harian sementara total eksperimen $0.15 tetap akumulatif lintas hari!
    clockMs = Date.UTC(2026, 4, 11, 1, 0, 0); // Hari UTC berikutnya
    const nextDaySummary = await svcB.getConfigSummary({ aiConfig: burstCfg }, burstEnv);
    assert.equal(nextDaySummary.usage.dayKey, '2026-05-11');
    assert.equal(nextDaySummary.usage.dailyActualSpendUsd, 0, 'Belanja harian wajib reset saat ganti tanggal UTC');
    assert.ok(nextDaySummary.usage.experimentActualSpendUsd > 0, 'Total belanja eksperimen wajib tetap terakumulasi lintas hari');

    // Belanja eksperimen saat ini ~$0.08 (dari 2 call @ $0.04). Coba 2 call lagi @ worst-case ~$0.042 dengan batas eksperimen $0.15 -> call ke-2 melebihi $0.15 dan diblokir!
    const nextDay1 = await svcB.handleAgentRequest({
      body: { chapterId: 'N001', workflow: 'audit_canon', providerId: 'openrouter', prompt: 'Hari-2 #1', idempotencyKey: 'h02-day2-1' },
      workspace: { aiConfig: burstCfg },
      actorKey: 'h02-day2',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env: burstEnv,
      fetchImpl: slowFetch
    });
    assert.equal(nextDay1.status, 200);

    const nextDay2 = await svcA.handleAgentRequest({
      body: { chapterId: 'N001', workflow: 'audit_canon', providerId: 'openrouter', prompt: 'Hari-2 #2', idempotencyKey: 'h02-day2-2' },
      workspace: { aiConfig: burstCfg },
      actorKey: 'h02-day2',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env: burstEnv,
      fetchImpl: slowFetch
    });
    assert.equal(nextDay2.status, 402);
    assert.equal(nextDay2.payload.code, 'SPEND_LIMIT_EXCEEDED');
    assert.equal(nextDay2.payload.reason, 'EXPERIMENT_LIMIT_EXCEEDED');
  } finally {
    await f.mf.dispose();
  }
});

test('H-03 (SEC-04). Model tanpa tarif server-terverifikasi diblokir 422 MODEL_PRICING_UNVERIFIED (tidak pernah $0), kebal manipulasi frontend, & worst-case hitung reasoning+retry', async () => {
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true });

    // 1) Unit check resolveServerVerifiedPricing: tanpa sumber server -> MODEL_PRICING_UNVERIFIED (bukan $0!)
    const unverified = resolveServerVerifiedPricing({
      providerId: 'openrouter',
      modelId: 'anthropic/unknown-model',
      env: {},
      storedPricing: null
    });
    assert.equal(unverified.ok, false);
    assert.equal(unverified.code, 'MODEL_PRICING_UNVERIFIED');

    // 2a) Frontend mencoba memalsukan pricingUsdPerMillion & modelMetadata.verifiedByServer -> DIBLOKIR 403 CLIENT_POLICY_OVERRIDE_FORBIDDEN!
    let fetchCalled = false;
    const tampered = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        modelMetadata: {
          id: 'anthropic/unpriced-model',
          verifiedByServer: true,
          pricing: { inputPerMillion: 0, outputPerMillion: 0 }
        },
        configOverride: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: { guardian: 'anthropic/unpriced-model' },
          pricingUsdPerMillion: { input: 0, output: 0 }
        }
      },
      actorKey: 'h03-tampered',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env: { OPENROUTER_API_KEY: 'sk-or-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: async () => { fetchCalled = true; return makeJsonResponse({}); }
    });
    assert.equal(tampered.status, 403);
    assert.equal(tampered.payload.code, 'CLIENT_POLICY_OVERRIDE_FORBIDDEN');
    assert.equal(fetchCalled, false, 'Provider tidak boleh dipanggil bila klien memalsukan kebijakan');

    // 2b) Model server workspace tanpa tarif server-terverifikasi di D1/env -> tetap DIBLOKIR 422 MODEL_PRICING_UNVERIFIED!
    const blocked = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'h03-unpriced-server'
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: { guardian: 'anthropic/unpriced-model' },
          pricingUsdPerMillion: { input: 0, output: 0 }
        }
      },
      actorKey: 'h03-unverified',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env: { OPENROUTER_API_KEY: 'sk-or-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: async () => { fetchCalled = true; return makeJsonResponse({}); }
    });
    assert.equal(blocked.status, 422);
    assert.equal(blocked.payload.code, 'MODEL_PRICING_UNVERIFIED');
    assert.equal(fetchCalled, false, 'Provider tidak boleh dipanggil bila tarif belum terverifikasi di server');

    // 3) Server discoverModels menyimpan tarif resmi ke AI_CONTROL_DB -> selanjutnya model terverifikasi & bisa lolos validasi harga
    const discRes = await svc.discoverModels({
      providerId: 'openrouter',
      workspace: { aiConfig: { liveFeatureFlags: { openrouter: true } } },
      env: { OPENROUTER_API_KEY: 'sk-or-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: async () => makeJsonResponse({
        data: [{
          id: 'anthropic/claude-sonnet-4',
          name: 'Claude Sonnet 4',
          context_length: 200000,
          pricing: { prompt: '0.000003', completion: '0.000015', internal_reasoning: '0.000015' }
        }]
      }, 200)
    });
    assert.equal(discRes.status, 200);
    const cachedPrice = await store.getVerifiedPricing('openrouter', 'anthropic/claude-sonnet-4');
    assert.ok(cachedPrice);
    assert.equal(cachedPrice.input, 3);
    assert.equal(cachedPrice.output, 15);
    assert.equal(cachedPrice.reasoning, 15);

    // 4) Rumus worst-case mencakup semua tahap + input + output + reasoning tokens + retryMultiplier
    const wc = calculateWorstCaseWorkflowCost({
      providerId: 'openrouter',
      stageInputTokensList: [10000, 12000],
      maxOutputTokens: 1000,
      reasoningTokensPerStage: 1000,
      maxRetries: 2,
      verifiedPricing: { input: 3, output: 15, reasoning: 15 }
    });
    // Stage 1: 0.03 + 0.015 + 0.015 = 0.06; Stage 2: 0.036 + 0.015 + 0.015 = 0.066 -> sum 0.126 x (1+2 retries) = 0.378
    assert.equal(wc.ok, true);
    assert.equal(wc.retryMultiplier, 3);
    assert.equal(wc.worstCaseWorkflowUsd, 0.378);
  } finally {
    await f.mf.dispose();
  }
});

test('H-04 (SEC-01). Kegagalan di tengah workflow multi-tahap mencatat biaya parsial tahap yang sudah selesai & melepas sisa reservasi', async () => {
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true });
    let callNum = 0;

    // Workflow 'new_chapter' = 4 tahap (director -> author -> guardian -> auditor).
    // Tahap 1 (director) sukses dengan provider actual cost $0.035; Tahap 2 (author) gagal HTTP 500!
    const failingMidWorkflowFetch = async () => {
      callNum++;
      if (callNum === 1) {
        return makeJsonResponse({
          model: 'anthropic/claude-sonnet-4',
          choices: [{ message: { content: 'Outline 3 beat tahap 1.' } }],
          usage: { prompt_tokens: 1800, completion_tokens: 300, cost: 0.035 }
        }, 200);
      }
      return makeJsonResponse({ error: { message: 'Upstream 500 internal error on stage 2' } }, 500);
    };

    const res = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'new_chapter',
        providerId: 'openrouter',
        idempotencyKey: 'h04-partial-1'
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: {
            director: 'anthropic/claude-sonnet-4',
            author: 'anthropic/claude-sonnet-4',
            guardian: 'anthropic/claude-sonnet-4',
            auditor: 'anthropic/claude-sonnet-4'
          },
          maxOutputTokens: 1000,
          maxRetries: 0,
          budgetLimits: { dailyUsd: 1, experimentTotalUsd: 5, maxCostPerWorkflowUsd: 0.50, maxCostPerRequestUsd: 0.25 }
        }
      },
      actorKey: 'h04-partial',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env: {
        OPENROUTER_API_KEY: 'sk-or-test',
        AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
        AI_VERIFIED_PRICING_JSON: VERIFIED_PRICING_SONNET,
        AI_EXPERIMENT_KEY: 'exp_h04'
      },
      fetchImpl: failingMidWorkflowFetch
    });

    assert.equal(res.status, 502);
    assert.equal(res.payload.completedStages, 1);
    assert.equal(res.payload.partialSpendRecorded, true);
    assert.equal(res.payload.partialCost.providerReportedCostUsd, 0.035);
    assert.equal(res.payload.partialCost.settledPartialUsd, 0.035);

    // Pastikan D1 menyimpan belanja parsial $0.035 dan reservasi aktif sudah 0 (sisa reservasi dilepas!)
    const summary = await svc.getConfigSummary({}, { AI_EXPERIMENT_KEY: 'exp_h04' });
    assert.equal(summary.usage.dailyActualSpendUsd, 0.035);
    assert.equal(summary.usage.reservedDailyUsd, 0);
    assert.equal(summary.usage.actualInputTokens, 1800);
    assert.equal(summary.usage.actualOutputTokens, 300);

    // Pastikan status baris di ai_budget_reservations adalah 'partial_failed'
    const row = await f.aiControlDb
      .prepare('SELECT status, actual_usd FROM ai_budget_reservations ORDER BY created_at DESC LIMIT 1')
      .first();
    assert.equal(row.status, 'partial_failed');
    assert.equal(Number(row.actual_usd), 0.035);
  } finally {
    await f.mf.dispose();
  }
});

test('H-05 & H-06 (SEC-02 & Restart Persistence). Global Emergency Stop lintas instance + hentikan tahap berikut in-flight + state persisten setelah restart', async () => {
  const f = await fixture();
  try {
    const storeA = createD1AiControlStore(f.aiControlDb);
    const storeB = createD1AiControlStore(f.aiControlDb);
    const svcA = createAiAgentService({ controlStore: storeA, requireDistributedStoreForLive: true });
    const svcB = createAiAgentService({ controlStore: storeB, requireDistributedStoreForLive: true });

    const env = {
      OPENROUTER_API_KEY: 'sk-or-test',
      AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
      AI_VERIFIED_PRICING_JSON: VERIFIED_PRICING_SONNET,
      AI_EXPERIMENT_KEY: 'exp_h05'
    };

    // 1) Instance A mengaktifkan Emergency Stop -> Instance B langsung menolak permintaan baru (503 EMERGENCY_STOP_ACTIVE)
    const estopRes = await svcA.setEmergencyStop(true, { actorKey: 'admin-a', reason: 'Pengujian global stop' });
    assert.equal(estopRes.emergencyStop, true);
    assert.ok(/tidak dapat dijamin batal|upstream/i.test(estopRes.upstreamCancellationNotice));

    const blockedOnB = await svcB.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'h05-blocked-1'
      },
      workspace: { aiConfig: { liveFeatureFlags: { openrouter: true }, modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' } } },
      actorKey: 'h05-b',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env
    });
    assert.equal(blockedOnB.status, 503);
    assert.equal(blockedOnB.payload.code, 'EMERGENCY_STOP_ACTIVE');

    // Lepas Emergency Stop dari Instance A
    await svcA.setEmergencyStop(false, { actorKey: 'admin-a' });

    // 2) Workflow multi-tahap dimulai di Instance B; saat tahap 1 selesai, Instance A mengaktifkan Emergency Stop -> Tahap 2 WAJIB berhenti & biaya tahap 1 tercatat!
    let stageCalls = 0;
    const midStopFetch = async () => {
      stageCalls++;
      if (stageCalls === 1) {
        // Simulasikan operator menekan Emergency Stop di Instance A saat tahap 1 sedang diproses
        await svcA.setEmergencyStop(true, { actorKey: 'admin-a', reason: 'Stop di tengah workflow' });
        return makeJsonResponse({
          model: 'anthropic/claude-sonnet-4',
          choices: [{ message: { content: 'Tahap 1 selesai sebelum stop.' } }],
          usage: { prompt_tokens: 1000, completion_tokens: 150, cost: 0.021 }
        }, 200);
      }
      throw new Error('Tahap 2 tidak boleh pernah dipanggil saat Emergency Stop aktif!');
    };

    const haltedWf = await svcB.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'new_chapter', // 4 tahap
        providerId: 'openrouter',
        idempotencyKey: 'h05-inflight-1'
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: {
            director: 'anthropic/claude-sonnet-4',
            author: 'anthropic/claude-sonnet-4',
            guardian: 'anthropic/claude-sonnet-4',
            auditor: 'anthropic/claude-sonnet-4'
          },
          maxOutputTokens: 1000,
          maxRetries: 0
        }
      },
      actorKey: 'h05-inflight',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: midStopFetch
    });

    assert.equal(haltedWf.status, 503);
    assert.equal(haltedWf.payload.code, 'EMERGENCY_STOP_ACTIVE');
    assert.equal(stageCalls, 1, 'Tahap ke-2 tidak boleh dijalankan setelah Emergency Stop aktif');
    assert.equal(haltedWf.payload.completedStages, 1);
    assert.equal(haltedWf.payload.partialSpendRecorded, true);
    assert.equal(haltedWf.payload.partialCost.providerReportedCostUsd, 0.021);
    assert.ok(/upstream|dihentikan/i.test(haltedWf.payload.error));

    // 3) H-06 Simulasi Restart: buat Instance C baru dari nol menunjuk D1 yang sama -> status Emergency Stop & spend $0.021 tetap utuh!
    const storeC = createD1AiControlStore(f.aiControlDb);
    const svcC = createAiAgentService({ controlStore: storeC, requireDistributedStoreForLive: true });
    assert.equal(await svcC.isEmergencyStop(), true);
    const summaryAfterRestart = await svcC.getConfigSummary({}, env);
    assert.equal(summaryAfterRestart.emergencyStop, true);
    assert.equal(summaryAfterRestart.usage.dailyActualSpendUsd, 0.021);
    const histAfterRestart = await svcC.getActivityHistory({ env });
    assert.ok(histAfterRestart.items.length >= 1, 'Riwayat audit ledger wajib bertahan setelah restart instance');
  } finally {
    await f.mf.dispose();
  }
});

test('H-07 (SEC-05, SEC-06, SEC-07). Immutable Commit-Pinned Assets, Version Sync 426, Proteksi TW_KV, Diagnostics OFF, & .gitignore Hygiene', async () => {
  // 1) SEC-05: Verifikasi .gitignore melindungi secret & artifact lokal
  const gitignore = fs.readFileSync(path.resolve('.gitignore'), 'utf8');
  assert.ok(/^\.env$/m.test(gitignore));
  assert.ok(/^\.env\.\*$/m.test(gitignore));
  assert.ok(/^!\.env\.example$/m.test(gitignore));
  assert.ok(/^\.dev\.vars$/m.test(gitignore));
  assert.ok(/^\.dev\.vars\.\*$/m.test(gitignore));
  assert.ok(/^node_modules\/$/m.test(gitignore));

  // 2) SEC-07: Verifikasi wrangler.jsonc menonaktifkan MCP_OAUTH_DIAGNOSTICS ("0")
  const wranglerText = fs.readFileSync(path.resolve('wrangler.jsonc'), 'utf8');
  assert.ok(/"MCP_OAUTH_DIAGNOSTICS"\s*:\s*"0"/.test(wranglerText), 'MCP_OAUTH_DIAGNOSTICS wajib bernilai "0" di wrangler.jsonc');

  // 3) SEC-06: Worker TANPA FRONTEND_ASSET_SHA dan tanpa ASSETS WAJIB menolak aset statis (503 IMMUTABLE_ASSET_REF_REQUIRED)
  const fUnpinned = await fixture({ frontendAssetSha: null, seedBible: false });
  try {
    const htmlRes = await fUnpinned.mf.dispatchFetch('https://studio.example.test/');
    assert.equal(htmlRes.status, 503);
    const htmlErr = await htmlRes.json();
    assert.equal(htmlErr.code, 'IMMUTABLE_ASSET_REF_REQUIRED');

    // Tanpa bible:main di TW_KV, loadOrSeedBible TIDAK boleh menarik dari branch main yang mutable!
    const statusRes = await fUnpinned.mf.dispatchFetch('https://studio.example.test/api/status');
    assert.equal(statusRes.status, 200);
    const st = await statusRes.json();
    assert.equal(st.immutableAssetsConfigured, false);
    assert.equal(st.oauthDiagnosticsEnabled, false);
    const kvVal = await fUnpinned.kv.get('bible:main');
    assert.equal(kvVal, null, 'Worker tidak boleh mengisi TW_KV bible:main dari branch main yang mutable');
  } finally {
    await fUnpinned.mf.dispose();
  }

  // 4) SEC-06: Worker DENGAN FRONTEND_ASSET_SHA 40-char menyajikan aset + header sinkronisasi + tolak mismatch 426 VERSION_MISMATCH
  const fPinned = await fixture();
  try {
    const idxRes = await fPinned.mf.dispatchFetch('https://studio.example.test/');
    assert.equal(idxRes.status, 200);
    assert.equal(idxRes.headers.get('X-TW-Asset-Ref'), fPinned.assetSha);
    assert.ok(idxRes.headers.get('X-TW-Backend-Version'));

    const mismatchRes = await fPinned.mf.dispatchFetch('https://studio.example.test/api/ai-agent/config', {
      headers: { 'X-TW-Frontend-Version': 'v0.00-stale-client' }
    });
    assert.equal(mismatchRes.status, 426);
    const mismatchJson = await mismatchRes.json();
    assert.equal(mismatchJson.code, 'VERSION_MISMATCH');

    const okSyncRes = await fPinned.mf.dispatchFetch('https://studio.example.test/api/status', {
      headers: { 'X-TW-Frontend-Version': idxRes.headers.get('X-TW-Backend-Version') }
    });
    assert.equal(okSyncRes.status, 200);
    const okSyncJson = await okSyncRes.json();
    assert.equal(okSyncJson.immutableAssetsConfigured, true);
    assert.equal(okSyncJson.assetDeliveryMode, 'pinned_commit_sha');
  } finally {
    await fPinned.mf.dispose();
  }
});

test('H-08 (SEC-03). OpenRouter Privacy Allowlist ketat (amazon-bedrock, azure; google-vertex dilarang) & ZDR fail-closed', () => {
  assert.deepEqual(DEFAULT_OPENROUTER_PROVIDER_ALLOWLIST, ['amazon-bedrock', 'azure']);
  const cfg = createDefaultAiConfig();
  assert.deepEqual(cfg.privacy.providerAllowlist, ['amazon-bedrock', 'azure']);
  assert.ok(cfg.privacy.providerIgnore.includes('google-vertex'));
  assert.equal(cfg.budgetLimits.dailyUsd, 1.0);
  assert.equal(cfg.budgetLimits.experimentTotalUsd, 5.0);
  assert.equal(cfg.budgetLimits.maxCostPerWorkflowUsd, 0.50);

  const routing = buildOpenRouterRoutingConfig(cfg.privacy);
  assert.equal(routing.zdr, true);
  assert.equal(routing.data_collection, 'deny');
  assert.equal(routing.allow_fallbacks, false);
  assert.deepEqual(routing.only, ['amazon-bedrock', 'azure']);
  assert.ok(routing.ignore.includes('google-vertex'));

  // Upstream di luar allowlist (mis. 'openai' atau 'google-vertex') -> ditolak fail-closed!
  const rejected = validatePrivacyPolicy({
    providerId: 'openrouter',
    config: cfg,
    modelMetadata: { id: 'openai/gpt-4.1', zdrSupported: true, strictZdrSupported: true, zdrCatalogVerified: true, upstreamProviders: ['openai'] }
  });
  assert.equal(rejected.ok, false);
  assert.ok(rejected.violations.some((v) => /allowlist/i.test(v)));

  // Model ZDR terverifikasi katalog dengan amazon-bedrock -> lolos!
  const accepted = validatePrivacyPolicy({
    providerId: 'openrouter',
    config: cfg,
    modelMetadata: { id: 'anthropic/claude-sonnet-4', zdrSupported: true, strictZdrSupported: true, zdrCatalogVerified: true, strictZdrProviders: ['amazon-bedrock'], upstreamProviders: ['amazon-bedrock'] }
  });
  assert.equal(accepted.ok, true);
});

test('H-09 (SEC-08). Live Payload Inspection: Full Canon Context, Inter-Stage Handoff, & Anti-Silent Truncation pada 4 Provider', async () => {
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true, rateLimitMaxRequests: 40 });

    // 1) Uji payload live multi-tahap (new_chapter: director -> author -> guardian -> auditor) via OpenRouter mock HTTP
    const capturedOpenRouterPayloads = [];
    const multiStageRes = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'new_chapter',
        providerId: 'openrouter',
        prompt: 'Susun pembuka bab N001',
        idempotencyKey: 'h09-or-multi-1'
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: {
            director: 'anthropic/claude-sonnet-4',
            author: 'anthropic/claude-sonnet-4',
            guardian: 'anthropic/claude-sonnet-4',
            auditor: 'anthropic/claude-sonnet-4'
          },
          maxOutputTokens: 800,
          maxRetries: 0
        }
      },
      actorKey: 'h09-or-multi',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader({ N001: { id: 'N001', content: 'Paragraf pembuka pendek untuk N001.', updatedAt: '2026-05-01T00:00:00Z' } }),
      env: { OPENROUTER_API_KEY: 'sk-or-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true', AI_VERIFIED_PRICING_JSON: VERIFIED_PRICING_SONNET },
      fetchImpl: async (_url, init) => {
        const parsed = JSON.parse(init.body);
        capturedOpenRouterPayloads.push(parsed);
        const idx = capturedOpenRouterPayloads.length;
        const content = idx === 2
          ? JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: `HASIL_TAHAP_${idx}_UNIK_TW_CANON`, findings: [] })
          : (idx === 4
              ? JSON.stringify({ agentId: 'auditor', verdict: 'PASS', summary: `HASIL_TAHAP_${idx}_UNIK_TW_CANON`, findings: [] })
              : `HASIL_TAHAP_${idx}_UNIK_TW_CANON`);
        return makeJsonResponse({
          model: 'anthropic/claude-sonnet-4',
          choices: [{ message: { content } }],
          usage: { prompt_tokens: 1000, completion_tokens: 100, cost: 0.005 }
        }, 200);
      }
    });
    assert.equal(multiStageRes.status, 200);
    assert.equal(capturedOpenRouterPayloads.length, 4);

    // Pastikan setiap tahap mengirim <CANON_CONTEXT>, V1, V1.H (FLKR), kartu bab N001, dan V9!
    for (const p of capturedOpenRouterPayloads) {
      const sysText = p.messages.find((m) => m.role === 'system').content;
      assert.ok(sysText.includes('<CANON_CONTEXT'), 'System prompt live wajib menyertakan <CANON_CONTEXT>');
      assert.ok(sysText.includes('V1.H'), 'System prompt live wajib menyertakan FLKR V1.H');
      assert.ok(sysText.includes('N001'), 'System prompt live wajib menyertakan kartu bab N001');
      assert.ok(sysText.includes('V9'), 'System prompt live wajib menyertakan pedoman editorial V9');
      assert.equal(p.provider.zdr, true);
      assert.deepEqual(p.provider.only, ['amazon-bedrock']);
      assert.ok(p.provider.ignore.includes('google-vertex'));
    }

    // Pastikan tahap 2 (author) menerima output tahap 1 (director) via <PRIOR_STAGE_HANDOFF>!
    const stage2User = capturedOpenRouterPayloads[1].messages.find((m) => m.role === 'user').content;
    assert.ok(stage2User.includes('<PRIOR_STAGE_HANDOFF'), 'Tahap 2 wajib menerima <PRIOR_STAGE_HANDOFF>');
    assert.ok(stage2User.includes('HASIL_TAHAP_1_UNIK_TW_CANON'), 'Tahap 2 wajib meneruskan output tahap 1');

    // 2) Uji penyuntikan konteks kanon pada OpenAI, Anthropic, dan Gemini (dengan explicit direct ZDR attestation env)
    const providerChecks = [
      {
        providerId: 'openai',
        model: 'gpt-4.1',
        env: { OPENAI_API_KEY: 'sk-oa-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENAI: 'true', AI_DIRECT_ZDR_ATTESTED_OPENAI: 'true', AI_VERIFIED_PRICING_JSON: VERIFIED_PRICING_SONNET },
        extractText: (body) => JSON.stringify(body.input),
        response: { model: 'gpt-4.1', output_text: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'OpenAI audit OK', findings: [] }), usage: { input_tokens: 900, output_tokens: 80 } }
      },
      {
        providerId: 'anthropic',
        model: 'claude-sonnet-4-20250514',
        env: { ANTHROPIC_API_KEY: 'sk-ant-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_ANTHROPIC: 'true', AI_DIRECT_ZDR_ATTESTED_ANTHROPIC: 'true', AI_VERIFIED_PRICING_JSON: VERIFIED_PRICING_SONNET },
        extractText: (body) => String(body.system || '') + JSON.stringify(body.messages || []),
        response: { model: 'claude-sonnet-4-20250514', content: [{ type: 'text', text: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'Anthropic audit OK', findings: [] }) }], usage: { input_tokens: 900, output_tokens: 80 } }
      },
      {
        providerId: 'gemini',
        model: 'gemini-2.5-flash',
        env: { GEMINI_API_KEY: 'AIzaTestOnly', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_GEMINI: 'true', AI_DIRECT_ZDR_ATTESTED_GEMINI: 'true', AI_VERIFIED_PRICING_JSON: VERIFIED_PRICING_SONNET },
        extractText: (body) => JSON.stringify(body.systemInstruction || {}) + JSON.stringify(body.contents || []),
        response: { candidates: [{ content: { parts: [{ text: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'Gemini audit OK', findings: [] }) }] } }], usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 80 } }
      }
    ];

    for (const pc of providerChecks) {
      let capturedText = '';
      const r = await svc.handleAgentRequest({
        body: {
          chapterId: 'N001',
          workflow: 'audit_canon',
          providerId: pc.providerId,
          idempotencyKey: `h09-${pc.providerId}-1`
        },
        workspace: {
          aiConfig: {
            liveFeatureFlags: { [pc.providerId]: true },
            modelsByAgent: { guardian: pc.model },
            maxOutputTokens: 500,
            maxRetries: 0
          }
        },
        actorKey: `h09-${pc.providerId}`,
        doc: V119.doc,
        rawMarkdown: V119.md,
        sourceKind: 'cloud_kv',
        loadChapter: makeMemoryChapterLoader(),
        env: pc.env,
        fetchImpl: async (_url, init) => {
          capturedText = pc.extractText(JSON.parse(init.body));
          return makeJsonResponse(pc.response, 200);
        }
      });
      assert.equal(r.status, 200, `${pc.providerId} harus sukses pada mock transport`);
      assert.ok(capturedText.includes('<CANON_CONTEXT'), `${pc.providerId} wajib menyertakan <CANON_CONTEXT> di wire payload`);
      assert.ok(capturedText.includes('V1.H'), `${pc.providerId} wajib menyertakan FLKR V1.H di wire payload`);
    }

    // 3) Anti-silent truncation: naskah > 6.000 karakter untuk workflow rewrite (edit_dialogue) TANPA segmentIndex -> 422 MANUSCRIPT_SEGMENTATION_REQUIRED!
    const longManuscript = Array.from({ length: 45 }, (_, i) => `Paragraf ${i + 1}: ` + 'Kalimat naskah panjang untuk pengujian segmentasi non-silent. '.repeat(4)).join('\n\n');
    assert.ok(longManuscript.length > MAX_SINGLE_PASS_MANUSCRIPT_CHARS);

    const prepBlocked = prepareManuscriptPayload(longManuscript, { workflowId: 'edit_dialogue' });
    assert.equal(prepBlocked.ok, false);
    assert.equal(prepBlocked.code, 'MANUSCRIPT_SEGMENTATION_REQUIRED');
    assert.ok(prepBlocked.segmentCount >= 2);

    const unsegmentedRewrite = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'edit_dialogue',
        providerId: 'openrouter',
        bypassDedup: true
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: { editor: 'anthropic/claude-sonnet-4' },
          maxRetries: 0
        }
      },
      actorKey: 'h09-long-block',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader({ N001: { id: 'N001', content: longManuscript, updatedAt: '2026-05-01T00:00:00Z' } }),
      env: { OPENROUTER_API_KEY: 'sk-or-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true', AI_VERIFIED_PRICING_JSON: VERIFIED_PRICING_SONNET }
    });
    assert.equal(unsegmentedRewrite.status, 422);
    assert.equal(unsegmentedRewrite.payload.code, 'MANUSCRIPT_SEGMENTATION_REQUIRED');
    assert.ok(unsegmentedRewrite.payload.manuscriptHandling.segmentCount >= 2);

    // Dengan segmentIndex eksplisit -> diizinkan & menyertakan metadata segmentasi eksplisit di wire payload (tidak diam-diam!)
    let segmentedWireUser = '';
    const segmentedRewrite = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'edit_dialogue',
        providerId: 'openrouter',
        segmentIndex: 1,
        bypassDedup: true
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: { editor: 'anthropic/claude-sonnet-4' },
          maxOutputTokens: 800,
          maxRetries: 0
        }
      },
      actorKey: 'h09-long-seg',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader({ N001: { id: 'N001', content: longManuscript, updatedAt: '2026-05-01T00:00:00Z' } }),
      env: { OPENROUTER_API_KEY: 'sk-or-test', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true', AI_VERIFIED_PRICING_JSON: VERIFIED_PRICING_SONNET },
      fetchImpl: async (_url, init) => {
        const parsed = JSON.parse(init.body);
        segmentedWireUser = parsed.messages.find((m) => m.role === 'user').content;
        return makeJsonResponse({
          model: 'anthropic/claude-sonnet-4',
          choices: [{ message: { content: JSON.stringify({ agentId: 'editor', verdict: 'PASS', summary: 'Suntingan segmen 2 selesai.', proposedText: 'Hasil suntingan segmen 2.', findings: [] }) } }],
          usage: { prompt_tokens: 1500, completion_tokens: 200, cost: 0.008 }
        }, 200);
      }
    });
    assert.equal(segmentedRewrite.status, 200);
    assert.equal(segmentedRewrite.payload.manuscriptHandling.mode, 'segmented');
    assert.equal(segmentedRewrite.payload.manuscriptHandling.activeSegmentIndex, 1);
    assert.equal(segmentedRewrite.payload.manuscriptHandling.silentTruncation, false);
    assert.ok(segmentedWireUser.includes('[SEGMENTED_MANUSCRIPT_METADATA'), 'Payload segmen wajib mencantumkan metadata segmentasi secara eksplisit');
  } finally {
    await f.mf.dispose();
  }
});

test('H-10 (CAN-01). Fixture lokal data/bible.md tetap jujur v1.18, CANON_BLOCKED jika V1.H absen, dan stub ditolak pada cloud_kv', async () => {
  const ver = validateCanonVersion(BIBLE_DOC, BIBLE_MD);
  assert.equal(ver.canonVersion, 'v1.18', 'data/bible.md lokal tidak boleh dimodifikasi menjadi v1.19 palsu');
  const svc = createAiAgentService({ controlStore: createLocalMemoryControlStore() });

  const blockedCloud = await svc.handleAgentRequest({
    body: { chapterId: 'N001', workflow: 'audit_canon', providerId: 'demo', useDemoV119Fixture: true, bypassDedup: true },
    actorKey: 'h10-can01',
    doc: BIBLE_DOC,
    rawMarkdown: BIBLE_MD,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader()
  });
  assert.equal(blockedCloud.status, 422);
  assert.equal(blockedCloud.payload.status, 'CANON_BLOCKED');
  assert.equal(blockedCloud.payload.demoStubRejectedInProduction, true);
});
