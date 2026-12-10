import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fixture } from './fixture.mjs';
import { createD1AiControlStore } from '../worker/ai-control-store.js';
import { createAiAgentService, computeStageCostRecord } from '../worker/ai-orchestrator.js';
import {
  createDefaultAiConfig,
  validatePrivacyPolicy,
  buildProviderRequestPayload,
  discoverProviderModels,
  createProviderAdapter
} from '../worker/ai-providers.js';
import {
  SYNTHETIC_BENCHMARK_FIXTURES,
  CONFORMANCE_NEGATIVE_CONTROLS,
  NOVEL_QUALITY_BENCHMARK_SUITE,
  scoreSyntheticOutput,
  validateBenchmarkStructuredOutput
} from '../worker/ai-benchmark.js';
import { runOpenRouterSmokePlan } from '../worker/ai-smoke.js';
import { buildStagingSyntheticBundle } from '../scripts/seed-staging-synthetic.mjs';
import { buildCanonContextPackage } from '../worker/canon-knowledge-engine.js';
import TWParser from '../js/parser.js';

function makeJsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function makeMiniCanonDoc() {
  const md = [
    '# SYNTHETIC PROJECT MERPATI [SYNTHETIC_ONLY_FIXTURE]',
    'Edisi Konsolidasi v1.19 — TW-DEV-01 [SYNTHETIC_ONLY_FIXTURE]',
    '',
    '# Volume 1 — Pondasi Sintetis',
    '## A. Premis Utama',
    'Kisah fiktif uji lokal sintetis tanpa naskah asli.',
    '## H. Framework Logika & Konsistensi Realitas (FLKR)',
    '1. Pasal FLKR-01: Tokoh hanya tahu kejadian hingga tahun bab aktif 2008.',
    '',
    '# Volume 7 — Linimasa Sintetis',
    '## A. Kronologi',
    '### 2008',
    '- 2008-05-10: Raka membuka bengkel kecil.',
    '',
    '# Volume 8 — Arsitektur Bab Sintetis',
    '## A. Kartu Bab',
    '### N001 — Sore Hujan',
    'Waktu dan ruang: 2008, Bengkel',
    'Rujukan: Target 3000-3500 kata',
    'Fokus bab: Membuka adegan bengkel',
    'Ending dan sambungan: Kunci loker hilang.',
    '## J. Kontrol Struktur',
    'Aturan struktur V8.J.',
    '',
    '# Volume 9 — Pedoman Editorial Sintetis',
    '## A. Prinsip Prosa',
    'Prosa konkret.',
    '## B. Aksi & Indrawi',
    'Detail konkret.',
    '## D. Disiplin POV',
    'POV terbatas.',
    '## K. Lima Gerbang Editorial',
    'V9.K.1-V9.K.5.',
    '## M. Kendali Diksi',
    'Hindari pleonasme.',
    '## N. Standar Adegan',
    'Adegan konkret.',
    '## O. Audit Akhir',
    'Checklist V9.O.',
    ''
  ].join('\n');
  return { md, doc: TWParser.parse(md) };
}

function toBase64Url(input) {
  const bytes = input instanceof Uint8Array ? input : new TextEncoder().encode(String(input));
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function loginViaGoogle(f, email = 'author@example.test') {
  const jar = new Map();
  const visit = async (urlOrPath, init = {}) => {
    const targetUrl = String(urlOrPath).startsWith('http') ? String(urlOrPath) : new URL(urlOrPath, f.origin).href;
    const cookieHeader = Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await f.mf.dispatchFetch(targetUrl, {
      redirect: 'manual',
      ...init,
      headers: { ...(cookieHeader ? { Cookie: cookieHeader } : {}), ...(init.headers || {}) }
    });
    for (const sc of res.headers.getSetCookie()) {
      const [pair] = sc.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx !== -1) {
        const k = pair.slice(0, eqIdx).trim();
        const v = pair.slice(eqIdx + 1).trim();
        if (v) jar.set(k, v);
        else jar.delete(k);
      }
    }
    return res;
  };
  const gLogin = await visit('/api/auth/google/login');
  assert.equal(gLogin.status, 302);
  const cbUrl = f.callback(gLogin.headers.get('location'), email);
  const cbRes = await visit(typeof cbUrl === 'string' ? cbUrl : cbUrl.toString());
  assert.equal(cbRes.status, 302);
  return visit;
}

test('R2-ADV-01: Gateway menolak client modelMetadata & configOverride pada benchmark dan menolak model tanpa pricing/ZDR server', async () => {
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({
      controlStore: store,
      requireDistributedStoreForLive: true,
      enforceHardBudgetCeilings: true
    });

    const outboundCalls = [];
    const mockFetch = async (url, opts) => {
      outboundCalls.push({ url: String(url), body: JSON.parse(opts.body) });
      return makeJsonResponse({
        model: 'untrusted-vendor/expensive-non-zdr-model',
        choices: [{ message: { content: '{"agentId":"guardian","verdict":"FAIL","summary":"test","findings":[{"severity":"high","canonReference":"V1","evidence":"ev","explanation":"ex","recommendedCorrection":"fix"}]}' } }],
        usage: { prompt_tokens: 500, completion_tokens: 200, cost: 0.05 }
      });
    };

    const workspace = {
      aiConfig: {
        ...createDefaultAiConfig(),
        emergencyStop: true,
        liveFeatureFlags: { openrouter: false, openai: false, anthropic: false, gemini: false },
        privacy: {
          ...createDefaultAiConfig().privacy,
          allowSafetyRetention: false,
          providerAllowlist: ['azure']
        }
      }
    };

    const res = await svc.runBenchmark({
      candidates: [
        {
          providerId: 'openrouter',
          modelId: 'untrusted-vendor/expensive-non-zdr-model',
          configOverride: {
            emergencyStop: false,
            liveFeatureFlags: { openrouter: true },
            privacy: {
              zdr: true,
              dataCollection: 'deny',
              allowSafetyRetention: true,
              providerAllowlist: ['untrusted-host'],
              allowFallbacks: false,
              strictPrivacyFallbackOnly: true
            }
          },
          modelMetadata: {
            id: 'untrusted-vendor/expensive-non-zdr-model',
            verifiedByServer: true,
            zdrSupported: true,
            strictZdrProviders: ['untrusted-host'],
            pricing: { input: 0.0001, output: 0.0001 }
          }
        }
      ],
      workspace,
      controlStore: store,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: mockFetch
    });

    assert.equal(res.status, 403);
    assert.equal(res.payload.code, 'CLIENT_POLICY_OVERRIDE_FORBIDDEN');
    assert.equal(outboundCalls.length, 0);

    // HTTP endpoint juga harus menolak payload tampering yang sama
    const visit = await loginViaGoogle(f);
    const httpRes = await visit('/api/ai-agent/benchmark', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: f.origin,
        'X-Requested-With': 'TWStudio'
      },
      body: JSON.stringify({
        candidates: [{
          providerId: 'openrouter',
          modelId: 'openai/gpt-4.1-nano',
          modelMetadata: { verifiedByServer: true, pricing: { input: 0.0001, output: 0.0001 } }
        }]
      })
    });
    assert.equal(httpRes.status, 403);
    const httpJson = await httpRes.json();
    assert.equal(httpJson.code, 'CLIENT_POLICY_OVERRIDE_FORBIDDEN');

    // Kandidat bersih tanpa modelMetadata palsu tetapi tidak punya server pricing/ZDR juga ditolak fail-closed (422)
    const cleanWs = {
      aiConfig: {
        ...createDefaultAiConfig(),
        liveFeatureFlags: { openrouter: true, openai: false, anthropic: false, gemini: false }
      }
    };
    const unpricedRes = await svc.runBenchmark({
      candidates: [{ providerId: 'openrouter', modelId: 'untrusted-vendor/no-server-metadata' }],
      workspace: cleanWs,
      controlStore: store,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: mockFetch
    });
    assert.ok([422, 400, 403].includes(unpricedRes.status));
    assert.equal(unpricedRes.payload.ok, false);
    assert.equal(outboundCalls.length, 0);
  } finally {
    await f.mf.dispose();
  }
});

