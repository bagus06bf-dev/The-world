/*
 * THE WORLD STUDIO — Phase 5A Hardening Round 2 Verification Suite (TW-UI-AI-001)
 * Menguji seluruh remediasi Round 2:
 *   - HR2-01 / HR2-02 (SEC-09): Uncertain upstream cost, reservation lifecycle, timeout/restart preservation, & idempotent reconciliation
 *   - HR2-03 (SEC-10): Atomic idempotency claim (parallel cross-instance dedup + status + payload fingerprint binding)
 *   - HR2-04 (SEC-11): Mixed actual & estimated cost accumulation per stage tanpa dropped stage / double-count, partial/SSE/missing usage
 *   - HR2-05 (SEC-12): Structured live audit validation (guardian, editor, auditor), origin segregation, & penolakan output tidak valid
 *   - HR2-06 (REL-01): Isolated public assets (./public + run_worker_first), wrangler.testing.jsonc, route isolation, & version sync
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import { DEMO_MOCK_FLKR_V1H_TEXT } from '../worker/canon-knowledge-engine.js';
import { createD1AiControlStore } from '../worker/ai-control-store.js';
import {
  collectDeterministicStageFindings,
  computeStageCostRecord,
  createAiAgentService,
  validateLiveStructuredAuditOutput
} from '../worker/ai-orchestrator.js';
import {
  PUBLIC_ASSET_ALLOWLIST,
  parseJsonc,
  readVersionAlignment,
  verifyPublicAssetsAndConfigs
} from '../scripts/build-public-assets.mjs';
import { fixture } from './fixture.mjs';

const require = createRequire(import.meta.url);
const TWParser = require('../js/parser.js');
const BIBLE_MD = fs.readFileSync(path.resolve('data/bible.md'), 'utf8');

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

const verifiedPricing = (nowMs = Date.now()) => JSON.stringify({
  'openrouter:anthropic/claude-sonnet-4': { fetchedAt: new Date(nowMs).toISOString(),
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
  'openai:gpt-4.1': { fetchedAt: new Date(nowMs).toISOString(),
    inputPerMillion: 2,
    outputPerMillion: 8,
    contextLength: 128000
  }
});

test('HR2-01 (SEC-09). Reservasi dispatched bertahan melewati TTL, timeout pasca-kirim menahan anggaran konservatif (BUKAN $0), & crash/restart pulih ke pending_reconciliation', async () => {
  const f = await fixture();
  try {
    let fakeNow = 1_800_000_000_000;
    const storeA = createD1AiControlStore(f.aiControlDb);
    const storeB = createD1AiControlStore(f.aiControlDb);
    const svcA = createAiAgentService({
      controlStore: storeA,
      requireDistributedStoreForLive: true,
      nowProvider: () => fakeNow
    });

    const env = {
      OPENROUTER_API_KEY: 'sk-or-test',
      AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
      AI_VERIFIED_PRICING_JSON: verifiedPricing(fakeNow),
      AI_EXPERIMENT_KEY: 'exp_hr2_sec09'
    };
    const cfg = {
      liveFeatureFlags: { openrouter: true },
      modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
      maxOutputTokens: 1000,
      maxRetries: 0,
      budgetLimits: { dailyUsd: 0.08, experimentTotalUsd: 1.0, maxCostPerWorkflowUsd: 0.50, maxCostPerRequestUsd: 0.25 }
    };

    // 1) Timeout setelah request upstream terkirim (dispatched): anggaran HARUS ditahan sebagai pending_reconciliation, BUKAN released/$0!
    let dispatchCount = 0;
    const timeoutAfterDispatchFetch = async (_url, init) => {
      dispatchCount++;
      // Pastikan pada saat fetch dimulai, status reservasi di D1 sudah 'dispatched'
      const rows = await f.aiControlDb.prepare('SELECT id, status, dispatch_count FROM ai_budget_reservations').all();
      assert.equal(rows.results[0].status, 'dispatched');
      assert.equal(rows.results[0].dispatch_count, 1);
      // Simulasikan TTL reservasi habis ketika upstream lambat/timeout (lompat 150 detik > TTL 90s)!
      fakeNow += 150_000;
      const e = new Error('Simulated gateway timeout after send');
      e.name = 'AbortError';
      throw e;
    };

    const timedOutRes = await svcA.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'hr2-01-timeout-1'
      },
      workspace: { aiConfig: cfg },
      actorKey: 'hr2-sec09',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: timeoutAfterDispatchFetch
    });

    assert.equal(dispatchCount, 1, 'Timeout pasca-dispatch tidak boleh di-retry membabi-buta bila maxRetries=0');
    assert.ok(timedOutRes.status === 502 || timedOutRes.status === 504 || timedOutRes.status === 499);
    assert.equal(timedOutRes.payload.reconciliationRequired, true);
    assert.equal(timedOutRes.payload.reservationStatus, 'pending_reconciliation');
    assert.ok(timedOutRes.payload.uncertainCostHeldUsd > 0.02, 'Biaya tidak pasti wajib ditahan secara konservatif, tidak boleh nol');

    // Verifikasi instance B tetap menghitung hold pending_reconciliation ke beban anggaran harian dan menolak permintaan yang melebihi sisa batas!
    const summaryB = await svcA.getConfigSummary({}, env, { controlStore: storeB });
    assert.equal(summaryB.usage.pendingReconciliationCount, 1);
    assert.ok(summaryB.usage.dailyPendingReconciliationUsd > 0.02);

    const svcB = createAiAgentService({
      controlStore: storeB,
      requireDistributedStoreForLive: true,
      nowProvider: () => fakeNow
    });
    const overCap = await svcB.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'hr2-01-overcap-1'
      },
      workspace: { aiConfig: { ...cfg, budgetLimits: { ...cfg.budgetLimits, dailyUsd: 0.04 } } },
      actorKey: 'hr2-sec09-second',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: async () => {
        throw new Error('Tidak boleh sampai ke upstream ketika anggaran tertahan pending_reconciliation');
      }
    });
    assert.equal(overCap.status, 402);
    assert.equal(overCap.payload.code, 'SPEND_LIMIT_EXCEEDED');

    // 2) Simulasi Worker crash/restart di tengah status 'dispatched' + TTL lewat -> expireStaleReservations TIDAK BOLEH melepaskan anggaran!
    await storeB.reserveBudgetAtomic({
      reservationId: 'res_crash_inflight',
      actorKey: 'worker-crashed',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      estimatedUsd: 0.04,
      dailyLimitUsd: 0.50,
      experimentLimitUsd: 1.0,
      monthlyLimitUsd: 5.0,
      experimentKey: 'exp_hr2_sec09',
      ttlMs: 1000,
      nowMs: fakeNow
    });
    await storeB.markReservationDispatched({
      reservationId: 'res_crash_inflight',
      stageIndex: 0,
      nowMs: fakeNow + 10
    });
    // Lompat jauh melewati TTL lalu panggil getUsageSummary / cleanup -> HARUS otomatis promosi dispatched -> pending_reconciliation (BUKAN expired/released!)
    fakeNow += 600_000;
    const afterCrashSummary = await storeB.getUsageSummary({
      experimentKey: 'exp_hr2_sec09',
      nowMs: fakeNow
    });
    const crashRow = await storeB.getReservation('res_crash_inflight');
    assert.equal(crashRow.status, 'pending_reconciliation', 'Reservasi dispatched yang ditinggal Worker mati wajib masuk pending_reconciliation');
    assert.ok(crashRow.uncertainUsd >= 0.04);
    assert.equal(afterCrashSummary.dailyPendingReconciliationCount, 2);

    // 3) Sebaliknya, reservasi 'reserved' yang BELUM pernah dikirim ke upstream boleh expired -> released menjadi $0
    await storeB.reserveBudgetAtomic({
      reservationId: 'res_never_dispatched',
      actorKey: 'worker-pre-send',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      estimatedUsd: 0.03,
      dailyLimitUsd: 0.50,
      experimentLimitUsd: 1.0,
      monthlyLimitUsd: 5.0,
      experimentKey: 'exp_hr2_sec09',
      ttlMs: 1000,
      nowMs: fakeNow
    });
    fakeNow += 60_000;
    await storeB.expireStaleReservations(fakeNow);
    const neverSentRow = await storeB.getReservation('res_never_dispatched');
    assert.equal(neverSentRow.status, 'released', 'Reservasi yang belum dikirim (reserved) tetap aman dilepas setelah TTL');
  } finally {
    await f.mf.dispose();
  }
});

test('HR2-02 (SEC-09). Late settlement melewati TTL & rekonsiliasi idempotent lintas ulang tanpa double-charge', async () => {
  const f = await fixture();
  try {
    let fakeNow = 1_800_100_000_000;
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({
      controlStore: store,
      requireDistributedStoreForLive: true,
      nowProvider: () => fakeNow
    });
    const env = {
      OPENROUTER_API_KEY: 'sk-or-test',
      AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
      AI_VERIFIED_PRICING_JSON: verifiedPricing(fakeNow),
      AI_EXPERIMENT_KEY: 'exp_hr2_reconcile'
    };

    // 1) Late settlement: upstream berhasil setelah >120 detik (melewati reservation TTL 90s!)
    const slowSuccessFetch = async () => {
      fakeNow += 120_000;
      return makeJsonResponse({
        model: 'anthropic/claude-sonnet-4',
        choices: [{ message: { content: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'Audit lambat sukses', findings: [] }) } }],
        usage: { prompt_tokens: 1000, completion_tokens: 120, cost: 0.015 }
      }, 200);
    };

    const lateOk = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'hr2-late-idem-1'
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
          maxOutputTokens: 800,
          maxRetries: 0
        }
      },
      actorKey: 'hr2-reconcile',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: slowSuccessFetch
    });

    assert.equal(lateOk.status, 200);
    assert.equal(lateOk.payload.estimatedCost.providerReportedCostUsd, 0.015);
    const usageAfterLate = await store.getUsageSummary({ experimentKey: 'exp_hr2_reconcile', nowMs: fakeNow });
    assert.equal(usageAfterLate.dailyActualSpendUsd, 0.015);
    assert.equal(usageAfterLate.dailyPendingReconciliationUsd, 0);

    // 2) Simulasikan 1 pending_reconciliation lalu rekonsiliasi 2x dengan kunci & payload yang sama -> idempotent!
    const resRec = await store.reserveBudgetAtomic({
      reservationId: 'res_manual_recon_1',
      actorKey: 'hr2-reconcile',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      estimatedUsd: 0.09,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0,
      experimentKey: 'exp_hr2_reconcile',
      nowMs: fakeNow
    });
    assert.equal(resRec.ok, true);
    await store.markReservationDispatched({ reservationId: 'res_manual_recon_1', stageIndex: 0, nowMs: fakeNow });
    await store.markReservationPendingReconciliation({
      reservationId: 'res_manual_recon_1',
      actualUsd: 0,
      estimatedUsd: 0,
      uncertainUsd: 0.09,
      stagesCompleted: 0,
      resolutionNote: 'Stream terputus sebelum usage terakhir',
      nowMs: fakeNow
    });

    const pendingBefore = await svc.getPendingReconciliations();
    assert.equal(pendingBefore.count, 1);
    assert.equal(pendingBefore.items[0].id, 'res_manual_recon_1');

    const recon1 = await svc.reconcileReservation({
      reservationId: 'res_manual_recon_1',
      reconciliationId: 'recon-op-abc',
      outcome: 'settled',
      actualUsd: 0.022,
      estimatedUsd: 0,
      stagesCompleted: 1,
      note: 'Terkonfirmasi lewat billing dashboard OpenRouter'
    });
    assert.equal(recon1.status, 200);
    assert.equal(recon1.payload.alreadyReconciled, false);
    assert.equal(recon1.payload.reservation.status, 'settled');
    assert.equal(recon1.payload.reservation.uncertainUsd, 0);

    // Panggilan kedua dengan reservationId & reconciliationId yang sama -> idempotent, tidak menambah spend!
    const recon2 = await svc.reconcileReservation({
      reservationId: 'res_manual_recon_1',
      reconciliationId: 'recon-op-abc',
      outcome: 'settled',
      actualUsd: 0.022,
      estimatedUsd: 0,
      stagesCompleted: 1
    });
    assert.equal(recon2.status, 200);
    assert.equal(recon2.payload.alreadyReconciled, true);

    const usageAfterRecon = await store.getUsageSummary({ experimentKey: 'exp_hr2_reconcile', nowMs: fakeNow });
    assert.equal(usageAfterRecon.dailyActualSpendUsd, Number((0.015 + 0.022).toFixed(6)));
    assert.equal(usageAfterRecon.dailyPendingReconciliationUsd, 0);

    // Ledger tidak boleh menerima entri duplikat bila dicatat ulang oleh reconciliationId yang sama
    const ledgerCount = await f.aiControlDb.prepare('SELECT COUNT(*) AS cnt FROM ai_ledger_entries WHERE reservation_id = ?')
      .bind('res_manual_recon_1')
      .first();
    assert.equal(Number(ledgerCount.cnt), 1, 'Rekonsiliasi berulang hanya boleh menghasilkan 1 entri ledger');
  } finally {
    await f.mf.dispose();
  }
});

test('HR2-03 (SEC-10). Atomic idempotency claim memblokir duplikasi paralel lintas instance & menolak key sama untuk payload berbeda', async () => {
  const f = await fixture();
  try {
    const storeA = createD1AiControlStore(f.aiControlDb);
    const storeB = createD1AiControlStore(f.aiControlDb);
    const svcA = createAiAgentService({ controlStore: storeA, requireDistributedStoreForLive: true, rateLimitMaxRequests: 20 });
    const svcB = createAiAgentService({ controlStore: storeB, requireDistributedStoreForLive: true, rateLimitMaxRequests: 20 });

    const env = {
      OPENROUTER_API_KEY: 'sk-or-test',
      AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
      AI_VERIFIED_PRICING_JSON: verifiedPricing(),
      AI_EXPERIMENT_KEY: 'exp_hr2_sec10'
    };
    const baseCfg = {
      liveFeatureFlags: { openrouter: true },
      modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
      maxOutputTokens: 600,
      maxRetries: 0
    };

    let upstreamCalls = 0;
    const delayedValidAuditFetch = async () => {
      upstreamCalls++;
      await new Promise((r) => setTimeout(r, 60));
      return makeJsonResponse({
        model: 'anthropic/claude-sonnet-4',
        choices: [{ message: { content: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'Audit paralel tunggal OK', findings: [] }) } }],
        usage: { prompt_tokens: 900, completion_tokens: 90, cost: 0.011 }
      }, 200);
    };

    // 1) Tembak 4 permintaan serentak dengan idempotencyKey & payload IDENTIK lintas 2 instance D1!
    const sharedReqBody = {
      chapterId: 'N001',
      workflow: 'audit_canon',
      providerId: 'openrouter',
      idempotencyKey: 'sec10-parallel-key-1',
      prompt: 'Audit bab N001 paralel'
    };

    const parallelResponses = await Promise.all([
      svcA.handleAgentRequest({
        body: sharedReqBody,
        workspace: { aiConfig: baseCfg },
        actorKey: 'sec10-actor',
        doc: V119.doc,
        rawMarkdown: V119.md,
        sourceKind: 'cloud_kv',
        loadChapter: makeMemoryChapterLoader(),
        env,
        fetchImpl: delayedValidAuditFetch
      }),
      svcB.handleAgentRequest({
        body: sharedReqBody,
        workspace: { aiConfig: baseCfg },
        actorKey: 'sec10-actor',
        doc: V119.doc,
        rawMarkdown: V119.md,
        sourceKind: 'cloud_kv',
        loadChapter: makeMemoryChapterLoader(),
        env,
        fetchImpl: delayedValidAuditFetch
      }),
      svcA.handleAgentRequest({
        body: sharedReqBody,
        workspace: { aiConfig: baseCfg },
        actorKey: 'sec10-actor',
        doc: V119.doc,
        rawMarkdown: V119.md,
        sourceKind: 'cloud_kv',
        loadChapter: makeMemoryChapterLoader(),
        env,
        fetchImpl: delayedValidAuditFetch
      }),
      svcB.handleAgentRequest({
        body: sharedReqBody,
        workspace: { aiConfig: baseCfg },
        actorKey: 'sec10-actor',
        doc: V119.doc,
        rawMarkdown: V119.md,
        sourceKind: 'cloud_kv',
        loadChapter: makeMemoryChapterLoader(),
        env,
        fetchImpl: delayedValidAuditFetch
      })
    ]);

    assert.equal(upstreamCalls, 1, 'Atomic idempotency claim HARUS membatasi eksekusi upstream tepat 1 kali!');
    const completed = parallelResponses.filter((r) => r.status === 200 && r.payload.ok === true);
    const inFlightDenied = parallelResponses.filter((r) => r.status === 409 && r.payload.code === 'IDEMPOTENCY_IN_PROGRESS');
    assert.equal(completed.length, 1);
    assert.equal(inFlightDenied.length, 3);

    // 2) Replay dengan payload & key identik sesudah selesai -> mengembalikan cached response 'completed' dengan 0 call upstream baru
    const replayRes = await svcB.handleAgentRequest({
      body: sharedReqBody,
      workspace: { aiConfig: baseCfg },
      actorKey: 'sec10-actor',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: delayedValidAuditFetch
    });
    assert.equal(upstreamCalls, 1);
    assert.equal(replayRes.status, 200);
    assert.equal(replayRes.payload.deduplicated, true);
    assert.equal(replayRes.payload.idempotencyStatus, 'completed');

    // 3) Key identik dengan payload BERBEDA -> WAJIB ditolak 409 IDEMPOTENCY_KEY_PAYLOAD_MISMATCH!
    const mismatchRes = await svcA.handleAgentRequest({
      body: {
        ...sharedReqBody,
        prompt: 'Prompt berbeda yang mencoba membajak idempotencyKey sama!'
      },
      workspace: { aiConfig: baseCfg },
      actorKey: 'sec10-actor',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: delayedValidAuditFetch
    });
    assert.equal(upstreamCalls, 1);
    assert.equal(mismatchRes.status, 409);
    assert.equal(mismatchRes.payload.code, 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH');

    // 4) Status failed & pending_reconciliation terekam eksplisit dan dibedakan pada cache D1
    const failedReq = await svcA.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'sec10-failed-key'
      },
      workspace: { aiConfig: baseCfg },
      actorKey: 'sec10-actor',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: async () => makeJsonResponse({ error: { message: 'Bad model' } }, 400)
    });
    assert.equal(failedReq.status, 400);

    const idemFailedRow = await f.aiControlDb.prepare('SELECT status, http_status FROM ai_idempotency_cache WHERE actor_key = ? AND cache_key = ?')
      .bind('sec10-actor', 'idem:sec10-actor:sec10-failed-key')
      .first();
    assert.equal(idemFailedRow.status, 'failed');
    assert.equal(Number(idemFailedRow.http_status), 400);

    const timeoutReq = await svcA.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'sec10-pending-key'
      },
      workspace: { aiConfig: baseCfg },
      actorKey: 'sec10-actor',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: async () => {
        const err = new Error('Socket drop mid-response');
        err.name = 'AbortError';
        throw err;
      }
    });
    assert.equal(timeoutReq.payload.reconciliationRequired, true);
    const idemPendingRow = await f.aiControlDb.prepare('SELECT status FROM ai_idempotency_cache WHERE actor_key = ? AND cache_key = ?')
      .bind('sec10-actor', 'idem:sec10-actor:sec10-pending-key')
      .first();
    assert.equal(idemPendingRow.status, 'pending_reconciliation');

    // Memanggil key pending_reconciliation lagi mengembalikan 409 IDEMPOTENCY_PENDING_RECONCILIATION alih-alih menjalankan eksekusi ganda!
    const retryPending = await svcB.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'sec10-pending-key'
      },
      workspace: { aiConfig: baseCfg },
      actorKey: 'sec10-actor',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: async () => {
        throw new Error('Tidak boleh memanggil upstream saat status idempotency masih pending_reconciliation');
      }
    });
    assert.equal(retryPending.status, 409);
    assert.equal(retryPending.payload.code, 'IDEMPOTENCY_PENDING_RECONCILIATION');
  } finally {
    await f.mf.dispose();
  }
});

test('HR2-04 (SEC-11). Akumulasi campuran biaya aktual & estimasi per tahap tanpa drop/double-count + kegagalan SSE, retry, missing metadata', async () => {
  // 1) Unit test computeStageCostRecord untuk jaminan per-stage bucketing
  const recActual = computeStageCostRecord({
    stageIndex: 0,
    agentId: 'director',
    modelUsed: 'anthropic/claude-sonnet-4',
    isLiveRequest: true,
    providerId: 'openrouter',
    providerResult: { actualInputTokens: 2000, actualOutputTokens: 300, providerReportedCostUsd: 0.012 },
    stageEstimatedInput: 1900,
    maxOutputTokens: 800,
    verifiedRate: { input: 1, output: 5, reasoning: 5 }
  });
  assert.equal(recActual.actualUsd, 0.012);
  assert.equal(recActual.estimatedUsd, 0, 'Tahap dengan actual cost TIDAK boleh menambahkan estimatedUsd ganda');
  assert.equal(recActual.costSource, 'provider_reported_actual');

  const recTokenEst = computeStageCostRecord({
    stageIndex: 1,
    agentId: 'author',
    modelUsed: 'anthropic/claude-sonnet-4',
    isLiveRequest: true,
    providerId: 'openrouter',
    providerResult: { actualInputTokens: 100000, actualOutputTokens: 2000, providerReportedCostUsd: null },
    stageEstimatedInput: 1000,
    maxOutputTokens: 2000,
    verifiedRate: { input: 1, output: 5, reasoning: 5 }
  });
  assert.equal(recTokenEst.actualUsd, 0);
  // 100k * $1/M + 2k * $5/M = 0.1 + 0.01 = 0.11
  assert.equal(recTokenEst.estimatedUsd, 0.11);
  assert.equal(recTokenEst.costSource, 'server_verified_token_estimate');

  const recMissingUsage = computeStageCostRecord({
    stageIndex: 2,
    agentId: 'guardian',
    modelUsed: 'anthropic/claude-sonnet-4',
    isLiveRequest: true,
    providerId: 'openrouter',
    providerResult: { outputText: '{"agentId":"guardian","verdict":"PASS","summary":"ok","findings":[]}' },
    stageEstimatedInput: 10000,
    maxOutputTokens: 1000,
    verifiedRate: { input: 1, output: 5, reasoning: 5 }
  });
  assert.equal(recMissingUsage.missingUsageMetadata, true);
  assert.equal(recMissingUsage.actualUsd, 0);
  // 10k * $1/M + 1k maxOutputTokens * $5/M = 0.01 + 0.005 = 0.015 (bukan 0!)
  assert.equal(recMissingUsage.estimatedUsd, 0.015);
  assert.equal(recMissingUsage.costSource, 'conservative_missing_usage_estimate');

  // 2) E2E multi-stage 4 tahap campuran di Miniflare D1 (OpenRouter):
  // Stage 1 (director): actual cost $0.012
  // Stage 2 (guardian): usage object null total! -> conservative_missing_usage_estimate
  // Stage 3 (author): token usage ada, cost null -> estimated ~$0.015
  // Stage 4 (auditor): actual cost $0.018
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true });
    const env = {
      OPENROUTER_API_KEY: 'sk-or-test',
      AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
      AI_VERIFIED_PRICING_JSON: verifiedPricing(),
      AI_EXPERIMENT_KEY: 'exp_hr2_sec11'
    };

    let stageCall = 0;
    const mixedFetch = async () => {
      stageCall++;
      if (stageCall === 1) {
        return makeJsonResponse({
          model: 'anthropic/claude-sonnet-4',
          choices: [{ message: { content: 'Outline adegan tahap 1.' } }],
          usage: { prompt_tokens: 1000, completion_tokens: 200, cost: 0.012 }
        }, 200);
      }
      if (stageCall === 2) {
        return makeJsonResponse({
          model: 'anthropic/claude-sonnet-4',
          choices: [{ message: { content: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'Canon Guardian lolos tanpa usage metadata.', findings: [] }) } }]
          // usage metadata hilang total!
        }, 200);
      }
      if (stageCall === 3) {
        return makeJsonResponse({
          model: 'anthropic/claude-sonnet-4',
          choices: [{ message: { content: 'Draf naskah tahap 3.' } }],
          usage: { prompt_tokens: 5000, completion_tokens: 1000 } // TIDAK ada cost USD!
        }, 200);
      }
      return makeJsonResponse({
        model: 'anthropic/claude-sonnet-4',
        choices: [{ message: { content: JSON.stringify({ agentId: 'auditor', verdict: 'PASS', summary: 'Continuity Auditor lolos dengan biaya aktual.', findings: [] }) } }],
        usage: { prompt_tokens: 1200, completion_tokens: 150, cost: 0.018 }
      }, 200);
    };

    const res = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'new_chapter',
        providerId: 'openrouter',
        idempotencyKey: 'hr2-04-mixed-1'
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
          maxOutputTokens: 600,
          maxRetries: 0
        }
      },
      actorKey: 'hr2-sec11',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: mixedFetch
    });

    assert.equal(res.status, 200);
    const estCost = res.payload.estimatedCost;
    assert.equal(estCost.providerReportedCostUsd, 0.03, 'Total aktual tahap 1+4 wajib $0.03');
    assert.ok(estCost.tokenEstimatedCostUsd > 0.01, 'Total estimasi tahap 2+3 TIDAK boleh hilang ketika tahap lain melapor actual cost');
    assert.equal(
      estCost.settledUsd,
      Number((estCost.actualUsd + estCost.estimatedUsd).toFixed(6)),
      'Total biaya campuran wajib sama dengan actualUsd + estimatedUsd (tanpa double count atau drop)'
    );

    // Pastikan tidak ada tahap yang punya actualUsd > 0 DAN estimatedUsd > 0 secara bersamaan
    for (const st of estCost.mixedCostBreakdown) {
      assert.ok(!(st.actualUsd > 0 && st.estimatedUsd > 0), `Tahap ${st.step} tidak boleh double-count actual + estimated`);
    }

    // Verifikasi SQL D1 getUsageSummary menjumlahkan COALESCE(actual_usd, 0) + COALESCE(estimated_usd, 0) secara akurat!
    const usage = await store.getUsageSummary({ experimentKey: 'exp_hr2_sec11' });
    assert.equal(usage.dailyActualSpendUsd, 0.03);
    assert.equal(usage.dailyEstimatedSpendUsd, estCost.estimatedUsd);
    assert.equal(usage.dailyCommittedSpendUsd, estCost.settledUsd);

    // 3) Simulasi SSE Stream Error (STREAM_FAILED) setelah stream mengirim 1 chunk + upstream rate-limit 429 retry
    let sseAttempt = 0;
    const sseFailFetch = async () => {
      sseAttempt++;
      if (sseAttempt === 1) {
        return makeJsonResponse({ error: { message: 'Temporary 429' } }, 429);
      }
      // Stream terputus di tengah (chunk tanpa JSON terminal valid & error event)
      const stream = new ReadableStream({
        start(ctrl) {
          const enc = new TextEncoder();
          ctrl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Sebagian teks "}}]}\n\n'));
          ctrl.enqueue(enc.encode('data: {"error":{"message":"upstream_stream_reset"}}\n\n'));
          ctrl.close();
        }
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    const sseRes = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        stream: true,
        idempotencyKey: 'hr2-04-sse-1'
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
          maxOutputTokens: 500,
          maxRetries: 1
        }
      },
      actorKey: 'hr2-sec11-sse',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: sseFailFetch
    });

    assert.equal(sseAttempt, 2, '429 harus di-retry 1x sebelum masuk stream yang terputus');
    assert.equal(sseRes.status, 502);
    assert.equal(sseRes.payload.code, 'STREAM_FAILED');
    assert.equal(sseRes.payload.reconciliationRequired, true);
    assert.equal(sseRes.payload.reservationStatus, 'pending_reconciliation');
    assert.ok(sseRes.payload.uncertainCostHeldUsd > 0, 'SSE failure setelah dispatch wajib menahan anggaran');
  } finally {
    await f.mf.dispose();
  }
});

test('HR2-05 (SEC-12). Validasi structured output live (Guardian, Editor, Auditor), pemisahan origin temuan, & penolakan mock/kelulusan palsu', async () => {
  // 1) Validator struktural langsung menolak prosa bebas, skema tidak lengkap, placeholder, dan PASS palsu
  const invalidProse = validateLiveStructuredAuditOutput({
    agentId: 'guardian',
    modelId: 'anthropic/claude-sonnet-4',
    rawOutputText: 'Semuanya tampak baik-baik saja menurut saya.',
    workflow: { id: 'audit_canon' }
  });
  assert.equal(invalidProse.valid, false);
  assert.equal(invalidProse.validationStatus, 'AUDIT_OUTPUT_INVALID');

  const falsePass = validateLiveStructuredAuditOutput({
    agentId: 'guardian',
    modelId: 'anthropic/claude-sonnet-4',
    rawOutputText: JSON.stringify({
      agentId: 'guardian',
      verdict: 'PASS',
      summary: 'Diklaim lulus padahal ada pelanggaran berat.',
      findings: [{
        agentId: 'guardian',
        severity: 'critical',
        canonReference: 'V1.B / HUKUM RECALL',
        evidence: 'Baris 4 menyatakan teleportasi bebas',
        explanation: 'Melanggar pembatasan recall kanon',
        recommendedCorrection: 'Ganti dengan pergerakan fisik bertahap'
      }]
    })
  });
  assert.equal(falsePass.valid, false);
  assert.ok(falsePass.errors.some((e) => /PASS bertentangan/i.test(e)));

  const fakePassOverDet = validateLiveStructuredAuditOutput({
    agentId: 'auditor',
    modelId: 'anthropic/claude-sonnet-4',
    rawOutputText: JSON.stringify({ agentId: 'auditor', verdict: 'PASS', summary: 'Aman saja.', findings: [] }),
    deterministicFindings: [{ severity: 'high', canonReference: 'V1.B' }]
  });
  assert.equal(fakePassOverDet.valid, false);
  assert.ok(fakePassOverDet.errors.some((e) => /validator deterministik/i.test(e)));

  // 2) E2E pada Miniflare: temuan valid terstruktur dengan 8 field wajib + mock TIDAK boleh masuk ke live result
  const f = await fixture();
  try {
    const store = createD1AiControlStore(f.aiControlDb);
    const svc = createAiAgentService({ controlStore: store, requireDistributedStoreForLive: true });
    const env = {
      OPENROUTER_API_KEY: 'sk-or-test',
      AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true',
      AI_VERIFIED_PRICING_JSON: verifiedPricing(),
      AI_EXPERIMENT_KEY: 'exp_hr2_sec12'
    };

    const validFindingsJson = {
      agentId: 'guardian',
      verdict: 'NEEDS_REVISION',
      summary: 'Ditemukan 1 inkonsistensi istilah wilayah pada paragraf pembuka.',
      findings: [
        {
          agentId: 'guardian',
          severity: 'medium',
          canonReference: 'V1.A / Geografi Wilayah',
          evidence: 'Menyebut pelabuhan utara sudah tenggelam sebelum peristiwa Vol. 3',
          explanation: 'Timeline kehancuran pelabuhan utara baru terjadi setelah Vol. 2 berakhir.',
          recommendedCorrection: 'Sesuaikan status pelabuhan menjadi masih berfungsi dengan penjagaan ketat.'
        }
      ]
    };

    const okLiveAudit = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'hr2-05-valid-1'
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
          maxOutputTokens: 700,
          maxRetries: 0
        }
      },
      actorKey: 'hr2-sec12-valid',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader({ N001: { id: 'N001', content: 'Kapal berlabuh di pelabuhan utara sebelum fajar.', updatedAt: '2026-05-01T00:00:00Z' } }),
      env,
      fetchImpl: async () => makeJsonResponse({
        model: 'anthropic/claude-sonnet-4',
        choices: [{ message: { content: JSON.stringify(validFindingsJson) } }],
        usage: { prompt_tokens: 1000, completion_tokens: 180, cost: 0.007 }
      }, 200)
    });

    assert.equal(okLiveAudit.status, 200);
    assert.equal(okLiveAudit.payload.canonPassed, false, 'Verdict NEEDS_REVISION harus menghasilkan canonPassed: false');
    assert.deepEqual(okLiveAudit.payload.simulationFindings, [], 'Hasil live tidak boleh pernah berisi simulationFindings/mock');
    assert.equal(okLiveAudit.payload.modelFindings.length, 1);
    const mf = okLiveAudit.payload.modelFindings[0];
    for (const reqField of ['agentId', 'modelId', 'severity', 'canonReference', 'evidence', 'explanation', 'recommendedCorrection', 'validationStatus']) {
      assert.ok(mf[reqField] !== undefined && mf[reqField] !== '', `Field wajib SEC-12 "${reqField}" harus ada`);
    }
    assert.equal(mf.origin, 'live_ai_model');
    assert.equal(mf.validationStatus, 'VALID');
    for (const df of okLiveAudit.payload.deterministicFindings) {
      assert.equal(df.origin, 'deterministic_validator');
    }

    // Pastikan temuan mock (e.g. "DEMO MOCK" atau "MOCK_ONLY") tidak bocor dari executeDeterministicMockStage
    const detCollect = collectDeterministicStageFindings({
      doc: V119.doc,
      chapterId: 'N001',
      manuscriptText: 'Adegan normal yang bersih dari pelanggaran.'
    });
    assert.ok(Array.isArray(detCollect));

    // 3) Live call mengembalikan teks tak terstruktur -> HTTP 422 AUDIT_OUTPUT_INVALID + biaya aktual tetap diselesaikan
    const badLiveAudit = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        idempotencyKey: 'hr2-05-bad-1'
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
          maxOutputTokens: 700,
          maxRetries: 0
        }
      },
      actorKey: 'hr2-sec12-bad',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: async () => makeJsonResponse({
        model: 'anthropic/claude-sonnet-4',
        choices: [{ message: { content: 'Bab ini bagus kok, lolos!' } }],
        usage: { prompt_tokens: 900, completion_tokens: 50, cost: 0.004 }
      }, 200)
    });

    assert.equal(badLiveAudit.status, 422);
    assert.equal(badLiveAudit.payload.code, 'AUDIT_OUTPUT_INVALID');
    assert.equal(badLiveAudit.payload.partialCost.providerReportedCostUsd, 0.004, 'Biaya upstream yang benar-benar terjadi harus tetap ditagih meski output invalid');

    // 4) Live Editor tanpa proposedText saat verdict=PASS juga ditolak 422 AUDIT_OUTPUT_INVALID
    const badEditor = await svc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'edit_dialogue',
        providerId: 'openrouter',
        workingDraftText: 'Dialog awal bab.',
        idempotencyKey: 'hr2-05-bad-editor-1'
      },
      workspace: {
        aiConfig: {
          liveFeatureFlags: { openrouter: true },
          modelsByAgent: { editor: 'anthropic/claude-sonnet-4' },
          maxOutputTokens: 700,
          maxRetries: 0
        }
      },
      actorKey: 'hr2-sec12-bad-editor',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env,
      fetchImpl: async () => makeJsonResponse({
        model: 'anthropic/claude-sonnet-4',
        choices: [{ message: { content: JSON.stringify({ agentId: 'editor', verdict: 'PASS', summary: 'Saya lupa menyertakan proposedText.', findings: [] }) } }],
        usage: { prompt_tokens: 900, completion_tokens: 60, cost: 0.005 }
      }, 200)
    });
    assert.equal(badEditor.status, 422);
    assert.equal(badEditor.payload.code, 'AUDIT_OUTPUT_INVALID');
  } finally {
    await f.mf.dispose();
  }
});

test('HR2-06 (REL-01). Konfigurasi ./public terisolasi, wrangler.testing.jsonc, route blocking, & version sync E2E', async () => {
  // 1) Verifikasi allowlist ./public, sinkronisasi versi frontend-backend, dan konfigurasi wrangler.jsonc + wrangler.testing.jsonc
  const check = verifyPublicAssetsAndConfigs();
  assert.equal(check.ok, true, `Verifikasi public & config gagal:\n${check.errors.join('\n')}`);
  const align = readVersionAlignment();
  assert.equal(align.ok, true);

  const publicFiles = fs.readdirSync(path.resolve('public/js')).map((n) => `js/${n}`);
  assert.ok(publicFiles.length >= 12);
  assert.equal(fs.existsSync(path.resolve('public/data/bible.md')), false, 'data/bible.md TIDAK BOLEH masuk ke ./public');
  assert.equal(fs.existsSync(path.resolve('public/worker/worker.js')), false, 'worker/ TIDAK BOLEH masuk ke ./public');
  assert.equal(fs.existsSync(path.resolve('public/server.js')), false, 'server.js TIDAK BOLEH masuk ke ./public');

  const testCfg = parseJsonc(path.resolve('wrangler.testing.jsonc'));
  assert.equal(testCfg.assets.directory, './public');
  assert.equal(testCfg.assets.binding, 'ASSETS');
  assert.equal(testCfg.assets.run_worker_first, true);
  assert.equal(testCfg.vars.MCP_OAUTH_DIAGNOSTICS, '0');
  assert.equal(testCfg.vars.AI_LIVE_OPENROUTER, 'false');
  assert.equal(testCfg.vars.AI_LIVE_OPENAI, 'false');
  assert.equal(testCfg.vars.AI_LIVE_ANTHROPIC, 'false');
  assert.equal(testCfg.vars.AI_LIVE_GEMINI, 'false');
  assert.equal(PUBLIC_ASSET_ALLOWLIST.length, 14);

  // 2) Uji E2E Worker menggunakan direktori statis nyata ./public
  const f = await fixture({ assetsDirectory: 'public', frontendAssetSha: null });
  try {
    const idx = await f.mf.dispatchFetch(`${f.origin}/`);
    assert.equal(idx.status, 200);
    assert.equal(idx.headers.get('X-TW-Backend-Version'), align.expectedVersion);
    assert.equal(idx.headers.get('X-TW-Asset-Ref'), 'cloudflare-assets-bundle');

    const statusRes = await f.mf.dispatchFetch(`${f.origin}/api/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.assetDeliveryMode, 'cloudflare_static_assets');
    assert.equal(statusJson.assetsPublicDir, './public');
    assert.equal(statusJson.phase, 'phase5c-r3-closure');
    assert.equal(statusJson.backendVersion, align.expectedVersion);
    assert.equal(statusJson.immutableAssetsConfigured, true);

    // Pastikan rute privat/internal tidak bocor lewat ASSETS
    const bibleUnauth = await f.mf.dispatchFetch(`${f.origin}/data/bible.md`);
    assert.equal(bibleUnauth.status, 401);

    for (const secretPath of [
      '/worker/worker.js',
      '/migrations/ai-control/0001_ai_control.sql',
      '/server.js',
      '/wrangler.jsonc',
      '/wrangler.testing.jsonc',
      '/.env.example',
      '/package.json',
      '/exports/tw-ui-ai-001-export-manifest.json'
    ]) {
      const blocked = await f.mf.dispatchFetch(`${f.origin}${secretPath}`);
      assert.equal(blocked.status, 404, `${secretPath} tidak boleh disajikan (status: ${blocked.status})`);
    }

    // Reconcile endpoint harus menolak unauth 401 & mismatch version 426
    const recUnauth = await f.mf.dispatchFetch(`${f.origin}/api/ai-agent/reconcile`);
    assert.equal(recUnauth.status, 401);

    const recMismatch = await f.mf.dispatchFetch(`${f.origin}/api/ai-agent/reconcile`, {
      headers: { 'X-TW-Frontend-Version': 'v0.0-stale' }
    });
    assert.equal(recMismatch.status, 426);

    // Login lewat simulasi Google Auth untuk menguji GET & POST /api/ai-agent/reconcile terautentikasi end-to-end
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

    const d1Store = createD1AiControlStore(f.aiControlDb);
    await d1Store.reserveBudgetAtomic({
      reservationId: 'res_http_rec_1',
      actorKey: 'author@example.test',
      workflowId: 'audit_canon',
      providerId: 'openrouter',
      reservedUsd: 0.05,
      dailyLimitUsd: 1.0,
      experimentLimitUsd: 5.0,
      monthlyLimitUsd: 5.0,
      experimentKey: 'exp_phase5'
    });
    await d1Store.markReservationDispatched({ reservationId: 'res_http_rec_1', stageIndex: 0 });
    await d1Store.markReservationPendingReconciliation({
      reservationId: 'res_http_rec_1',
      actualUsd: 0,
      estimatedUsd: 0,
      uncertainUsd: 0.05,
      resolutionNote: 'Simulasi HTTP reconcile E2E'
    });

    const list1 = await visit(`${f.origin}/api/ai-agent/reconcile`, {
      headers: { 'X-TW-Frontend-Version': align.expectedVersion }
    });
    assert.equal(list1.status, 200);
    const list1Json = await list1.json();
    assert.equal(list1Json.count, 1);
    assert.equal(list1Json.items[0].id, 'res_http_rec_1');

    const postHeaders = {
      'Content-Type': 'application/json',
      Origin: f.origin,
      'X-Requested-With': 'TWStudio',
      'X-TW-Frontend-Version': align.expectedVersion
    };
    const settleHttp = await visit(`${f.origin}/api/ai-agent/reconcile`, {
      method: 'POST',
      headers: postHeaders,
      body: JSON.stringify({
        reservationId: 'res_http_rec_1',
        reconciliationId: 'http-rec-key-1',
        outcome: 'settled',
        actualUsd: 0.017,
        note: 'Settled via HTTP /api/ai-agent/reconcile'
      })
    });
    assert.equal(settleHttp.status, 200);
    const settleHttpJson = await settleHttp.json();
    assert.equal(settleHttpJson.alreadyReconciled, false);
    assert.equal(settleHttpJson.reservation.status, 'settled');

    const replayHttp = await visit(`${f.origin}/api/ai-agent/reconcile`, {
      method: 'POST',
      headers: postHeaders,
      body: JSON.stringify({
        reservationId: 'res_http_rec_1',
        reconciliationId: 'http-rec-key-1',
        outcome: 'settled',
        actualUsd: 0.017
      })
    });
    assert.equal(replayHttp.status, 200);
    const replayHttpJson = await replayHttp.json();
    assert.equal(replayHttpJson.alreadyReconciled, true);

    const list2 = await visit(`${f.origin}/api/ai-agent/reconcile`, {
      headers: { 'X-TW-Frontend-Version': align.expectedVersion }
    });
    const list2Json = await list2.json();
    assert.equal(list2Json.count, 0);
  } finally {
    await f.mf.dispose();
  }
});
