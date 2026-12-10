/*
 * THE WORLD STUDIO — Phase 5A: Live AI Provider Readiness Verification Suite (TW-UI-AI-001)
 * Seluruh pengujian HTTP provider menggunakan mock fetchImpl / simulasi respons resmi
 * (ZERO real network calls, ZERO biaya, ZERO naskah asli dikirim ke API eksternal).
 *
 * Menguji seluruh 12 skenario wajib Bagian H + Integrasi Miniflare Worker:
 *  1. Missing API key (NOT_CONFIGURED) & feature flag default OFF (LIVE_FEATURE_FLAG_DISABLED) pada 4 provider
 *  2. Provider auth rejection (401/403 -> PROVIDER_AUTH_FAILED, tanpa retry berulang)
 *  3. Model not found (404 -> MODEL_NOT_FOUND), invalid model slug (400), & context window exceeded (422)
 *  4. Provider rate limit (429 dengan retry terbatas -> PROVIDER_RATE_LIMITED) + retry sukses pada transient 503
 *  5. Timeout (504 REQUEST_TIMEOUT) & cancellation (499 REQUEST_CANCELLED)
 *  6. Streaming SSE berhasil untuk 4 provider (OpenRouter, OpenAI, Anthropic, Gemini) + actual token separation
 *  7. Streaming failure (502 STREAM_FAILED pada SSE rusak / event error)
 *  8. Privacy policy violation (422 PRIVACY_POLICY_VIOLATION: zdr:false, data_collection:allow, model non-ZDR, fail-closed)
 *  9. Budget caps backend: maxCallsPerWorkflow (422), maxCostPerRequestUsd (402), daily/monthly cap (402) + aktual vs estimasi
 * 10. Parallel concurrent requests (Promise.all): reservasi atomik mencegah 5 request serentak melewati dailyUsd!
 * 11. Revision conflict (409), CANON_BLOCKED, & Canon Readiness Gate (tolak FLKR v1.19-Mock pada cloud_kv)
 * 12. Emergency Stop (503 EMERGENCY_STOP_ACTIVE), Test Connection consent gate (read-only, nol naskah asli),
 *     Model Discovery, Model Benchmark 12 kriteria sintetis, & Miniflare Worker E2E endpoints
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  DEMO_MOCK_FLKR_V1H_TEXT,
  computeDraftRevisionId
} from '../worker/canon-knowledge-engine.js';
import {
  DEFAULT_LIVE_FEATURE_FLAGS,
  createDefaultAiConfig,
  createProviderAdapter,
  discoverProviderModels,
  inspectServerSecrets,
  resolveProviderFeatureFlags,
  testProviderConnection,
  validateContextWindowFit,
  validateModelId,
  validatePrivacyPolicy
} from '../worker/ai-providers.js';
import { issueServerReservationGrant } from '../worker/ai-security-gateway.js';
import {
  BENCHMARK_CRITERIA,
  SYNTHETIC_BENCHMARK_FIXTURES,
  runSyntheticBenchmarkSuite
} from '../worker/ai-benchmark.js';
import { createAiAgentService } from '../worker/ai-orchestrator.js';
import { createLocalMemoryControlStore } from '../worker/ai-control-store.js';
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

function makeSseResponse(chunks, status = 200) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const ch of chunks) {
        controller.enqueue(encoder.encode(ch));
      }
      controller.close();
    }
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' }
  });
}

function makeJsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

test('P5A-1. Seluruh live feature flag default OFF, missing API key -> NOT_CONFIGURED, secret tanpa flag -> LIVE_FEATURE_FLAG_DISABLED', async () => {
  assert.deepEqual(DEFAULT_LIVE_FEATURE_FLAGS, {
    openrouter: false,
    openai: false,
    anthropic: false,
    gemini: false
  });

  const cfg = createDefaultAiConfig();
  const flags = resolveProviderFeatureFlags({}, cfg);
  for (const pid of ['openrouter', 'openai', 'anthropic', 'gemini']) {
    assert.equal(flags[pid].effectiveEnabled, false, `Feature flag ${pid} wajib default OFF`);
  }

  // inspectServerSecrets TIDAK pernah membocorkan nilai kunci
  const fakeEnv = {
    OPENROUTER_API_KEY: 'sk-or-secret-value-never-expose',
    OPENAI_API_KEY: 'sk-openai-secret-never-expose'
  };
  const secrets = inspectServerSecrets(fakeEnv, cfg);
  const serialized = JSON.stringify(secrets);
  assert.ok(!serialized.includes('sk-or-secret'), 'Nilai OPENROUTER_API_KEY tidak boleh muncul di status');
  assert.ok(!serialized.includes('sk-openai-secret'), 'Nilai OPENAI_API_KEY tidak boleh muncul di status');
  assert.equal(secrets.openrouter.configured, true);
  assert.equal(secrets.openrouter.status, 'SECRET_PRESENT_FLAG_OFF');
  assert.equal(secrets.anthropic.configured, false);
  assert.equal(secrets.anthropic.status, 'NOT_CONFIGURED');

  // Panggilan ke 4 provider tanpa secret -> 503 NOT_CONFIGURED
  const svc = createAiAgentService({ controlStore: createLocalMemoryControlStore() });
  for (const pid of ['openrouter', 'openai', 'anthropic', 'gemini']) {
    const r = await svc.handleAgentRequest({
      body: { chapterId: 'N001', workflow: 'audit_canon', providerId: pid, bypassDedup: true },
      actorKey: 'p5a-nosecret-' + pid,
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env: {}
    });
    assert.equal(r.status, 503);
    assert.equal(r.payload.code, 'NOT_CONFIGURED');
  }

  // Panggilan dengan secret tapi feature flag OFF -> 503 LIVE_FEATURE_FLAG_DISABLED
  const rFlagOff = await svc.handleAgentRequest({
    body: { chapterId: 'N001', workflow: 'audit_canon', providerId: 'openrouter', bypassDedup: true },
    actorKey: 'p5a-flagoff',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: { OPENROUTER_API_KEY: 'sk-or-mock-only' }
  });
  assert.equal(rFlagOff.status, 503);
  assert.equal(rFlagOff.payload.code, 'LIVE_FEATURE_FLAG_DISABLED');
});

function adapterFixtureEnv(env, provider, model) {
  return {
    ...env,
    AI_VERIFIED_PRICING_JSON: JSON.stringify({
      [`${provider}:${model}`]: {
        fetchedAt: new Date().toISOString(), input: 1, output: 5,
        zdrSupported: true, strictZdrSupported: true, zdrCatalogVerified: true, strictZdrProviders: ['amazon-bedrock']
      }
    })
  };
}

test('P5A-2. Auth rejection (401/403) menghasilkan PROVIDER_AUTH_FAILED tanpa retry berulang & redaksi secret', async () => {
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    return makeJsonResponse({ error: { message: 'Invalid API key sk-or-leaked12345' } }, 401);
  };
  const cfg = createDefaultAiConfig();
  cfg.liveFeatureFlags.openrouter = true;
  cfg.modelsByAgent.guardian = 'anthropic/claude-sonnet-4';

  const adapter = createProviderAdapter('openrouter', {
    env: adapterFixtureEnv({ OPENROUTER_API_KEY: 'sk-or-invalid', AI_LIVE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' }, 'openrouter', 'anthropic/claude-sonnet-4'),
    fetchImpl: mockFetch,
    maxRetries: 2,
    retryBaseDelayMs: 5
  });

  const grantP5a2 = issueServerReservationGrant({
    reservationId: 'res_p5a_2',
    requestKey: 'p5a2',
    providerId: 'openrouter',
    allowedModels: ['anthropic/claude-sonnet-4'],
    maxBudgetUsd: 0.5
  });

  await assert.rejects(
    () => adapter.invoke({
      model: 'anthropic/claude-sonnet-4',
      messages: [{ role: 'user', content: 'uji sintetis' }],
      maxOutputTokens: 256,
      inputTokensEstimate: 100,
      config: cfg,
      reservationId: 'res_p5a_2',
      reservationGrant: grantP5a2,
      modelMetadata: { id: 'anthropic/claude-sonnet-4', zdrSupported: true, strictZdrSupported: true, zdrCatalogVerified: true, strictZdrProviders: ['amazon-bedrock'] }
    }),
    (err) => {
      assert.equal(err.code, 'PROVIDER_AUTH_FAILED');
      assert.ok(!err.message.includes('sk-or-leaked12345'), 'Secret harus diredaksi dari pesan error');
      return true;
    }
  );
  assert.equal(calls, 1, 'HTTP 401 tidak boleh di-retry');
});

test('P5A-3. Model not found (404), invalid model ID (400), & context window validation (422)', async () => {
  assert.equal(validateModelId('openrouter', '').code, 'INVALID_MODEL_ID');
  assert.equal(validateModelId('openrouter', 'tanpa-namespace').code, 'INVALID_MODEL_ID');
  assert.equal(validateModelId('openrouter', 'anthropic/claude-sonnet-4').ok, true);
  assert.equal(validateModelId('gemini', 'gemini-2.5-flash').ok, true);

  const ctxTooBig = validateContextWindowFit({
    inputTokens: 120000,
    maxOutputTokens: 16000,
    configContextWindow: 64000,
    modelContextLength: 128000
  });
  assert.equal(ctxTooBig.ok, false);
  assert.equal(ctxTooBig.code, 'CONTEXT_WINDOW_EXCEEDED');

  let calls = 0;
  const mockFetch404 = async () => {
    calls++;
    return makeJsonResponse({ error: { message: 'Model not found' } }, 404);
  };
  const cfg = createDefaultAiConfig();
  cfg.liveFeatureFlags.openai = true;
  const openaiEnv = adapterFixtureEnv({ OPENAI_API_KEY: 'sk-test-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENAI: 'true', AI_DIRECT_ZDR_ATTESTED_OPENAI: 'true' }, 'openai', 'gpt-nonexistent-99');
  const adapter = createProviderAdapter('openai', {
    env: openaiEnv,
    fetchImpl: mockFetch404,
    maxRetries: 2,
    retryBaseDelayMs: 5
  });
  const grantP5a3 = issueServerReservationGrant({
    reservationId: 'res_p5a_3',
    requestKey: 'p5a3',
    providerId: 'openai',
    allowedModels: ['gpt-nonexistent-99'],
    maxBudgetUsd: 0.5
  });

  await assert.rejects(
    () => adapter.invoke({
      model: 'gpt-nonexistent-99',
      messages: [{ role: 'user', content: 'uji sintetis' }],
      maxOutputTokens: 256,
      inputTokensEstimate: 50,
      config: cfg,
      env: openaiEnv,
      reservationId: 'res_p5a_3',
      reservationGrant: grantP5a3
    }),
    (err) => err.code === 'MODEL_NOT_FOUND'
  );
  assert.equal(calls, 1, 'HTTP 404 tidak boleh di-retry');
});

test('P5A-4. Provider rate limit (429) melakukan retry terbatas lalu PROVIDER_RATE_LIMITED; transient 503 pulih saat retry', async () => {
  const cfg = createDefaultAiConfig();
  cfg.liveFeatureFlags.anthropic = true;
  const antEnv = adapterFixtureEnv({ ANTHROPIC_API_KEY: 'sk-ant-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_ANTHROPIC: 'true', AI_DIRECT_ZDR_ATTESTED_ANTHROPIC: 'true' }, 'anthropic', 'claude-sonnet-4-20250514');

  // 429 terus menerus -> persis 1 + maxRetries(2) = 3 kali lalu lempar PROVIDER_RATE_LIMITED
  let attempts429 = 0;
  const adapter429 = createProviderAdapter('anthropic', {
    env: antEnv,
    fetchImpl: async () => {
      attempts429++;
      return makeJsonResponse({ error: { message: 'Rate limited' } }, 429);
    },
    maxRetries: 2,
    retryBaseDelayMs: 5
  });
  const grant429 = issueServerReservationGrant({
    reservationId: 'res_p5a_4a',
    requestKey: 'p5a4a',
    providerId: 'anthropic',
    allowedModels: ['claude-sonnet-4-20250514'],
    maxBudgetUsd: 0.5
  });
  await assert.rejects(
    () => adapter429.invoke({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'uji sintetis' }],
      maxOutputTokens: 256,
      inputTokensEstimate: 50,
      config: cfg,
      env: antEnv,
      reservationId: 'res_p5a_4a',
      reservationGrant: grant429
    }),
    (err) => err.code === 'PROVIDER_RATE_LIMITED'
  );
  assert.equal(attempts429, 3);

  // 503 sekali lalu 200 OK -> pulih di percobaan ke-2
  let attempts503 = 0;
  const adapterRecover = createProviderAdapter('anthropic', {
    env: antEnv,
    fetchImpl: async () => {
      attempts503++;
      if (attempts503 === 1) return makeJsonResponse({ error: { message: 'Overloaded' } }, 503);
      return makeJsonResponse({
        model: 'claude-sonnet-4-20250514',
        content: [{ type: 'text', text: 'Hasil pulih setelah retry.' }],
        usage: { input_tokens: 120, output_tokens: 30 }
      }, 200);
    },
    maxRetries: 2,
    retryBaseDelayMs: 5
  });
  const grant503 = issueServerReservationGrant({
    reservationId: 'res_p5a_4b',
    requestKey: 'p5a4b',
    providerId: 'anthropic',
    allowedModels: ['claude-sonnet-4-20250514'],
    maxBudgetUsd: 0.5
  });
  const ok = await adapterRecover.invoke({
    model: 'claude-sonnet-4-20250514',
    messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'uji sintetis' }],
    maxOutputTokens: 256,
    inputTokensEstimate: 50,
    config: cfg,
    env: antEnv,
    reservationId: 'res_p5a_4b',
    reservationGrant: grant503
  });
  assert.equal(attempts503, 2);
  assert.equal(ok.outputText, 'Hasil pulih setelah retry.');
  assert.equal(ok.actualInputTokens, 120);
  assert.equal(ok.actualOutputTokens, 30);
  assert.equal(ok.usageSource, 'provider_actual');
});

test('P5A-5. Timeout (504 REQUEST_TIMEOUT) & Cancellation (499 REQUEST_CANCELLED) pada panggilan live mock', async () => {
  const svc = createAiAgentService({ defaultTimeoutMs: 250, controlStore: createLocalMemoryControlStore() });
  const slowFetch = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      const e = new Error('Aborted');
      e.name = 'AbortError';
      reject(e);
    }, { once: true });
  });

  const verifiedPricingJson = JSON.stringify({
    'openrouter:anthropic/claude-sonnet-4': { fetchedAt: new Date().toISOString(),
      inputPerMillion: 3,
      outputPerMillion: 15,
      zdrSupported: true,
      strictZdrSupported: true,
      zdrCatalogVerified: true,
      upstreamProviders: ['amazon-bedrock'],
      strictZdrProviders: ['amazon-bedrock']
    }
  });
  const serverCfg = {
    liveFeatureFlags: { openrouter: true },
    modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
    maxRetries: 0
  };

  // Timeout 200ms
  const timedOut = await svc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'audit_canon',
      providerId: 'openrouter',
      timeoutMs: 200,
      idempotencyKey: 'p5a-timeout-1'
    },
    workspace: { aiConfig: serverCfg },
    actorKey: 'p5a-timeout',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true', AI_VERIFIED_PRICING_JSON: verifiedPricingJson },
    fetchImpl: slowFetch
  });
  assert.equal(timedOut.status, 504);
  assert.equal(timedOut.payload.code, 'REQUEST_TIMEOUT');

  // Cancellation eksternal
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 30);
  const cancelled = await svc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'audit_canon',
      providerId: 'openrouter',
      timeoutMs: 5000,
      idempotencyKey: 'p5a-cancel-1'
    },
    workspace: { aiConfig: serverCfg },
    actorKey: 'p5a-cancel',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true', AI_VERIFIED_PRICING_JSON: verifiedPricingJson },
    fetchImpl: slowFetch,
    signal: ac.signal
  });
  assert.equal(cancelled.status, 499);
  assert.equal(cancelled.payload.code, 'REQUEST_CANCELLED');
});

test('P5A-6 & 7. Streaming SSE untuk OpenRouter, OpenAI, Anthropic, Gemini + penanganan STREAM_FAILED (502)', async () => {
  const cases = [
    {
      providerId: 'openrouter',
      env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
      model: 'anthropic/claude-sonnet-4',
      modelMetadata: { id: 'anthropic/claude-sonnet-4', zdrSupported: true, strictZdrSupported: true, zdrCatalogVerified: true, strictZdrProviders: ['amazon-bedrock'] },
      chunks: [
        'data: {"choices":[{"delta":{"content":"Halo "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"dunia"}}],"usage":{"prompt_tokens":80,"completion_tokens":12,"cost":0.0008}}\n\n',
        'data: [DONE]\n\n'
      ],
      expectText: 'Halo dunia',
      expectIn: 80,
      expectOut: 12
    },
    {
      providerId: 'openai',
      env: { OPENAI_API_KEY: 'sk-oa-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENAI: 'true', AI_DIRECT_ZDR_ATTESTED_OPENAI: 'true' },
      model: 'gpt-4.1',
      chunks: [
        'data: {"type":"response.output_text.delta","delta":"Prosa "}\n\n',
        'data: {"type":"response.output_text.delta","delta":"OpenAI"}\n\n',
        'data: {"type":"response.completed","response":{"usage":{"input_tokens":60,"output_tokens":15}}}\n\n'
      ],
      expectText: 'Prosa OpenAI',
      expectIn: 60,
      expectOut: 15
    },
    {
      providerId: 'anthropic',
      env: { ANTHROPIC_API_KEY: 'sk-ant-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_ANTHROPIC: 'true', AI_DIRECT_ZDR_ATTESTED_ANTHROPIC: 'true' },
      model: 'claude-sonnet-4-20250514',
      chunks: [
        'data: {"type":"message_start","message":{"usage":{"input_tokens":95}}}\n\n',
        'data: {"type":"content_block_delta","delta":{"text":"Prosa Anthropic"}}\n\n',
        'data: {"type":"message_delta","usage":{"output_tokens":20}}\n\n'
      ],
      expectText: 'Prosa Anthropic',
      expectIn: 95,
      expectOut: 20
    },
    {
      providerId: 'gemini',
      env: { GEMINI_API_KEY: 'AIzaMockKeyOnly', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_GEMINI: 'true', AI_DIRECT_ZDR_ATTESTED_GEMINI: 'true' },
      model: 'gemini-2.5-flash',
      chunks: [
        'data: {"candidates":[{"content":{"parts":[{"text":"Prosa "}]}}]}\n\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"Gemini"}]}}],"usageMetadata":{"promptTokenCount":70,"candidatesTokenCount":18}}\n\n'
      ],
      expectText: 'Prosa Gemini',
      expectIn: 70,
      expectOut: 18
    }
  ];

  for (const tc of cases) {
    const cfg = createDefaultAiConfig();
    cfg.liveFeatureFlags[tc.providerId] = true;
    const seen = [];
    const adapter = createProviderAdapter(tc.providerId, {
      env: adapterFixtureEnv(tc.env, tc.providerId, tc.model),
      fetchImpl: async (url, init) => {
        if (tc.providerId === 'openrouter') {
          const parsedBody = JSON.parse(init.body);
          assert.equal(parsedBody.provider.zdr, true);
          assert.equal(parsedBody.provider.data_collection, 'deny');
          assert.equal(parsedBody.stream, true);
        }
        if (tc.providerId === 'gemini') {
          assert.ok(url.includes(':streamGenerateContent?alt=sse'));
          assert.equal(init.headers['User-Agent'], 'aistudio-build');
          assert.equal(init.headers['x-goog-api-key'], 'AIzaMockKeyOnly');
        }
        return makeSseResponse(tc.chunks, 200);
      }
    });
    const grantSse = issueServerReservationGrant({
      reservationId: `res_sse_${tc.providerId}`,
      requestKey: `sse_${tc.providerId}`,
      providerId: tc.providerId,
      allowedModels: [tc.model],
      maxBudgetUsd: 0.5
    });

    const out = await adapter.invoke({
      model: tc.model,
      messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'uji sintetis' }],
      maxOutputTokens: 256,
      inputTokensEstimate: 100,
      config: cfg,
      env: adapterFixtureEnv(tc.env, tc.providerId, tc.model),
      modelMetadata: tc.modelMetadata || null,
      reservationId: `res_sse_${tc.providerId}`,
      reservationGrant: grantSse,
      stream: true,
      onChunk: (c) => seen.push(c.delta)
    });
    assert.equal(out.streamed, true);
    assert.equal(out.outputText, tc.expectText);
    assert.equal(out.actualInputTokens, tc.expectIn);
    assert.equal(out.actualOutputTokens, tc.expectOut);
    assert.equal(out.usageSource, 'provider_actual');
    assert.ok(seen.length >= 1, `onChunk harus dipanggil untuk ${tc.providerId}`);
  }

  // Streaming failure (event error di tengah SSE -> 502 STREAM_FAILED)
  const svc = createAiAgentService({ controlStore: createLocalMemoryControlStore() });
  const verifiedPricingJson = JSON.stringify({
    'openrouter:anthropic/claude-sonnet-4': { fetchedAt: new Date().toISOString(),
      inputPerMillion: 3,
      outputPerMillion: 15,
      zdrSupported: true,
      strictZdrSupported: true,
      zdrCatalogVerified: true,
      upstreamProviders: ['amazon-bedrock'],
      strictZdrProviders: ['amazon-bedrock']
    }
  });
  const brokenStreamRes = await svc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'audit_canon',
      providerId: 'openrouter',
      stream: true,
      idempotencyKey: 'p5a-stream-fail-1'
    },
    workspace: {
      aiConfig: {
        liveFeatureFlags: { openrouter: true },
        modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
        maxRetries: 0
      }
    },
    actorKey: 'p5a-stream-fail',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true', AI_VERIFIED_PRICING_JSON: verifiedPricingJson },
    fetchImpl: async () => makeSseResponse(['data: {"error":{"message":"Upstream stream reset"}}\n\n'], 200)
  });
  assert.equal(brokenStreamRes.status, 502);
  assert.equal(brokenStreamRes.payload.code, 'STREAM_FAILED');
});

test('P5A-8. OpenRouter Privacy Enforcement menolak model non-ZDR & upstream di luar allowlist (fail-closed 422)', async () => {
  const cfg = createDefaultAiConfig();

  // Model metadata menyatakan zdrSupported: false -> fail-closed
  const nonZdrModel = validatePrivacyPolicy({
    providerId: 'openrouter',
    config: cfg,
    modelMetadata: { id: 'vendor/non-zdr-model', zdrSupported: false, zdrCatalogVerified: true }
  });
  assert.equal(nonZdrModel.ok, false);
  assert.ok(nonZdrModel.violations.some((v) => /Zero Data Retention|ZDR/i.test(v)));

  // Model metadata hanya tersedia di upstream yang tidak ada pada allowlist -> fail-closed
  const wrongUpstream = validatePrivacyPolicy({
    providerId: 'openrouter',
    config: cfg,
    modelMetadata: { id: 'vendor/other', zdrSupported: true, strictZdrSupported: true, zdrCatalogVerified: true, upstreamProviders: ['unapproved-host'] }
  });
  assert.equal(wrongUpstream.ok, false);
  assert.ok(wrongUpstream.violations.some((v) => /allowlist/i.test(v)));

  // Client mengirim modelMetadata palsu -> Gateway menolak 403 CLIENT_POLICY_OVERRIDE_FORBIDDEN!
  let fetchCalled = false;
  const svc = createAiAgentService({ controlStore: createLocalMemoryControlStore() });
  const tamperedPriv = await svc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'audit_canon',
      providerId: 'openrouter',
      modelMetadata: { id: 'vendor/non-zdr', zdrSupported: false }
    },
    actorKey: 'p5a-priv-tamper',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
    fetchImpl: async () => { fetchCalled = true; return makeJsonResponse({}); }
  });
  assert.equal(tamperedPriv.status, 403);
  assert.equal(tamperedPriv.payload.code, 'CLIENT_POLICY_OVERRIDE_FORBIDDEN');

  // Via server D1 store non-ZDR -> HTTP 422 PRIVACY_POLICY_VIOLATION, fallbackRefused: true, fetch TIDAK pernah dipanggil
  const memStorePriv = createLocalMemoryControlStore();
  await memStorePriv.upsertVerifiedPricing({
    providerId: 'openrouter',
    modelId: 'vendor/non-zdr',
    inputUsdPerMillion: 0.2,
    outputUsdPerMillion: 0.8,
    zdrSupported: false,
    strictZdrSupported: false,
    zdrCatalogVerified: true,
    upstreamProviders: ['unapproved-host'],
    strictZdrProviders: []
  });
  const privSvc = createAiAgentService({ controlStore: memStorePriv });
  const res = await privSvc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'audit_canon',
      providerId: 'openrouter',
      idempotencyKey: 'p5a-priv-server-1'
    },
    workspace: {
      aiConfig: {
        liveFeatureFlags: { openrouter: true },
        modelsByAgent: { guardian: 'vendor/non-zdr' }
      }
    },
    actorKey: 'p5a-priv',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
    fetchImpl: async () => { fetchCalled = true; return makeJsonResponse({}); }
  });
  assert.equal(res.status, 422);
  assert.equal(res.payload.code, 'PRIVACY_POLICY_VIOLATION');
  assert.equal(res.payload.fallbackRefused, true);
  assert.equal(fetchCalled, false, 'Fetch eksternal tidak boleh dipanggil jika privasi gagal');
});

test('P5A-9 & 10. Budget Caps Backend (maxCallsPerWorkflow, maxCostPerRequestUsd, dailyUsd) & Reservasi Atomik Permintaan Paralel', async () => {
  const svc = createAiAgentService({ rateLimitMaxRequests: 30, controlStore: createLocalMemoryControlStore() });

  // A. maxCallsPerWorkflow: new_chapter butuh 4 agent, cap = 2 -> 422 WORKFLOW_CALL_LIMIT_EXCEEDED
  const wfBlocked = await svc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'new_chapter',
      providerId: 'demo',
      idempotencyKey: 'p5a-wf-cap-1'
    },
    workspace: { aiConfig: { budgetLimits: { maxCallsPerWorkflow: 2 } } },
    actorKey: 'p5a-wf-cap',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader()
  });
  assert.equal(wfBlocked.status, 422);
  assert.equal(wfBlocked.payload.code, 'WORKFLOW_CALL_LIMIT_EXCEEDED');

  // B. maxCostPerRequestUsd: tarif server-terverifikasi sehingga 1 request (~$0.09) > $0.05 (dan < $0.50 workflow cap) -> 402 REQUEST_COST_LIMIT_EXCEEDED
  const expensivePricing = JSON.stringify({
    'openrouter:anthropic/claude-sonnet-4': { fetchedAt: new Date().toISOString(),
      inputPerMillion: 3,
      outputPerMillion: 15,
      zdrSupported: true,
      strictZdrSupported: true,
      zdrCatalogVerified: true,
      upstreamProviders: ['amazon-bedrock'],
      strictZdrProviders: ['amazon-bedrock']
    }
  });
  const reqCostBlocked = await svc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'audit_canon',
      providerId: 'openrouter',
      idempotencyKey: 'p5a-req-cap-1'
    },
    workspace: {
      aiConfig: {
        liveFeatureFlags: { openrouter: true },
        modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
        maxOutputTokens: 1000,
        maxRetries: 0,
        budgetLimits: { maxCostPerRequestUsd: 0.05, maxCostPerWorkflowUsd: 0.50, dailyUsd: 1, experimentTotalUsd: 5, monthlyUsd: 5 }
      }
    },
    actorKey: 'p5a-req-cap',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader(),
    env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true', AI_VERIFIED_PRICING_JSON: expensivePricing }
  });
  assert.equal(reqCostBlocked.status, 402);
  assert.equal(reqCostBlocked.payload.code, 'REQUEST_COST_LIMIT_EXCEEDED');

  // C. PARALLEL CONCURRENT BURST (Promise.all): dailyUsd = $0.10, tiap request estimasi terburuk ~$0.045.
  // Kirim 5 permintaan paralel serentak -> maksimal 2 lolos reservasi atomik, sisanya WAJIB ditolak 402 SPEND_LIMIT_EXCEEDED!
  const parallelSvc = createAiAgentService({ rateLimitMaxRequests: 30, controlStore: createLocalMemoryControlStore() });
  const slowOkFetch = async () => {
    await new Promise((r) => setTimeout(r, 40));
    return makeJsonResponse({
      model: 'anthropic/claude-sonnet-4',
      choices: [{ message: { content: JSON.stringify({ agentId: 'guardian', verdict: 'PASS', summary: 'Audit OK paralel.', findings: [] }) } }],
      usage: { prompt_tokens: 1500, completion_tokens: 200, cost: 0.04 }
    }, 200);
  };

  const parallelPricing = JSON.stringify({
    'openrouter:anthropic/claude-sonnet-4': { fetchedAt: new Date().toISOString(),
      inputPerMillion: 1,
      outputPerMillion: 5,
      zdrSupported: true,
      strictZdrSupported: true,
      zdrCatalogVerified: true,
      upstreamProviders: ['amazon-bedrock'],
      strictZdrProviders: ['amazon-bedrock']
    }
  });
  const parallelCfg = {
    liveFeatureFlags: { openrouter: true },
    modelsByAgent: { guardian: 'anthropic/claude-sonnet-4' },
    maxOutputTokens: 1000,
    maxRetries: 0,
    budgetLimits: { maxCostPerRequestUsd: 0.25, maxCostPerWorkflowUsd: 0.50, dailyUsd: 0.10, experimentTotalUsd: 5, monthlyUsd: 5 }
  };

  const batch = await Promise.all(
    [1, 2, 3, 4, 5].map((idx) => parallelSvc.handleAgentRequest({
      body: {
        chapterId: 'N001',
        workflow: 'audit_canon',
        providerId: 'openrouter',
        prompt: 'Paralel ke-' + idx,
        idempotencyKey: `p5a-parallel-${idx}`
      },
      workspace: { aiConfig: parallelCfg },
      actorKey: 'p5a-parallel',
      doc: V119.doc,
      rawMarkdown: V119.md,
      sourceKind: 'cloud_kv',
      loadChapter: makeMemoryChapterLoader(),
      env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true', AI_VERIFIED_PRICING_JSON: parallelPricing },
      fetchImpl: slowOkFetch
    }))
  );

  const succeeded = batch.filter((r) => r.status === 200);
  const spendBlocked = batch.filter((r) => r.status === 402 && r.payload.code === 'SPEND_LIMIT_EXCEEDED');
  assert.ok(succeeded.length >= 1 && succeeded.length <= 2, `Hanya 1–2 permintaan paralel boleh lolos batas $0.10 (lolos: ${succeeded.length})`);
  assert.ok(spendBlocked.length >= 3, `Minimal 3 dari 5 permintaan paralel harus diblokir 402 SPEND_LIMIT_EXCEEDED (diblokir: ${spendBlocked.length})`);

  // Verifikasi pemisahan tegas aktual vs estimasi pada summary
  const summary = await parallelSvc.getConfigSummary({ aiConfig: parallelCfg }, { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' });
  assert.equal(summary.usage.actualInputTokens, succeeded.length * 1500);
  assert.equal(summary.usage.actualOutputTokens, succeeded.length * 200);
  assert.equal(summary.usage.estimatedInputTokens, 0);
  assert.equal(summary.usage.reservedDailyUsd, 0, 'Seluruh reservasi paralel harus dilepas setelah selesai');
  assert.ok(summary.usage.dailyActualSpendUsd <= 0.10, 'Total pengeluaran aktual tidak boleh melampaui batas harian $0.10');
});

test('P5A-11. Canon Readiness Gate menolak FLKR v1.19-Mock pada production (cloud_kv) & memverifikasi Revision Conflict (409)', async () => {
  const svc = createAiAgentService();
  // Pada cloud_kv dengan bible v1.18 (tanpa V1.H), useDemoV119Fixture: true WAJIB ditolak!
  const prodStubBlocked = await svc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'audit_canon',
      providerId: 'demo',
      useDemoV119Fixture: true,
      bypassDedup: true
    },
    actorKey: 'p5a-canon-gate',
    doc: BIBLE_DOC,
    rawMarkdown: BIBLE_MD,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader()
  });
  assert.equal(prodStubBlocked.status, 422);
  assert.equal(prodStubBlocked.payload.status, 'CANON_BLOCKED');
  assert.equal(prodStubBlocked.payload.demoStubRejectedInProduction, true);

  // Pada local_fixture + demo, useDemoV119Fixture: true diizinkan untuk preview lokal
  const localStubOk = await svc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'audit_canon',
      providerId: 'demo',
      useDemoV119Fixture: true,
      bypassDedup: true
    },
    actorKey: 'p5a-local-ok',
    doc: BIBLE_DOC,
    rawMarkdown: BIBLE_MD,
    sourceKind: 'local_fixture',
    loadChapter: makeMemoryChapterLoader()
  });
  assert.equal(localStubOk.status, 200);

  // Optimistic Concurrency / Revision Conflict (409)
  const ch = { id: 'N001', content: 'Kalimat aktif.', updatedAt: '2026-04-02T00:00:00Z' };
  const currentRev = computeDraftRevisionId(ch);
  const revConflict = await svc.handleAgentRequest({
    body: {
      chapterId: 'N001',
      workflow: 'edit_dialogue',
      expectedRevisionId: 'rev_expired_999',
      bypassDedup: true
    },
    actorKey: 'p5a-rev',
    doc: V119.doc,
    rawMarkdown: V119.md,
    sourceKind: 'cloud_kv',
    loadChapter: makeMemoryChapterLoader({ N001: ch })
  });
  assert.equal(revConflict.status, 409);
  assert.equal(revConflict.payload.code, 'REVISION_CONFLICT');
  assert.equal(revConflict.payload.currentRevisionId, currentRev);
});

test('P5A-12. Emergency Stop, Test Connection (persetujuan eksplisit + nol naskah asli), Model Discovery, Benchmark 12 Kriteria, & Miniflare E2E', async () => {
  const svc = createAiAgentService({ controlStore: createLocalMemoryControlStore() });

  // 1) Emergency Stop memblokir handleAgentRequest & testConnection (HTTP 503)
  await svc.setEmergencyStop(true);
  const blockedByEstop = await svc.handleAgentRequest({
    body: { chapterId: 'N001', workflow: 'audit_canon', useDemoV119Fixture: true },
    actorKey: 'p5a-estop',
    doc: BIBLE_DOC,
    rawMarkdown: BIBLE_MD,
    sourceKind: 'local_fixture',
    loadChapter: makeMemoryChapterLoader()
  });
  assert.equal(blockedByEstop.status, 503);
  assert.equal(blockedByEstop.payload.code, 'EMERGENCY_STOP_ACTIVE');

  const testBlockedByEstop = await svc.testConnection({ providerId: 'demo', explicitConsent: true });
  assert.equal(testBlockedByEstop.status, 503);
  assert.equal(testBlockedByEstop.payload.code, 'EMERGENCY_STOP_ACTIVE');
  await svc.setEmergencyStop(false);

  // 2) Test Connection wajib explicitConsent: true & hanya probe GET /models (nol naskah asli)
  const noConsent = await testProviderConnection({ providerId: 'openrouter', explicitConsent: false, env: { OPENROUTER_API_KEY: 'sk-or-mock' } });
  assert.equal(noConsent.ok, false);
  assert.equal(noConsent.code, 'EXPLICIT_CONSENT_REQUIRED');
  assert.equal(noConsent.realManuscriptSent, false);

  let seenMethod = '';
  let seenBody = null;
  const mockModelsFetch = async (_url, init) => {
    seenMethod = init.method;
    seenBody = init.body || null;
    return makeJsonResponse({
      data: [
        { id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4', context_length: 200000, pricing: { prompt: '0.000003', completion: '0.000015' } }
      ]
    }, 200);
  };
  const flagOffConn = await testProviderConnection({
    providerId: 'openrouter',
    explicitConsent: true,
    env: { OPENROUTER_API_KEY: 'sk-or-mock' },
    fetchImpl: mockModelsFetch
  });
  assert.equal(flagOffConn.ok, false);
  assert.equal(flagOffConn.code, 'LIVE_FEATURE_FLAG_DISABLED');
  assert.equal(seenMethod, '', 'Test Connection tidak boleh memanggil fetch bila feature flag OFF');

  const connOk = await testProviderConnection({
    providerId: 'openrouter',
    explicitConsent: true,
    env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
    config: { liveFeatureFlags: { openrouter: true } },
    fetchImpl: mockModelsFetch
  });
  assert.equal(connOk.ok, true);
  assert.equal(connOk.realManuscriptSent, false);
  assert.equal(seenMethod, 'GET', 'Test Connection hanya boleh memakai GET read-only /models');
  assert.equal(seenBody, null, 'Test Connection tidak boleh mengirim body naskah');

  // 3) Model Discovery mengembalikan katalog dinamis
  const discovered = await discoverProviderModels({
    providerId: 'openrouter',
    env: { OPENROUTER_API_KEY: 'sk-or-mock', AI_LIVE_ENABLED: 'true', AI_LIVE_BENCHMARK_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', AI_LIVE_OPENROUTER: 'true' },
    config: { liveFeatureFlags: { openrouter: true } },
    fetchImpl: mockModelsFetch
  });
  assert.equal(discovered.ok, true);
  assert.equal(discovered.models.length, 1);
  assert.equal(discovered.models[0].id, 'anthropic/claude-sonnet-4');

  // 4) Model Benchmark Framework: 12 kriteria wajib, sintetis only, recommendedModel === null
  assert.equal(BENCHMARK_CRITERIA.length, 12);
  assert.ok(SYNTHETIC_BENCHMARK_FIXTURES.every((fx) => fx.syntheticOnly === true));
  const bench = await runSyntheticBenchmarkSuite();
  assert.equal(bench.ok, true);
  assert.equal(bench.criteriaCount, 12);
  assert.equal(bench.realManuscriptUsed, false);
  assert.equal(bench.recommendedModel, null);
  assert.equal(bench.recommendationStatus, 'BELUM_DITETAPKAN');

  // 5) Miniflare Worker E2E untuk 4 endpoint baru Phase 5A
  const f = await fixture();
  const origin = 'https://studio.example.test';
  try {
    const kv = await f.mf.getKVNamespace('TW_KV');
    await kv.put('bible:main', BIBLE_MD);

    // Unauthenticated -> 401
    const unauthBench = await f.mf.dispatchFetch(`${origin}/api/ai-agent/benchmark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TWStudio', Origin: origin },
      body: JSON.stringify({})
    });
    assert.equal(unauthBench.status, 401);

    // Login Google sungguhan
    const cookies = new Map();
    const visit = async (p, init = {}) => {
      const cookieHeader = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
      const r = await f.mf.dispatchFetch(new URL(p, origin).href, {
        redirect: 'manual',
        ...init,
        headers: { ...(cookieHeader ? { Cookie: cookieHeader } : {}), ...(init.headers || {}) }
      });
      for (const sc of r.headers.getSetCookie()) {
        const [pair] = sc.split(';');
        const idx = pair.indexOf('=');
        if (idx !== -1) {
          const k = pair.slice(0, idx).trim();
          const v = pair.slice(idx + 1).trim();
          if (v) cookies.set(k, v);
          else cookies.delete(k);
        }
      }
      return r;
    };

    const loginRes = await visit('/api/auth/google/login');
    await visit(f.callback(loginRes.headers.get('location')));

    // POST /api/ai-agent/emergency-stop (tanpa CSRF -> 403, dengan CSRF -> 200)
    const estopNoCsrf = await visit('/api/ai-agent/emergency-stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ active: true })
    });
    assert.equal(estopNoCsrf.status, 403);

    const estopOn = await visit('/api/ai-agent/emergency-stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TWStudio', Origin: origin },
      body: JSON.stringify({ active: true })
    });
    assert.equal(estopOn.status, 200);
    const estopOnJson = await estopOn.json();
    assert.equal(estopOnJson.emergencyStop, true);

    // Saat Emergency Stop aktif, POST /api/ai-agent -> 503 EMERGENCY_STOP_ACTIVE
    const blockedAgent = await visit('/api/ai-agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TWStudio', Origin: origin },
      body: JSON.stringify({ chapterId: 'N001', workflow: 'audit_canon' })
    });
    assert.equal(blockedAgent.status, 503);
    const blockedAgentJson = await blockedAgent.json();
    assert.equal(blockedAgentJson.code, 'EMERGENCY_STOP_ACTIVE');

    // Lepas Emergency Stop
    await visit('/api/ai-agent/emergency-stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TWStudio', Origin: origin },
      body: JSON.stringify({ active: false })
    });

    // POST /api/ai-agent/test-connection (demo dengan consent -> 200, realManuscriptSent: false)
    const testConnRes = await visit('/api/ai-agent/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TWStudio', Origin: origin },
      body: JSON.stringify({ providerId: 'demo', explicitConsent: true })
    });
    assert.equal(testConnRes.status, 200);
    const testConnJson = await testConnRes.json();
    assert.equal(testConnJson.ok, true);
    assert.equal(testConnJson.realManuscriptSent, false);

    // POST /api/ai-agent/benchmark -> 200, 12 kriteria, recommendedModel: null
    const benchRes = await visit('/api/ai-agent/benchmark', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TWStudio', Origin: origin },
      body: JSON.stringify({})
    });
    assert.equal(benchRes.status, 200);
    const benchJson = await benchRes.json();
    assert.equal(benchJson.criteriaCount, 12);
    assert.equal(benchJson.recommendedModel, null);
    assert.equal(benchJson.realManuscriptUsed, false);
  } finally {
    await f.mf.dispose();
  }
});