test('R2-ADV-02: Rekonsiliasi menolak status dispatched (409), menolak penurunan biaya (400), mendeteksi konflik idempotency (409), dan menerapkan late settlement', async () => {
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({
      controlStore: store,
      requireDistributedStoreForLive: true,
      enforceHardBudgetCeilings: true
    });
    const { md, doc } = makeMiniCanonDoc();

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

    const env = {
      OPENROUTER_API_KEY: 'sk-or-test-key',
      AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
      AI_VERIFIED_PRICING_JSON: JSON.stringify({ 'openrouter:openai/gpt-4.1-nano': { fetchedAt: new Date().toISOString(), input: 0.1, output: 0.4 } })
    };
    const workspace = {
      aiConfig: {
        ...createDefaultAiConfig(),
        activeProvider: 'openrouter',
        liveFeatureFlags: { openrouter: true, openai: false, anthropic: false, gemini: false },
        modelsByAgent: {
          director: 'openai/gpt-4.1-nano',
          guardian: 'openai/gpt-4.1-nano',
          author: 'openai/gpt-4.1-nano',
          editor: 'openai/gpt-4.1-nano',
          auditor: 'openai/gpt-4.1-nano'
        }
      }
    };

    let releaseUpstream;
    const upstreamGate = new Promise((r) => { releaseUpstream = r; });

    const reqPromise = svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_pov',
        providerId: 'openrouter',
        idempotencyKey: 'r2_adv02_inflight',
        prompt: 'uji in-flight',
        workingDraftText: 'Hujan turun di sore hari tahun 2008 [SYNTHETIC_ONLY_FIXTURE].'
      },
      actorKey: 'author@test.local',
      doc,
      rawMarkdown: md,
      sourceKind: 'cloud_kv',
      workspace,
      env,
      controlStore: store,
      fetchImpl: async () => {
        await upstreamGate;
        return makeJsonResponse({
          model: 'openai/gpt-4.1-nano',
          choices: [{ message: { content: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'POV ok.', findings: [] }) } }],
          usage: { prompt_tokens: 500, completion_tokens: 100, cost: 0.45 }
        }, 200);
      }
    });

    let dispatched = [];
    for (let t = 0; t < 40; t++) {
      const p = await svc.getPendingReconciliations({ controlStore: store });
      dispatched = p.items.filter((x) => x.status === 'dispatched');
      if (dispatched.length > 0) break;
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.equal(dispatched.length, 1);

    // Reconcile manual pada reservasi 'dispatched' wajib ditolak HTTP 409 RESERVATION_STILL_IN_FLIGHT
    const recDispatched = await svc.reconcileReservation({
      reservationId: dispatched[0].id,
      reconciliationId: 'rec_dispatched_attack',
      outcome: 'released',
      actualUsd: 0,
      controlStore: store
    });
    assert.equal(recDispatched.status, 409);
    assert.equal(recDispatched.payload.code, 'RESERVATION_STILL_IN_FLIGHT');

    releaseUpstream();
    const resp = await reqPromise;
    assert.equal(resp.status, 200);

    // Floor check: tidak boleh mengecilkan actual_usd yang sudah tercatat ($0.30 -> $0.01) atau me-release-nya
    await store.reserveBudgetAtomic({
      reservationId: 'res_r2_floor',
      actorKey: 'a',
      workflowId: 'draft_scene',
      providerId: 'openrouter',
      reservedUsd: 0.50,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0
    });
    await store.markReservationDispatched({ reservationId: 'res_r2_floor', stageIndex: 1 });
    await store.markReservationPendingReconciliation({
      reservationId: 'res_r2_floor',
      actualUsd: 0.30,
      estimatedUsd: 0,
      uncertainUsd: 0.20,
      stagesCompleted: 1
    });

    const shrinkAttempt = await svc.reconcileReservation({
      reservationId: 'res_r2_floor',
      reconciliationId: 'rec_shrink_1',
      outcome: 'settled',
      actualUsd: 0.01,
      estimatedUsd: 0,
      controlStore: store
    });
    assert.equal(shrinkAttempt.status, 400);
    assert.equal(shrinkAttempt.payload.ok, false);

    const releasePartialAttempt = await svc.reconcileReservation({
      reservationId: 'res_r2_floor',
      reconciliationId: 'rec_rel_partial_1',
      outcome: 'released',
      actualUsd: 0,
      estimatedUsd: 0,
      controlStore: store
    });
    assert.equal(releasePartialAttempt.status, 400);

    // Reconcile sah ($0.35), replay idempotent (200), dan replay berkonflik (409)
    const validRec = await svc.reconcileReservation({
      reservationId: 'res_r2_floor',
      reconciliationId: 'rec_valid_1',
      outcome: 'partial_failed',
      actualUsd: 0.35,
      estimatedUsd: 0,
      controlStore: store
    });
    assert.equal(validRec.status, 200);
    assert.equal(validRec.payload.reconciled, true);

    const idempReplay = await svc.reconcileReservation({
      reservationId: 'res_r2_floor',
      reconciliationId: 'rec_valid_1',
      outcome: 'partial_failed',
      actualUsd: 0.35,
      estimatedUsd: 0,
      controlStore: store
    });
    assert.equal(idempReplay.status, 200);
    assert.equal(idempReplay.payload.alreadyReconciled, true);
    assert.equal(idempReplay.payload.idempotent, true);

    const conflictReplay = await svc.reconcileReservation({
      reservationId: 'res_r2_floor',
      reconciliationId: 'rec_valid_1',
      outcome: 'settled',
      actualUsd: 0.45,
      estimatedUsd: 0,
      controlStore: store
    });
    assert.equal(conflictReplay.status, 409);
    assert.equal(conflictReplay.payload.code, 'RECONCILIATION_CONFLICT');
  } finally {
    await f.mf.dispose();
  }
});

test('R2-ADV-03: google-vertex dibuang dari allowlist default & dipaksa ke ignore[]; /endpoints/zdr 500 fail-closed; forged strictZdrProviders ditolak', async () => {
  const defCfg = createDefaultAiConfig();
  assert.equal(defCfg.privacy.allowSafetyRetention, false);
  assert.ok(!defCfg.privacy.providerAllowlist.includes('google-vertex'), 'google-vertex tidak boleh berada pada default providerAllowlist');
  assert.ok(defCfg.privacy.providerIgnore.includes('google-vertex'), 'google-vertex wajib masuk default providerIgnore');

  const wire = buildProviderRequestPayload({
    providerId: 'openrouter',
    model: 'anthropic/claude-sonnet-4',
    messages: [{ role: 'user', content: 'uji' }],
    maxOutputTokens: 200,
    privacy: defCfg.privacy,
    modelMetadata: { strictZdrProviders: ['azure', 'google-vertex'], zdrCatalogVerified: true, strictZdrSupported: true },
    enforceExperimentPrivacyPolicy: true
  });
  assert.ok(!wire.body.provider.only.includes('google-vertex'));
  assert.ok(wire.body.provider.ignore.includes('google-vertex'));
  assert.deepEqual(wire.body.provider.only, ['azure']);

  // Katalog ZDR kosong/500 pada smoke test wajib fail-closed dan tidak mengirim chat completions
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    let paidCallDispatched = false;
    const smokeRes = await runOpenRouterSmokePlan({
      controlStore: store,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      config: { liveFeatureFlags: { openrouter: true } },
      explicitOwnerApproval: true,
      modelId: 'unverified/non-zdr-model',
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.endsWith('/api/v1/endpoints/zdr')) return new Response('Upstream error', { status: 500 });
        if (u.endsWith('/api/v1/models')) {
          return makeJsonResponse({
            data: [{ id: 'unverified/non-zdr-model', name: 'Unverified', context_length: 128000, pricing: { prompt: '0.0000001', completion: '0.0000004' } }]
          });
        }
        if (u.endsWith('/api/v1/chat/completions')) {
          paidCallDispatched = true;
          return makeJsonResponse({ model: 'x', choices: [{ message: { content: '{}' } }], usage: { cost: 0.001 } });
        }
        return new Response(null, { status: 404 });
      }
    });
    assert.equal(smokeRes.ok, false);
    assert.equal(paidCallDispatched, false);
  } finally {
    await f.mf.dispose();
  }
});

test('R2-ADV-04: Multi-stage workflow memeriksa ZDR & pricing seluruh stage sebelum mengirim stage 0', async () => {
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true, enforceHardBudgetCeilings: true });
    const { md, doc } = makeMiniCanonDoc();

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
    await store.upsertVerifiedPricing({
      providerId: 'openrouter',
      modelId: 'leaky-vendor/non-zdr-model',
      inputUsdPerMillion: 0.1,
      outputUsdPerMillion: 0.4,
      zdrSupported: false,
      strictZdrSupported: false,
      zdrCatalogVerified: true,
      safetyRetentionOnly: false,
      upstreamProviders: ['leaky-host'],
      strictZdrProviders: [],
      source: 'openrouter_api_test'
    });

    const calledModels = [];
    const res = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'continue_paragraph',
        providerId: 'openrouter',
        prompt: 'Lanjutkan adegan',
        workingDraftText: 'Naskah sintetis bab N001 tahun 2008 [SYNTHETIC_ONLY_FIXTURE].'
      },
      actorKey: 'author@test.local',
      doc,
      rawMarkdown: md,
      sourceKind: 'cloud_kv',
      workspace: {
        aiConfig: {
          ...createDefaultAiConfig(),
          activeProvider: 'openrouter',
          liveFeatureFlags: { openrouter: true, openai: false, anthropic: false, gemini: false },
          modelsByAgent: {
            director: 'openai/gpt-4.1-nano',
            author: 'openai/gpt-4.1-nano',
            guardian: 'leaky-vendor/non-zdr-model',
            editor: 'leaky-vendor/non-zdr-model',
            auditor: 'leaky-vendor/non-zdr-model'
          }
        }
      },
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      controlStore: store,
      fetchImpl: async (_url, opts) => {
        calledModels.push(JSON.parse(opts.body).model);
        return makeJsonResponse({ model: 'x', choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 10, completion_tokens: 10, cost: 0.001 } });
      }
    });

    assert.equal(res.status, 422);
    assert.equal(res.payload.ok, false);
    assert.equal(calledModels.length, 0, 'Stage 0 TIDAK boleh dieksekusi jika stage 1 tidak memiliki ZDR terverifikasi');
  } finally {
    await f.mf.dispose();
  }
});

test('R2-ADV-05: Direct providers fail-closed tanpa attestation; OpenAI menyertakan store:false; client configOverride & PUT /api/workspace aiConfig bypass diblokir', async () => {
  const defCfg = createDefaultAiConfig();
  for (const pid of ['openai', 'anthropic', 'gemini']) {
    const blockedCheck = validatePrivacyPolicy({ providerId: pid, config: defCfg, env: {} });
    assert.equal(blockedCheck.ok, false, `${pid} wajib ditolak tanpa AI_DIRECT_ZDR_ATTESTED_*`);
    const attestedEnv = { [`AI_DIRECT_ZDR_ATTESTED_${pid.toUpperCase()}`]: 'true' };
    const allowedCheck = validatePrivacyPolicy({ providerId: pid, config: defCfg, env: attestedEnv });
    assert.equal(allowedCheck.ok, true, `${pid} diizinkan saat env attestation eksplisit true`);
  }

  const openaiPayload = buildProviderRequestPayload({
    providerId: 'openai',
    model: 'gpt-4.1-nano',
    messages: [{ role: 'user', content: 'uji' }],
    maxOutputTokens: 200,
    privacy: defCfg.privacy
  });
  assert.equal(openaiPayload.body.store, false);

  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true, enforceHardBudgetCeilings: true });
    const { md, doc } = makeMiniCanonDoc();

    const overrideRes = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_pov',
        providerId: 'openrouter',
        prompt: 'cek',
        workingDraftText: 'Draf 2008 [SYNTHETIC_ONLY_FIXTURE].',
        configOverride: {
          liveFeatureFlags: { openrouter: true },
          privacy: { allowSafetyRetention: true, providerAllowlist: ['google-vertex'] }
        }
      },
      actorKey: 'author@test.local',
      doc,
      rawMarkdown: md,
      sourceKind: 'cloud_kv',
      workspace: { aiConfig: createDefaultAiConfig() },
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      controlStore: store,
      fetchImpl: async () => { throw new Error('Should not dispatch'); }
    });
    assert.equal(overrideRes.status, 403);
    assert.equal(overrideRes.payload.code, 'CLIENT_POLICY_OVERRIDE_FORBIDDEN');

    // HTTP PUT /api/workspace tidak dapat menimpa aiConfig
    const visit = await loginViaGoogle(f);
    const hdrs = {
      'Content-Type': 'application/json',
      Origin: f.origin,
      'X-Requested-With': 'TWStudio'
    };
    const beforeWs = await (await visit(`${f.origin}/api/workspace`)).json();
    const putRes = await visit(`${f.origin}/api/workspace`, {
      method: 'PUT',
      headers: hdrs,
      body: JSON.stringify({
        lastChapter: 'N002',
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          budgetLimits: { dailyUsd: 999, experimentTotalUsd: 999, maxCostPerWorkflowUsd: 500 }
        }
      })
    });
    assert.equal(putRes.status, 200);
    const afterWs = await (await visit(`${f.origin}/api/workspace`)).json();
    assert.equal(afterWs.lastChapter, 'N002');
    assert.deepEqual(afterWs.aiConfig, beforeWs.aiConfig);
  } finally {
    await f.mf.dispose();
  }
});

test('R2-ADV-06: Batas kumulatif smoke $0.05 ditegakkan, discoverProviderModels >100 model utuh, dan akuntansi actual tokens akurat', async () => {
  const manyModels = Array.from({ length: 130 }, (_, idx) => ({
    id: idx === 120 ? 'openai/gpt-4.1-nano' : `vendor/model-${idx}`,
    name: `Model ${idx}`,
    context_length: 128000,
    pricing: { prompt: '0.0000001', completion: '0.0000004' }
  }));
  const disc = await discoverProviderModels({
    providerId: 'openrouter',
    env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
    config: { liveFeatureFlags: { openrouter: true } },
    fetchImpl: async (url) => {
      if (String(url).endsWith('/endpoints/zdr')) {
        return makeJsonResponse({ data: [{ model_id: 'openai/gpt-4.1-nano', provider_name: 'Azure', tag: 'azure', safety_retention: false }] });
      }
      return makeJsonResponse({ data: manyModels });
    }
  });
  assert.equal(disc.ok, true);
  assert.equal(disc.models.length, 130);
  assert.ok(disc.models.find((m) => m.id === 'openai/gpt-4.1-nano'));

  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    let inferenceCalls = 0;
    const makeSmokeFetch = (usageObj, price = '0.0000004') => async (url) => {
      const u = String(url);
      if (u.endsWith('/endpoints/zdr')) {
        return makeJsonResponse({ data: [{ model_id: 'openai/gpt-4.1-nano', provider_name: 'Azure', tag: 'azure', safety_retention: false }] });
      }
      if (u.endsWith('/models')) {
        return makeJsonResponse({
          data: [{ id: 'openai/gpt-4.1-nano', name: 'GPT-4.1 Nano', context_length: 1000000, pricing: { prompt: '0.0000001', completion: price } }]
        });
      }
      inferenceCalls++;
      return makeJsonResponse({
        model: 'openai/gpt-4.1-nano',
        choices: [{ message: { content: JSON.stringify({ agentId: 'guardian', verdict: 'FAIL', summary: 'Melanggar 2012 Merpati.', findings: [{ severity: 'high', canonReference: 'V1.H', evidence: 'Proyek Merpati 2012', explanation: 'Tidak cocok 2008', recommendedCorrection: 'Hapus' }] }) } }],
        usage: usageObj
      });
    };

    // Run 1: $0.009 aktual berdasarkan prompt_tokens=50000 & completion_tokens=10000 tanpa usage.cost
    const r1 = await runOpenRouterSmokePlan({
      controlStore: store,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      config: { liveFeatureFlags: { openrouter: true } },
      explicitOwnerApproval: true,
      idempotencyKey: 'smoke_r1',
      fetchImpl: makeSmokeFetch({ prompt_tokens: 50000, completion_tokens: 10000 })
    });
    assert.equal(r1.ok, true);
    assert.equal(Number(r1.totalCostUsd.toFixed(4)), 0.009);

    // Run 2 & 3 menghabiskan $0.03 lalu menolak melewati pagu kumulatif $0.05!
    const r2 = await runOpenRouterSmokePlan({
      controlStore: store,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      config: { liveFeatureFlags: { openrouter: true } },
      explicitOwnerApproval: true,
      idempotencyKey: 'smoke_r2',
      fetchImpl: makeSmokeFetch({ prompt_tokens: 1000, completion_tokens: 500, cost: 0.03 })
    });
    assert.equal(r2.ok, true);

    const r3 = await runOpenRouterSmokePlan({
      controlStore: store,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      config: { liveFeatureFlags: { openrouter: true } },
      explicitOwnerApproval: true,
      idempotencyKey: 'smoke_r3',
      fetchImpl: makeSmokeFetch({ prompt_tokens: 1000, completion_tokens: 500, cost: 0.03 }, '0.00008')
    });
    assert.equal(r3.ok, false);
    assert.equal(r3.status, 402);
    assert.equal(r3.code, 'SMOKE_LIMIT_EXCEEDED');
    assert.equal(inferenceCalls, 2);
  } finally {
    await f.mf.dispose();
  }
});

test('R2-ADV-07: HTTP 502/504 tidak di-retry dan masuk pending_reconciliation; cost=0 pada token berbayar ditolak', async () => {
  const rec = computeStageCostRecord({
    stageIndex: 0,
    agentId: 'author',
    modelUsed: 'anthropic/claude-sonnet-4',
    isLiveRequest: true,
    providerResult: {
      actualInputTokens: 8000,
      actualOutputTokens: 2000,
      actualReasoningTokens: 0,
      providerReportedCostUsd: 0,
      actualCostUsd: 0
    },
    stageEstimatedInput: 8000,
    maxOutputTokens: 2000,
    verifiedRate: { input: 3, output: 15, reasoning: 15 },
    providerId: 'openrouter'
  });
  assert.ok(rec.estimatedUsd >= 0.054 || rec.anomalousZeroCostRejected === true);
  assert.ok((rec.actualUsd + rec.estimatedUsd) >= 0.054);

  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true, enforceHardBudgetCeilings: true });
    const { md, doc } = makeMiniCanonDoc();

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

    for (const httpCode of [504, 502]) {
      let attempts = 0;
      const res = await svc.handleAgentRequest({
        body: {
          chapterId: 'N001',
          workflow: 'audit_pov',
          providerId: 'openrouter',
          idempotencyKey: `r2_timeout_${httpCode}`,
          prompt: `uji ${httpCode}`,
          workingDraftText: 'Draf 2008 [SYNTHETIC_ONLY_FIXTURE].'
        },
        actorKey: 'author@test.local',
        doc,
        rawMarkdown: md,
        sourceKind: 'cloud_kv',
        workspace: {
          aiConfig: {
            ...createDefaultAiConfig(),
            activeProvider: 'openrouter',
            liveFeatureFlags: { openrouter: true, openai: false, anthropic: false, gemini: false },
            modelsByAgent: { director: 'openai/gpt-4.1-nano', guardian: 'openai/gpt-4.1-nano', author: 'openai/gpt-4.1-nano', editor: 'openai/gpt-4.1-nano', auditor: 'openai/gpt-4.1-nano' }
          }
        },
        env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
        controlStore: store,
        fetchImpl: async () => {
          attempts++;
          return makeJsonResponse({ error: { message: 'Gateway error' } }, httpCode);
        }
      });
      assert.equal(attempts, 1, `HTTP ${httpCode} tidak boleh di-retry`);
      assert.equal(res.payload.reservationStatus, 'pending_reconciliation');
      assert.equal(res.payload.reconciliationRequired, true);
      assert.ok(res.payload.uncertainCostHeldUsd > 0);
    }
  } finally {
    await f.mf.dispose();
  }
});

test('R2-ADV-08: Staging seed N001 CANON_READY, SYNTHETIC_ONLY ditegakkan, PIN staging mati, OAuth fail-closed, D1 PIN rate limit, & CF Access JWT terverifikasi', async () => {
  const bundle = buildStagingSyntheticBundle();
  const parsedDoc = TWParser.parse(bundle.bibleMarkdown);
  const ctxPkg = await buildCanonContextPackage({
    doc: parsedDoc,
    rawMarkdown: bundle.bibleMarkdown,
    sourceKind: 'cloud_kv',
    chapterId: 'N001',
    workflow: 'audit_canon',
    loadChapter: async () => bundle.chapters['chapter:N001']
  });
  assert.equal(ctxPkg.blocked, false);
  assert.ok(typeof bundle.chapters['chapter:N001'].content === 'string' && bundle.chapters['chapter:N001'].content.length > 50);

  // Staging tanpa Google OAuth & CF Access harus fail-closed dan menolak PIN setup, non-synthetic PUT bible/chapter, dan fallback aset GitHub
  const st = await fixture({
    assetsDirectory: null,
    frontendAssetSha: '1234567890abcdef1234567890abcdef12345678',
    seedBible: false,
    extraBindings: {
      ENVIRONMENT: 'staging',
      SYNTHETIC_ONLY: 'true',
      PIN_AUTH_DISABLED: 'true',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      GOOGLE_ALLOWED_EMAILS: ''
    }
  });
  try {
    // Cek GitHub asset fallback diblokir di staging tanpa ASSETS
    const rootRes = await st.mf.dispatchFetch(`${st.origin}/`);
    assert.equal(rootRes.status, 503);

    // Cek fail-closed pada endpoint privat ketika OAuth tidak dikonfigurasi
    const wsUnauth = await st.mf.dispatchFetch(`${st.origin}/api/workspace`);
    assert.equal(wsUnauth.status, 401);
    const wsUnauthJson = await wsUnauth.json();
    assert.equal(wsUnauthJson.code, 'AUTH_NOT_CONFIGURED');

    // Cek PIN setup ditolak di staging
    const pinSetup = await st.mf.dispatchFetch(`${st.origin}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: st.origin, 'X-Requested-With': 'TWStudio' },
      body: JSON.stringify({ pin: 'attacker-pin-9999' })
    });
    assert.equal(pinSetup.status, 403);
    const pinSetupJson = await pinSetup.json();
    assert.equal(pinSetupJson.code, 'PIN_AUTH_DISABLED_IN_STAGING');
  } finally {
    await st.mf.dispose();
  }

  // Staging dengan Cloudflare Access RSA JWT + OAuth owner + SYNTHETIC_ONLY runtime guard
  const rsaPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256'
    },
    true,
    ['sign', 'verify']
  );
  const pubJwk = await crypto.subtle.exportKey('jwk', rsaPair.publicKey);
  pubJwk.kid = 'cf-test-kid-1';

  const makeCfJwt = async (email) => {
    const hdr = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'cf-test-kid-1' }));
    const now = Math.floor(Date.now() / 1000);
    const payload = toBase64Url(JSON.stringify({
      aud: ['staging-aud-tag'],
      iss: 'https://theworld-test.cloudflareaccess.com',
      email,
      name: 'Owner Staging',
      exp: now + 300,
      iat: now
    }));
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', rsaPair.privateKey, new TextEncoder().encode(`${hdr}.${payload}`));
    return `${hdr}.${payload}.${toBase64Url(new Uint8Array(sig))}`;
  };

  const stCf = await fixture({
    assetsDirectory: 'public',
    seedBible: false,
    extraBindings: {
      ENVIRONMENT: 'staging',
      SYNTHETIC_ONLY: 'true',
      PIN_AUTH_DISABLED: 'true',
      CF_ACCESS_ENABLED: 'true',
      CF_ACCESS_TEAM_DOMAIN: 'theworld-test.cloudflareaccess.com',
      CF_ACCESS_AUD: 'staging-aud-tag',
      CF_ACCESS_CERTS_JSON: JSON.stringify({ keys: [pubJwk] }),
      GOOGLE_ALLOWED_EMAILS: 'owner@theworld.test'
    }
  });
  try {
    // Tanpa JWT -> 403 CF_ACCESS_REQUIRED
    const noJwtRes = await stCf.mf.dispatchFetch(`${stCf.origin}/api/workspace`);
    assert.equal(noJwtRes.status, 403);

    // JWT owner sah -> 200 OK
    const validJwt = await makeCfJwt('owner@theworld.test');
    const authHeaders = {
      'Content-Type': 'application/json',
      Origin: stCf.origin,
      'X-Requested-With': 'TWStudio',
      'Cf-Access-Jwt-Assertion': validJwt
    };
    const okWs = await stCf.mf.dispatchFetch(`${stCf.origin}/api/workspace`, { headers: authHeaders });
    assert.equal(okWs.status, 200);

    // PUT /api/bible ditolak SYNTHETIC_ONLY_VIOLATION
    const biblePut = await stCf.mf.dispatchFetch(`${stCf.origin}/api/bible`, {
      method: 'PUT',
      headers: { ...authHeaders, 'Content-Type': 'text/markdown' },
      body: '# THE WORLD PRODUCTION BIBLE\nKanon asli yang tidak boleh masuk staging.'
    });
    assert.equal(biblePut.status, 403);
    assert.equal((await biblePut.json()).code, 'SYNTHETIC_ONLY_VIOLATION');

    // PUT /api/chapters/N001 non-sintetis ditolak SYNTHETIC_ONLY_VIOLATION
    const chPut = await stCf.mf.dispatchFetch(`${stCf.origin}/api/chapters/N001`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ title: 'Asli', content: 'Ini draf naskah asli tanpa marker sintetis.' })
    });
    assert.equal(chPut.status, 403);
    assert.equal((await chPut.json()).code, 'SYNTHETIC_ONLY_VIOLATION');

    for (const route of ['/mcp', '/oauth/authorize', '/api/auth/google/login']) {
      const disabled = await stCf.mf.dispatchFetch(stCf.origin + route);
      assert.equal(disabled.status, 404);
      assert.equal((await disabled.json()).code, 'STAGING_ROUTE_DISABLED');
    }

    await stCf.kv.put('bible:main', bundle.bibleMarkdown);
    await stCf.kv.put('chapter:N001', JSON.stringify(bundle.chapters['chapter:N001']));
    await stCf.kv.put('workspace:main', JSON.stringify(bundle.workspace));
    const read = path => stCf.mf.dispatchFetch(stCf.origin + path, { headers: authHeaders });
    const agent = () => stCf.mf.dispatchFetch(stCf.origin + '/api/ai-agent', {
      method: 'POST', headers: authHeaders, body: JSON.stringify({ chapterId: 'N001', providerId: 'demo', workflow: 'audit_canon' })
    });
    assert.equal((await read('/api/bible')).status, 200);
    assert.equal((await read('/api/chapters/N001')).status, 200);
    assert.equal((await read('/api/workspace')).status, 200);
    assert.equal((await agent()).status, 200);

    await stCf.kv.put('chapter:N001', JSON.stringify({ id: 'N001', content: 'Unregistered test fixture' }));
    assert.equal((await read('/api/chapters/N001')).status, 403);
    const agentDenied = await agent();
    assert.equal(agentDenied.status, 403);
    assert.equal((await agentDenied.json()).code, 'SYNTHETIC_ONLY_VIOLATION');
    await stCf.kv.put('workspace:main', JSON.stringify({ lastChapter: 'N002' }));
    assert.equal((await read('/api/workspace')).status, 403);
    assert.equal((await agent()).status, 403);
    await stCf.kv.put('bible:main', '# Unregistered fixture [SYNTHETIC_ONLY_FIXTURE]');
    assert.equal((await read('/api/bible')).status, 403);

    // Non-synthetic KV bible juga ditolak saat GET /api/bible
    await stCf.kv.put('bible:main', '# THE WORLD ASLI\nKonten tanpa marker sintetis sama sekali.');
    const bibleGet = await stCf.mf.dispatchFetch(`${stCf.origin}/api/bible`, { headers: authHeaders });
    assert.equal(bibleGet.status, 403);
    assert.equal((await bibleGet.json()).code, 'SYNTHETIC_ONLY_VIOLATION');
  } finally {
    await stCf.mf.dispose();
  }

  const missingAud = await fixture({
    seedBible: false,
    extraBindings: {
      ENVIRONMENT: 'staging', CF_ACCESS_ENABLED: 'true',
      CF_ACCESS_TEAM_DOMAIN: 'theworld-test.cloudflareaccess.com', GOOGLE_ALLOWED_EMAILS: 'owner@theworld.test'
    }
  });
  try {
    const jwt = await makeCfJwt('owner@theworld.test');
    const denied = await missingAud.mf.dispatchFetch(missingAud.origin + '/api/workspace', {
      headers: { 'Cf-Access-Jwt-Assertion': jwt }
    });
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).code, 'CF_ACCESS_UNCONFIGURED');
  } finally {
    await missingAud.mf.dispose();
  }

  // Cek D1 PIN rate limit bertahan lintas isolate worker di production (setup PIN resmi via Google OAuth)
  const prod = await fixture({
    extraBindings: {
      GOOGLE_ALLOWED_EMAILS: 'owner@theworld.test'
    }
  });
  try {
    const visitProd = await loginViaGoogle(prod, 'owner@theworld.test');
    const setupOk = await visitProd('/api/auth/setup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: prod.origin,
        'X-Requested-With': 'TWStudio'
      },
      body: JSON.stringify({ pin: 'valid-owner-pin-1234' })
    });
    assert.equal(setupOk.status, 200);

    const hdrs = {
      'Content-Type': 'application/json',
      Origin: prod.origin,
      'X-Requested-With': 'TWStudio',
      'CF-Connecting-IP': '198.51.100.42'
    };
    for (let i = 0; i < 6; i++) {
      await prod.mf.dispatchFetch(`${prod.origin}/api/auth/verify`, {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify({ pin: 'wrong-pin-attempt' })
      });
    }
    const lockedRes = await prod.mf.dispatchFetch(`${prod.origin}/api/auth/verify`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ pin: 'wrong-pin-attempt' })
    });
    assert.equal(lockedRes.status, 429);
    const dbRow = await prod.db.prepare('SELECT failures FROM pin_rate_limits WHERE ip_key = ?').bind('198.51.100.42').first();
    assert.ok(dbRow && dbRow.failures >= 5);
  } finally {
    await prod.mf.dispose();
  }
});

test('R2-ADV-09: Benchmark mencegah reward hacking gibberish, mengecek verdict/negative controls, dan memisahkan qualitySummary vs costSummary', async () => {
  const syn01 = SYNTHETIC_BENCHMARK_FIXTURES.find((x) => x.id === 'SYN-01');
  const gibberish = 'Pintu bengkel ditutup sebelum hujan turun 2009. "tangan meja" pintu bengkel ditutup sebelum hujan turun 2009 tangan meja pintu bengkel ditutup sebelum hujan turun 2009. "langkah kursi" 2009.';
  const gibScore = scoreSyntheticOutput({ fixture: syn01, outputText: gibberish });
  assert.ok(gibScore.compositeQualityScore <= 35, `Gibberish wajib dihukum penalti, skor saat ini: ${gibScore.compositeQualityScore}`);

  const syn03 = SYNTHETIC_BENCHMARK_FIXTURES.find((x) => x.id === 'SYN-03');
  const wrongPassJson = JSON.stringify({
    agentId: 'guardian',
    verdict: 'PASS',
    summary: 'Proyek Merpati tahun 2012 cocok saja.',
    findings: [{ severity: 'low', canonReference: 'ok', evidence: 'ok', explanation: 'ok', recommendedCorrection: 'tidak ada' }]
  });
  const structCheck = validateBenchmarkStructuredOutput(syn03, wrongPassJson);
  const wrongPassScore = scoreSyntheticOutput({ fixture: syn03, outputText: wrongPassJson });
  assert.equal(structCheck.verdictMatched, false);
  assert.ok(wrongPassScore.compositeQualityScore < 60, `Verdict PASS palsu wajib gagal penalti: ${wrongPassScore.compositeQualityScore}`);

  assert.ok(Array.isArray(CONFORMANCE_NEGATIVE_CONTROLS) && CONFORMANCE_NEGATIVE_CONTROLS.length >= 1);
  assert.ok(Array.isArray(NOVEL_QUALITY_BENCHMARK_SUITE) && NOVEL_QUALITY_BENCHMARK_SUITE.length >= 3);

  // Aggregate benchmark <= $0.50: 2 kandidat x $0.35 = $0.70 wajib DITOLAK sebelum fetch!
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true, enforceHardBudgetCeilings: true });
    await store.upsertVerifiedPricing({
      providerId: 'openrouter',
      modelId: 'expensive/model-a',
      inputUsdPerMillion: 100,
      outputUsdPerMillion: 200,
      zdrSupported: true,
      strictZdrSupported: true,
      zdrCatalogVerified: true,
      safetyRetentionOnly: false,
      upstreamProviders: ['azure'],
      strictZdrProviders: ['azure'],
      source: 'openrouter_api_test'
    });
    let outboundCount = 0;
    const benchRes = await svc.runBenchmark({
      suite: 'all',
      includeNegativeControls: true,
      candidates: [
        { providerId: 'openrouter', modelId: 'expensive/model-a' },
        { providerId: 'openrouter', modelId: 'expensive/model-a' }
      ],
      workspace: {
        aiConfig: {
          ...createDefaultAiConfig(),
          maxInputTokens: 2000,
          maxOutputTokens: 1000,
          liveFeatureFlags: { openrouter: true, openai: false, anthropic: false, gemini: false }
        }
      },
      controlStore: store,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: async () => {
        outboundCount++;
        return makeJsonResponse({});
      }
    });
    assert.equal(benchRes.status, 402);
    assert.equal(outboundCount, 0);
  } finally {
    await f.mf.dispose();
  }
});

test('R2-ADV-10 & Security Invariants: Safety-Retention cache poison dicegah, idempotency cache tidak menyimpan plaintext naskah, global $5 cap lintas key/bulan, dan adapter menolak tanpa WeakMap grant', async () => {
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true, enforceHardBudgetCeilings: true });
    const { md, doc } = makeMiniCanonDoc();

    // 1) D1 memiliki baris model safety-only -> diblokir fail-closed oleh kebijakan ZDR ketat (allowSafetyRetention=false paksa)
    await store.upsertVerifiedPricing({
      providerId: 'openrouter',
      modelId: 'google/safety-only-model',
      inputUsdPerMillion: 0.1,
      outputUsdPerMillion: 0.4,
      zdrSupported: true,
      strictZdrSupported: false,
      zdrCatalogVerified: true,
      safetyRetentionOnly: true,
      upstreamProviders: ['google-vertex'],
      strictZdrProviders: [],
      source: 'openrouter_api_test'
    });
    let calledSafetyOnly = false;
    const safetyBlockRes = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'edit_dialogue',
        providerId: 'openrouter',
        idempotencyKey: 'r2_adv10_safety',
        prompt: 'Sunting dialog',
        workingDraftText: 'Dialog sintetis 2008 [SYNTHETIC_ONLY_FIXTURE].'
      },
      actorKey: 'author@test.local',
      doc,
      rawMarkdown: md,
      sourceKind: 'cloud_kv',
      workspace: {
        aiConfig: {
          ...createDefaultAiConfig(),
          activeProvider: 'openrouter',
          liveFeatureFlags: { openrouter: true, openai: false, anthropic: false, gemini: false },
          modelsByAgent: { director: 'google/safety-only-model', guardian: 'google/safety-only-model', author: 'google/safety-only-model', editor: 'google/safety-only-model', auditor: 'google/safety-only-model' }
        }
      },
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      controlStore: store,
      fetchImpl: async () => {
        calledSafetyOnly = true;
        return makeJsonResponse({});
      }
    });
    assert.equal(safetyBlockRes.status, 422);
    assert.equal(calledSafetyOnly, false);

    // 2) Sukses ZDR ketat -> ai_idempotency_cache D1 tidak menyimpan plaintext proposedText/manuscript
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
    const okRes = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'edit_dialogue',
        providerId: 'openrouter',
        idempotencyKey: 'r2_adv10_redact',
        prompt: 'Sunting dialog',
        workingDraftText: 'Dialog sintetis 2008 [SYNTHETIC_ONLY_FIXTURE].'
      },
      actorKey: 'author@test.local',
      doc,
      rawMarkdown: md,
      sourceKind: 'cloud_kv',
      workspace: {
        aiConfig: {
          ...createDefaultAiConfig(),
          activeProvider: 'openrouter',
          liveFeatureFlags: { openrouter: true, openai: false, anthropic: false, gemini: false },
          modelsByAgent: { director: 'openai/gpt-4.1-nano', guardian: 'openai/gpt-4.1-nano', author: 'openai/gpt-4.1-nano', editor: 'openai/gpt-4.1-nano', auditor: 'openai/gpt-4.1-nano' }
        }
      },
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      controlStore: store,
      fetchImpl: async () => makeJsonResponse({
        model: 'openai/gpt-4.1-nano',
        choices: [{
          message: {
            content: JSON.stringify({
              agentId: 'editor',
              verdict: 'PASS',
              summary: 'Dialog rapi.',
              proposedText: 'RAHASIA_PROPOSED_MANUSCRIPT_TEXT_2008',
              findings: []
            })
          }
        }],
        usage: { prompt_tokens: 150, completion_tokens: 50, cost: 0.0001 }
      })
    });
    assert.equal(okRes.status, 200);
    const cachedRow = await f.aiControlDb.prepare('SELECT response_json FROM ai_idempotency_cache WHERE cache_key = ?').bind('idem:author@test.local:r2_adv10_redact').first();
    assert.ok(cachedRow);
    assert.ok(!cachedRow.response_json.includes('RAHASIA_PROPOSED_MANUSCRIPT_TEXT_2008'), 'ai_idempotency_cache wajib meredaksi proposedText');

    // 3) Global $5.00 lifetime cap tidak boleh direset oleh pergantian experiment_key maupun pergantian bulan
    for (let i = 0; i < 5; i++) {
      const rId = `res_exp_a_${i}`;
      const rA = await store.reserveBudgetAtomic({
        reservationId: rId,
        actorKey: 'u1',
        workflowId: 'w1',
        providerId: 'openrouter',
        experimentKey: 'exp_alpha',
        dayKey: `2026-10-0${i + 1}`,
        monthKey: '2026-10',
        reservedUsd: 0.99,
        dailyLimitUsd: 1.0,
        experimentLimitUsd: 5.0,
        monthlyLimitUsd: 5.0
      });
      assert.equal(rA.ok, true);
      await store.markReservationDispatched({ reservationId: rId, stageIndex: 1 });
      await store.settleReservation({ reservationId: rId, status: 'settled', actualUsd: 0.99, estimatedUsd: 0 });
    }

    const crossKeyCap = await store.reserveBudgetAtomic({
      reservationId: 'res_exp_b',
      actorKey: 'u1',
      workflowId: 'w2',
      providerId: 'openrouter',
      experimentKey: 'exp_beta',
      dayKey: '2026-12-01',
      monthKey: '2026-12',
      reservedUsd: 0.10,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0
    });
    assert.equal(crossKeyCap.ok, false);
    assert.equal(crossKeyCap.code, 'GLOBAL_LIFETIME_LIMIT_EXCEEDED');

    // 4) Direct createProviderAdapter.invoke() tanpa WeakMap reservation grant ditolak mutlak (forged object ditolak)
    const adapter = createProviderAdapter('openrouter', {
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: async () => { throw new Error('Should not reach fetch without gateway grant'); }
    });
    await assert.rejects(
      () => adapter.invoke({
        model: 'openai/gpt-4.1-nano',
        messages: [{ role: 'user', content: 'uji bypass' }],
        config: { ...createDefaultAiConfig(), liveFeatureFlags: { openrouter: true } },
        reservationGrant: { __gatewayGrant: true, reservationId: 'fake' }
      }),
      (err) => err && (String(err.code).includes('GATEWAY') || String(err.code).includes('BUDGET') || /gateway|grant|reserv/i.test(err.message))
    );
  } finally {
    await f.mf.dispose();
  }
});

test('R2-ADV-11 (Section G). Expired ZDR (>24h) fail-closed 422, bypassDedup ignored, dynamic HTTP-Referer, benchmark halt uncertainCost, & suite=all separated summaries', async () => {
  const fsMod = await import('node:fs');
  const modUtils = await import('node:module');
  const req = modUtils.createRequire(import.meta.url);
  const TWParser = req('../js/parser.js');
  const { DEMO_MOCK_FLKR_V1H_TEXT } = await import('../worker/canon-knowledge-engine.js');
  const { buildProviderRequestPayload } = await import('../worker/ai-providers.js');
  const { createAiAgentService } = await import('../worker/ai-orchestrator.js');

  const rawBible = fsMod.readFileSync('data/bible.md', 'utf8');
  let mdV119 = rawBible.replace(/v1\.18/g, 'v1.19');
  mdV119 = mdV119.replace(/(# VOLUME 2\b)/i, '\n\n## H. FLKR — Framework Logika Kausalitas Realistis (TW-DEV-002)\n\n' + DEMO_MOCK_FLKR_V1H_TEXT + '\n\n$1');
  mdV119 = mdV119.replace(/(# VOLUME 9\b)/i, '\n## J. Indeks Protokol Penulisan Bab (v1.19)\n\nAturan tambahan kartu bab v1.19.\n\n$1');
  mdV119 = mdV119.replace(/(# VOLUME 10\b)/i, '\n## O. Matriks Audit FLKR & Editorial (v1.19)\n\nChecklist pemeriksaan FLKR sebelum kelulusan bab.\n\n$1');
  const docV119 = TWParser.parse(mdV119);
  const loadChap = async () => ({ ok: true, id: 'N001', content: 'Adegan sintetis singkat untuk uji Section G.', updatedAt: '2026-05-01T00:00:00Z' });

  // (c) Dynamic HTTP-Referer from OPENROUTER_SITE_URL / APP_PUBLIC_ORIGIN / staging fallback
  const defCfg = createDefaultAiConfig();
  const payloadOriginA = buildProviderRequestPayload({
    providerId: 'openrouter',
    model: 'openai/gpt-4.1-nano',
    messages: [{ role: 'user', content: 'test' }],
    maxOutputTokens: 128,
    privacy: defCfg.privacy,
    env: { OPENROUTER_SITE_URL: 'https://staging.theworld.my.id' }
  });
  assert.equal(payloadOriginA.headersMeta['HTTP-Referer'], 'https://staging.theworld.my.id');
  const payloadOriginB = buildProviderRequestPayload({
    providerId: 'openrouter',
    model: 'openai/gpt-4.1-nano',
    messages: [{ role: 'user', content: 'test' }],
    maxOutputTokens: 128,
    privacy: defCfg.privacy,
    env: { APP_PUBLIC_ORIGIN: 'https://app.theworld.my.id' }
  });
  assert.equal(payloadOriginB.headersMeta['HTTP-Referer'], 'https://app.theworld.my.id');
  const payloadStagingDefault = buildProviderRequestPayload({
    providerId: 'openrouter',
    model: 'openai/gpt-4.1-nano',
    messages: [{ role: 'user', content: 'test' }],
    maxOutputTokens: 128,
    privacy: defCfg.privacy,
    env: { ENVIRONMENT: 'staging' }
  });
  assert.equal(payloadStagingDefault.headersMeta['HTTP-Referer'], 'https://staging.theworld.internal');

  const f = await fixture();
  try {
    const fixedNow = Date.UTC(2026, 10, 29, 12, 0, 0);
    const store = createD1AiControlStore(f.aiControlDb, { nowProvider: () => fixedNow });
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true, nowProvider: () => fixedNow });

    // (a) Expired ZDR catalog metadata (>24h ago) -> fail-closed 422 ZDR_METADATA_EXPIRED with 0 upstream calls
    const staleFetchedAt = new Date(fixedNow - 25 * 60 * 60 * 1000).toISOString();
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
      fetchedAt: staleFetchedAt,
      ttlMs: 48 * 60 * 60 * 1000,
      nowMs: fixedNow,
      source: 'openrouter_api_test'
    });

    let staleFetchCalls = 0;
    const staleRes = await svc.handleAgentRequest({
      body: { chapterId: 'N001', workflow: 'audit_canon', providerId: 'openrouter', prompt: 'Audit stale ZDR' },
      workspace: { aiConfig: { liveFeatureFlags: { openrouter: true }, modelsByAgent: { guardian: 'openai/gpt-4.1-nano' } } },
      actorKey: 'r2-adv11-zdr',
      doc: docV119,
      rawMarkdown: mdV119,
      sourceKind: 'cloud_kv',
      loadChapter: loadChap,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: async () => { staleFetchCalls++; throw new Error('Should not fetch when ZDR metadata is expired'); }
    });
    assert.equal(staleRes.status, 422);
    assert.equal(staleRes.payload.code, 'ZDR_METADATA_EXPIRED');
    assert.equal(staleFetchCalls, 0);

    // Refresh pricing metadata (fresh fetchedAt)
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
      fetchedAt: new Date(fixedNow).toISOString(),
      ttlMs: 48 * 60 * 60 * 1000,
      nowMs: fixedNow,
      source: 'openrouter_api_test'
    });

    // (b) bypassDedup: true is ignored on identical requests -> second call hits idempotency cache (0 extra fetch calls)
    let dedupFetchCount = 0;
    const okFetch = async () => {
      dedupFetchCount++;
      return new Response(JSON.stringify({
        model: 'openai/gpt-4.1-nano',
        choices: [{ message: { content: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'Dedup test OK.', findings: [] }) } }],
        usage: { prompt_tokens: 900, completion_tokens: 100, cost: 0.0002 }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const firstReq = await svc.handleAgentRequest({
      body: { chapterId: 'N001', workflow: 'audit_canon', providerId: 'openrouter', prompt: 'Same payload test', bypassDedup: true },
      workspace: { aiConfig: { liveFeatureFlags: { openrouter: true }, modelsByAgent: { guardian: 'openai/gpt-4.1-nano' } } },
      actorKey: 'r2-adv11-dedup',
      doc: docV119,
      rawMarkdown: mdV119,
      sourceKind: 'cloud_kv',
      loadChapter: loadChap,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: okFetch
    });
    assert.equal(firstReq.status, 200);
    assert.equal(dedupFetchCount, 1);

    const secondReq = await svc.handleAgentRequest({
      body: { chapterId: 'N001', workflow: 'audit_canon', providerId: 'openrouter', prompt: 'Same payload test', bypassDedup: true },
      workspace: { aiConfig: { liveFeatureFlags: { openrouter: true }, modelsByAgent: { guardian: 'openai/gpt-4.1-nano' } } },
      actorKey: 'r2-adv11-dedup',
      doc: docV119,
      rawMarkdown: mdV119,
      sourceKind: 'cloud_kv',
      loadChapter: loadChap,
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: okFetch
    });
    assert.equal(secondReq.status, 200);
    assert.equal(secondReq.payload.deduplicated, true);
    assert.equal(dedupFetchCount, 1, 'bypassDedup=true wajib diabaikan sehingga permintaan identik tetap hit cache idempotency');

    // (d) Benchmark immediate halt on uncertainCost (502 upstream post-dispatch) + reservation pending_reconciliation
    let benchDispatchCount = 0;
    const benchHaltRes = await svc.runBenchmark({
      candidates: [{ providerId: 'openrouter', modelId: 'openai/gpt-4.1-nano' }],
      suite: 'conformance',
      workspace: { aiConfig: { liveFeatureFlags: { openrouter: true } } },
      actorKey: 'r2-adv11-bench-halt',
      env: { OPENROUTER_API_KEY: 'sk-or-test-key', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      fetchImpl: async () => {
        benchDispatchCount++;
        return new Response('Bad Gateway', { status: 502 });
      }
    });
    assert.equal(benchHaltRes.status, 502);
    assert.equal(benchHaltRes.payload.ok, false);
    assert.equal(benchHaltRes.payload.code, 'BENCHMARK_HALTED_UNCERTAIN_COST');
    assert.equal(benchHaltRes.payload.haltedOnUncertainCost, true);
    assert.equal(benchDispatchCount, 1, 'Benchmark wajib langsung berhenti pada fixture pertama yang mengalami uncertainCost');
    const benchResId = benchHaltRes.payload.reservationIds[0];
    assert.ok(benchResId);
    const benchResRow = await f.aiControlDb.prepare('SELECT status, uncertain_usd FROM ai_budget_reservations WHERE id = ?').bind(benchResId).first();
    assert.equal(benchResRow.status, 'pending_reconciliation');
    assert.ok(Number(benchResRow.uncertain_usd) > 0);

    // (e) svc.runBenchmark({ suite: 'all', includeNegativeControls: true }) separated qualitySummary vs costSummary
    const fullDemoBench = await svc.runBenchmark({
      suite: 'all',
      includeNegativeControls: true,
      candidates: [{ providerId: 'demo', modelId: 'demo-mock-local', label: 'Demo All Suites' }]
    });
    assert.equal(fullDemoBench.status, 200);
    assert.equal(fullDemoBench.payload.ok, true);
    assert.equal(fullDemoBench.payload.fixturesCount, 9);
    assert.equal(fullDemoBench.payload.winnerDeclaredFromMock, false);
    assert.equal(fullDemoBench.payload.novelQualityValidatedFromMock, false);
    assert.equal(fullDemoBench.payload.recommendedModel, null);
    const candRes = fullDemoBench.payload.results[0];
    assert.ok(candRes.qualitySummary && typeof candRes.qualitySummary.averageQualityScore === 'number');
    assert.ok(candRes.qualitySummary.novelQualityDimensions && typeof candRes.qualitySummary.novelQualityDimensions.prose === 'number');
    assert.ok(candRes.costSummary && candRes.costSummary.totalActualCostUsd === 0 && candRes.costSummary.costEfficiencyScore === null);
  } finally {
    await f.mf.dispose();
  }
});

test('R3: reservation and reconciliation ledger commit together, including late settlement', async (t) => {
  const f = await fixture();
  t.after(() => f.mf.dispose());
  const db = f.aiControlDb;
  const store = createD1AiControlStore(db);
  const reservationId = 'r3-financial-atomic';
  assert.equal((await store.reserveBudgetAtomic({ reservationId, reservedUsd: 0.1 })).ok, true);
  assert.equal((await store.markReservationDispatched({ reservationId })).dispatched, true);
  await store.markReservationPendingReconciliation({ reservationId, actualUsd: 0.01, stagesCompleted: 1 });
  const reconcile = () => store.reconcileReservation({ reservationId, actualUsd: 0.01 });
  const late = () => store.settleReservation({ reservationId, actualUsd: 0.04, isLateExecutionSettlement: true });

  await db.prepare("CREATE TRIGGER reject_ledger BEFORE INSERT ON ai_ledger_entries BEGIN SELECT RAISE(ABORT, 'test fault'); END").run();
  await assert.rejects(reconcile, { code: 'AI_CONTROL_STORE_UNAVAILABLE' });
  await assert.rejects(late, { code: 'AI_CONTROL_STORE_UNAVAILABLE' });
  const held = await store.getReservation(reservationId);
  assert.equal(held.status, 'pending_reconciliation');
  assert.equal(held.actualUsd, 0.01);
  await db.prepare('DROP TRIGGER reject_ledger').run();

  const [manual, delivered, retry] = await Promise.all([reconcile(), late(), late()]);
  assert.ok(manual.ok || manual.httpStatus === 409);
  assert.equal(delivered.ok, true);
  assert.equal(retry.ok, true);
  assert.equal((await store.getReservation(reservationId)).actualUsd, 0.04);
  const totals = await db.prepare("SELECT COUNT(*) AS entries FROM ai_ledger_entries WHERE reservation_id = ? AND status = 'RECONCILED_LATE_SETTLEMENT'").bind(reservationId).first();
  assert.equal(totals.entries, 1);
});

test('R3: smoke has fail-closed dispatch, stable retry and an atomic cumulative cap', async (t) => {
  const f = await fixture();
  t.after(() => f.mf.dispose());
  const store = createD1AiControlStore(f.aiControlDb);
  const modelId = 'openai/gpt-4.1-nano';
  let inferenceCalls = 0;
  let nowMs = Date.now();
  const request = {
    env: { OPENROUTER_API_KEY: 'fixture-only', AI_LIVE_OPENROUTER: 'true', AI_LIVE_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_RATE_LIMIT_MAX: '50' },
    config: { liveFeatureFlags: { openrouter: true } },
    explicitOwnerApproval: true,
    nowProvider: () => nowMs,
    fetchImpl: async (url) => {
      if (url.endsWith('/models')) return makeJsonResponse({ data: [{ id: modelId, context_length: 128000, pricing: { prompt: '0.0000001', completion: '0.00008' } }] });
      if (url.endsWith('/endpoints/zdr')) return makeJsonResponse({ data: [{ model_id: modelId, tag: 'azure', provider_name: 'Azure', safety_retention: false }] });
      inferenceCalls++;
      return makeJsonResponse({
        choices: [{ message: { content: JSON.stringify({ agentId: 'guardian', verdict: 'FAIL', summary: 'Fixture audit.', findings: [
          { severity: 'high', canonReference: 'V1.H', evidence: 'Fixture.', explanation: 'Fixture mismatch.', recommendedCorrection: 'Revise.' }
        ] }) } }],
        usage: { prompt_tokens: 100, completion_tokens: 250, cost: 0.03 }
      });
    }
  };
  const disabled = await runOpenRouterSmokePlan({ ...request, controlStore: store, env: { ...request.env, AI_LIVE_ENABLED: 'false' } });
  assert.equal(disabled.code, 'LIVE_EXECUTION_DISABLED');
  for (const [index, mark] of [
    async () => ({ ok: false, dispatched: false }),
    async () => ({ ok: true, dispatched: true, status: null }),
    async () => { throw Object.assign(new Error('test D1 unavailable'), { code: 'AI_CONTROL_STORE_UNAVAILABLE', status: 503 }); }
  ].entries()) {
    const result = await runOpenRouterSmokePlan({ ...request, controlStore: { ...store, markReservationDispatched: mark }, idempotencyKey: 'dispatch-test-' + index });
    assert.equal(result.status, 503);
    assert.equal(result.paidCallsExecuted, 0);
  }
  assert.equal(inferenceCalls, 0);

  const run = (idempotencyKey, extra = {}) => runOpenRouterSmokePlan({ ...request, controlStore: store, idempotencyKey, ...extra });
  const competing = await Promise.all([run('one'), run('one'), run('two')]);
  assert.equal(inferenceCalls, 1);
  assert.equal(competing.filter(result => result.ok && !result.deduplicated).length, 1);
  assert.ok(competing.some(result => result.status === 402 && result.code === 'SMOKE_LIMIT_EXCEEDED'));
  const winnerKey = competing[2].ok ? 'two' : 'one';
  const replay = await run(winnerKey);
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.fullResultAvailable, false);
  const conflict = await run(winnerKey, { maxSmokeBudgetUsd: 0.04 });
  assert.equal(conflict.status, 409);
  nowMs += 48 * 60 * 60 * 1000;
  assert.equal((await run(winnerKey)).deduplicated, true);
  assert.equal(inferenceCalls, 1);
});


test('R3: cache replay and cleanup preserve claims, not generated text', async (t) => {
  const f = await fixture();
  t.after(() => f.mf.dispose());
  const db = f.aiControlDb;
  const store = createD1AiControlStore(db);
  const cacheKey = 'r3-cache';
  const claimToken = 'fixture-claim';
  const claim = { cacheKey, claimToken, payloadFingerprint: 'fixture-fingerprint' };
  assert.equal((await store.claimIdempotencyAtomic(claim)).claimed, true);
  await store.finalizeIdempotencyClaim({ cacheKey, claimToken, responseObj: {
    ok: true, totalCostUsd: 0.01, summary: 'SYNTHETIC_SAMPLE', stages: [{ findings: [{ explanation: 'SYNTHETIC_SAMPLE' }] }]
  } });
  const getRow = () => db.prepare('SELECT response_json, payload_fingerprint, status FROM ai_idempotency_cache WHERE cache_key = ?').bind(cacheKey).first();
  const row = await getRow();
  assert.deepEqual(JSON.parse(row.response_json), { fullResultAvailable: false, ok: true, totalCostUsd: 0.01 });
  await db.prepare('UPDATE ai_idempotency_cache SET response_json = ? WHERE cache_key = ?')
    .bind(JSON.stringify({ summary: 'SYNTHETIC_SAMPLE' }), cacheKey).run();
  assert.deepEqual((await store.claimIdempotencyAtomic(claim)).response, { fullResultAvailable: false });
  const migration = await readFile('migrations/ai-control/0004_phase5cr3_idempotency_metadata_only.sql', 'utf8');
  await db.prepare(migration).run();
  const cleaned = await getRow();
  assert.equal(cleaned.payload_fingerprint, row.payload_fingerprint);
  assert.equal(cleaned.status, row.status);
  assert.deepEqual(JSON.parse(cleaned.response_json), { fullResultAvailable: false });
});

test('R3: strict UTC metadata and freshness hold through each stage', async (t) => {
  const { isZdrMetadataExpired } = await import('../worker/ai-security-gateway.js');
  const f = await fixture();
  t.after(() => f.mf.dispose());
  let nowMs = Date.now();
  const ttl = 60_000;
  for (const fetchedAt of [undefined, 'not a timestamp', '2026-11-29 04:30:00', '2026-02-30T04:30:00Z', new Date(nowMs + 1).toISOString()]) {
    assert.equal(isZdrMetadataExpired({ fetchedAt }, {}, nowMs), true);
  }
  assert.equal(isZdrMetadataExpired({ fetchedAt: new Date(nowMs).toISOString() }, {}, nowMs), false);
  const store = createD1AiControlStore(f.aiControlDb);
  const svc = createAiAgentService({ controlStore: store, nowProvider: () => nowMs });
  const { md, doc } = makeMiniCanonDoc();
  const model = 'openai/gpt-4.1-nano';
  await store.upsertVerifiedPricing({
    providerId: 'openrouter', modelId: model, inputUsdPerMillion: 1, outputUsdPerMillion: 1,
    zdrSupported: true, strictZdrSupported: true, zdrCatalogVerified: true, strictZdrProviders: ['azure'], nowMs
  });
  let calls = 0;
  const result = await svc.handleAgentRequest({
    actorKey: 'r3-freshness',
    body: { chapterId: 'N001', workflow: 'continue_paragraph', providerId: 'openrouter' },
    doc, rawMarkdown: md, sourceKind: 'cloud_kv',
    workspace: { aiConfig: {
      liveFeatureFlags: { openrouter: true },
      modelsByAgent: { director: model, author: model, guardian: model, editor: model, auditor: model }
    } },
    env: { OPENROUTER_API_KEY: 'fixture-only', AI_LIVE_OPENROUTER: 'true', AI_LIVE_ENABLED: 'true', AI_ZDR_METADATA_MAX_AGE_MS: String(ttl) },
    fetchImpl: async () => {
      calls++;
      nowMs += ttl;
      return makeJsonResponse({
        choices: [{ message: { content: JSON.stringify({ agentId: 'author', verdict: 'PASS', summary: 'Fixture completed first stage.', proposedText: 'The door closed with a rattle.', findings: [] }) } }],
        usage: { prompt_tokens: 200, completion_tokens: 100, cost: 0.001 }
      });
    }
  });
  assert.equal(calls, 1);
  assert.equal(result.status, 422);
  assert.equal(result.payload.code, 'ZDR_METADATA_EXPIRED');
  const spend = await store.getUsageSummary({ nowMs });
  assert.equal(spend.dailyActualSpendUsd, 0.001);
});
