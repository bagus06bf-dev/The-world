import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Miniflare } from 'miniflare';
import { createD1AiControlStore, createLocalMemoryControlStore } from '../worker/ai-control-store.js';
import { EXACT_OPENROUTER_SMOKE_FIXTURE_ID as fixtureId, EXACT_OPENROUTER_SMOKE_MODEL as modelId, hashIdempotencyPayload,
  DEEPINFRA_EDITOR_SMOKE_MODEL, reserveGatewayBudgetAndIssueGrant, resolveExactSmokeGrantPayload } from '../worker/ai-security-gateway.js';
import { runOpenRouterSmokePlan } from '../worker/ai-smoke.js';

const nowMs = Date.parse('2026-12-01T09:00:00Z');
const revision = modelId + '-20260709';
const endpoint = {
  model_id: modelId, tag: 'azure', name: 'Azure | ' + revision, provider_name: 'Azure',
  status: 0, context_length: 1050000, max_prompt_tokens: 922000, max_completion_tokens: 128000,
  supported_parameters: ['response_format', 'structured_outputs'],
  pricing: {
    prompt: '0.0000002', completion: '0.0000012', input_cache_write: '0.00000025',
    overrides: [{ min_prompt_tokens: 272000, prompt: '0.0000004', completion: '0.0000018', input_cache_write: '0.0000005' }]
  }
};
const catalogModel = { id: modelId, canonical_slug: revision, context_length: endpoint.context_length,
  pricing: { prompt: endpoint.pricing.prompt, completion: endpoint.pricing.completion } };
const fixtureKey = 'local-test-credential';
const fundedQuote = 0.013274;
const editorUsage = { fixtureId, modelId, inputTokens: 400, outputTokens: 210, reasoningTokens: 50, actualUsd: 0.003 };
const approvedRaniRevision = 'Pukul 18.40, Rani tiba di halte. Bus terakhir sudah berangkat pukul 18.35.';

async function fixture(controlStore = createLocalMemoryControlStore(), {
  row = endpoint, model = catalogModel, quote = fundedQuote, costUsd = editorUsage.actualUsd,
  proposedText = approvedRaniRevision
} = {}) {
  const { id: testModel, canonical_slug: testRevision } = model;
  const { tag, provider_name: provider } = row;
  const zdrRow = { ...row, safety_retention: false };
  const snapshot = {
    fetchedAt: '2026-12-01T08:00:00Z', model: { id: testModel, canonical_slug: testRevision },
    endpoints: [structuredClone(row)], zdrEndpoints: [structuredClone(zdrRow)]
  };
  snapshot.metadataSha256 = await hashIdempotencyPayload([snapshot.model, snapshot.endpoints, snapshot.zdrEndpoints]);
  const evidence = {
    qualification: 'Q1', approvedActorKey: 'fixture-owner', liveApprovalReference: 'synthetic:live-decision',
    fixtureId,
    request: { modelId: testModel, endpointTag: tag, inputTokens: 12000, outputTokens: 350, reasoningTokens: 1024 },
    approvedRoute: {
      scope: 'CONTROLLED_SYNTHETIC_SMOKE_REHEARSAL', approvalReference: 'synthetic:one-approved-smoke',
      modelId: testModel, modelRevision: testRevision, endpointTag: tag, metadataSha256: snapshot.metadataSha256
    },
    snapshot,
    accountPrivacy: {
      fetchedAt: snapshot.fetchedAt, evidenceReference: 'synthetic:account', keyBoundToWorkspace: true,
      keySha256: await hashIdempotencyPayload([fixtureKey]), zdrOnly: true, allowSafetyRetentionGoogle: false,
      allowSafetyRetentionOther: false, inputOutputLogging: false, responseCache: false, dataCollection: 'deny',
      byok: false, privateEndpoints: false
    }
  };
  const env = {
    // Inert in-process branch coverage. This fixture always uses the local transport below.
    AI_LIVE_OPENROUTER: 'true', AI_LIVE_ENABLED: 'true', AI_LIVE_SMOKE_ENABLED: 'true', OPENROUTER_API_KEY: fixtureKey
  };
  const get = {
    '/api/v1/models': { data: [structuredClone(model)] },
    '/api/v1/endpoints/zdr': { data: [structuredClone(zdrRow)] },
    ['/api/v1/models/' + testModel + '/endpoints']: { data: { id: testModel, endpoints: [structuredClone(row)] } }
  };
  const marks = [];
  const requests = [];
  const api = {
    evidence, env, get, marks, requests, store: controlStore, nowMs,
    beforeMark: () => {}, mockReply: () => Response.json({
      model: testModel, provider,
      choices: [{ message: { content: JSON.stringify({
        agentId: 'editor', summary: 'Urutan kejadian diperjelas.',
        proposedText
      }) } }],
      usage: {
        prompt_tokens: editorUsage.inputTokens, completion_tokens: editorUsage.outputTokens,
        completion_tokens_details: { reasoning_tokens: editorUsage.reasoningTokens }, cost: costUsd
      }
    })
  };
  const mark = controlStore.markReservationDispatched;
  controlStore.markReservationDispatched = async args => {
    marks.push(await controlStore.getReservation(args.reservationId));
    await api.beforeMark(args);
    return mark(args);
  };
  api.run = async (overrides = {}) => runOpenRouterSmokePlan({
    modelId: testModel, controlStore, explicitOwnerApproval: true, actorKey: 'fixture-owner', idempotencyKey: 'client-key',
    config: { liveFeatureFlags: { openrouter: true } },
    nowProvider: () => api.nowMs,
    env: { ...env, OPENROUTER_EXACT_SMOKE_EVIDENCE: JSON.stringify(evidence) },
    fetchImpl: async (url, options) => {
      assert.equal(new URL(url).origin, 'https://openrouter.ai');
      const path = new URL(url).pathname;
      requests.push({ path, ...options, headers: { ...options.headers, Authorization: undefined } });
      if (options.method === 'GET') {
        assert.ok(Object.hasOwn(get, path), path);
        return Response.json(get[path]);
      }
      assert.equal(path, '/api/v1/chat/completions');
      assert.doesNotThrow(() => new Headers(options.headers));
      const reservation = await controlStore.getReservation(marks[0].id);
      assert.equal(reservation.status, 'dispatched');
      assert.equal(reservation.reservedUsd, quote);
      return api.mockReply();
    },
    ...overrides
  });
  return api;
}

const inferenceRequests = fixture => fixture.requests.filter(request => request.path === '/api/v1/chat/completions');

async function persistentLedger(t) {
  const root = await mkdtemp(join(tmpdir(), 'exact-smoke-ledger-'));
  let runtime;
  t.after(async () => {
    await runtime?.dispose();
    await rm(root, { recursive: true, force: true });
  });
  return async () => {
    await runtime?.dispose();
    runtime = new Miniflare({
      modules: true,
      script: 'export default {}',
      host: '127.0.0.1',
      port: 0,
      cf: false,
      d1Databases: { AI_CONTROL_DB: 'exact-smoke-regression' },
      d1Persist: root,
      outboundService: () => assert.fail('Ledger regression must stay local')
    });
    return runtime.getD1Database('AI_CONTROL_DB');
  };
}

async function applyAiControlMigration(db, file) {
  const sql = await readFile(new URL('../migrations/ai-control/' + file, import.meta.url), 'utf8');
  const statements = sql.replace(/--[^\n]*/g, '').split(';').map(statement => statement.trim()).filter(Boolean);
  await db.batch(statements.map(statement => db.prepare(statement)));
}

async function editorD1(t, route) {
  const reopen = await persistentLedger(t);
  const db = await reopen();
  const migrations = await readdir(new URL('../migrations/ai-control/', import.meta.url));
  for (const file of migrations.filter(file => file.endsWith('.sql')).sort()) {
    await applyAiControlMigration(db, file);
  }
  return { db, reopen, f: await fixture(createD1AiControlStore(db), route) };
}

test('DeepInfra Editor uses the documented shared context, pins Flex and saves the mock receipt in D1', async t => {
  const deepRevision = 'deepseek/deepseek-v4.1-flash-20261017';
  const row = {
    ...endpoint, model_id: DEEPINFRA_EDITOR_SMOKE_MODEL, tag: 'deepinfra/fp8/flex',
    name: 'DeepInfra | ' + deepRevision, provider_name: 'DeepInfra',
    context_length: 1048576, max_prompt_tokens: null, max_completion_tokens: 393216,
    pricing: { prompt: '0.0000000784', completion: '0.0000002352', input_cache_read: '0.000000002352', discount: 0.51 }
  };
  const model = { id: DEEPINFRA_EDITOR_SMOKE_MODEL, canonical_slug: deepRevision, context_length: row.context_length, pricing: row.pricing };
  const { f, reopen } = await editorD1(t, { row, model, quote: 0.00258, costUsd: 0.000129 });
  const config = { liveFeatureFlags: { openrouter: true }, privacy: { providerAllowlist: ['deepinfra'] } };
  const snapshotRow = f.evidence.snapshot.endpoints[0];

  for (const smaller of [{ context_length: 13373 }, { max_prompt_tokens: 11999 }, { max_completion_tokens: 1373 }]) {
    Object.assign(snapshotRow, smaller);
    const { snapshot } = f.evidence;
    snapshot.metadataSha256 = f.evidence.approvedRoute.metadataSha256 =
      await hashIdempotencyPayload([snapshot.model, snapshot.endpoints, snapshot.zdrEndpoints]);
    assert.equal((await f.run()).code, 'EXACT_ENDPOINT_CAPACITY_UNVERIFIED');
    Object.assign(snapshotRow, row);
  }
  assert.equal(inferenceRequests(f).length, 0);

  const { snapshot } = f.evidence;
  snapshot.metadataSha256 = f.evidence.approvedRoute.metadataSha256 =
    await hashIdempotencyPayload([snapshot.model, snapshot.endpoints, snapshot.zdrEndpoints]);
  const result = await f.run({ config });
  assert.equal(result.code, 'SMOKE_PLAN_VERIFIED', JSON.stringify(result));
  assert.equal(result.budgetCapUsd, 0.005);
  assert.equal(result.editorProposal.proposedText, approvedRaniRevision);
  const calls = inferenceRequests(f);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers['X-OpenRouter-Cache'], 'false');
  const sent = JSON.parse(calls[0].body);
  assert.equal(sent.max_tokens, 350);
  assert.equal(sent.stream, false);
  assert.equal(sent.response_format.json_schema.strict, true);
  assert.ok(4096 + new TextEncoder().encode(JSON.stringify({ messages: sent.messages, schema: sent.response_format })).length < 12000);
  assert.deepEqual(sent.provider, {
    only: [row.tag], order: [row.tag], allow_fallbacks: false, require_parameters: true,
    zdr: true, data_collection: 'deny', max_price: { prompt: 0.16, completion: 0.48, request: 0 }
  });
  assert.equal(sent.tools, undefined);
  assert.equal(sent.plugins, undefined);
  const reopened = await reopen();
  const store = createD1AiControlStore(reopened);
  const summary = await store.getUsageSummary({ nowMs });
  assert.deepEqual([summary.actualInputTokens, summary.actualOutputTokens, summary.reasoningTokens, summary.dailyActualSpendUsd],
    [400, 210, 50, 0.000129]);
  const replay = await f.run({ config, controlStore: store, idempotencyKey: 'another-client-key' });
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.editorProposal, undefined);
  assert.equal(inferenceRequests(f).length, 1);
});

test('Editor withholds revisions that add an event, change the first sentence or leave the contradiction', async t => {
  for (const proposedText of [
    approvedRaniRevision + ' Ia berdiri di tempat bus itu tadi berhenti, memandang jalan yang kini lengang.',
    'Rani sampai di halte pukul 18.40. Bus terakhir sudah berangkat pukul 18.35.',
    'Pukul 18.40, Rani tiba di halte. Ia baru saja melihat bus terakhir berangkat pukul 18.35.'
  ]) {
    const { f } = await editorD1(t, { proposedText });
    const result = await f.run();
    assert.equal(result.code, 'SMOKE_STEP_FAILED');
    assert.equal(result.steps.find(step => step.id === '4_structured_json_output').ok, true);
    assert.equal(result.steps.find(step => step.id === '4_editor_minimal_revision').ok, false);
    assert.equal(result.editorProposal, undefined);
    assert.ok(!JSON.stringify(result).includes(proposedText));
    assert.equal((await f.store.getReservation(result.reservationId)).status, 'settled');
    assert.equal((await f.run()).deduplicated, true);
    assert.equal(inferenceRequests(f).length, 1);
  }
});

test('ELG002 D1 retains a one-use approval through restart, reconciliation and cache expiry', async t => {
  const migrationDir = new URL('../migrations/ai-control/', import.meta.url);
  const migrations = (await readdir(migrationDir)).filter(file => file.endsWith('.sql')).sort();
  const approvalMigration = '0005_exact_smoke_approval.sql';
  for (const legacy of [false, true]) {
    await t.test(legacy ? 'ledger upgraded from the previous checkpoint' : 'new durable approval', async t => {
      const reopen = await persistentLedger(t);
      let db = await reopen();
      for (const file of migrations) {
        if (!legacy || file !== approvalMigration) await applyAiControlMigration(db, file);
      }
      let store = createD1AiControlStore(db);
      const f = await fixture();
      const { evidence } = f;
      const idem = 'exact-smoke:' + evidence.liveApprovalReference;
      const cacheKey = await hashIdempotencyPayload(['ai-smoke', evidence.approvedActorKey, idem]);
      const fingerprint = 'fixture-fingerprint';
      const reservationId = 'recovered-reservation';

      if (legacy) {
        await store.claimIdempotencyAtomic({
          cacheKey, actorKey: evidence.approvedActorKey, payloadFingerprint: fingerprint, claimToken: 'fixture-token', nowMs
        });
        assert.equal((await store.reserveBudgetAtomic({
          reservationId, actorKey: evidence.approvedActorKey, providerId: 'openrouter',
          reservedUsd: fundedQuote, isSmokeTest: true, authorizedModels: [modelId], idempotencyCacheKey: cacheKey, nowMs
        })).ok, true);
        await store.attachIdempotencyReservation({ cacheKey, claimToken: 'fixture-token', reservationId, nowMs });
      } else {
        const issued = await reserveGatewayBudgetAndIssueGrant({
          controlStore: store, env: f.env, mode: 'live', isSmokeTest: true, modelId,
          routeKey: 'ai-smoke', actorKey: evidence.approvedActorKey, exactSmokeEvidence: evidence,
          idempotencyKey: idem, payloadFingerprint: fingerprint, reservationId, reservedUsd: fundedQuote,
          nowProvider: () => nowMs
        });
        assert.ok(issued.grant);
      }
      assert.equal((await store.markReservationDispatched({ reservationId, stageIndex: 1, nowMs })).dispatched, true);

      db = await reopen();
      if (legacy) await applyAiControlMigration(db, approvalMigration);
      store = createD1AiControlStore(db);
      const recoveredAt = nowMs + 300_000;
      await store.expireStaleReservations(recoveredAt);
      assert.equal((await store.getReservation(reservationId)).status, 'pending_reconciliation');
      const reconciled = await store.reconcileReservation({
        reservationId, outcome: legacy ? 'settled' : 'released', nowMs: recoveredAt
      });
      assert.equal(reconciled.reconciled, true);

      const evaluatedAt = recoveredAt + 25 * 60 * 60 * 1000;
      assert.equal(await store.getIdempotency(cacheKey, evaluatedAt), null);
      const updatedEvidence = structuredClone(evidence);
      updatedEvidence.snapshot.fetchedAt = new Date(evaluatedAt - 1000).toISOString();
      updatedEvidence.accountPrivacy.fetchedAt = updatedEvidence.snapshot.fetchedAt;
      const reserve = approval => reserveGatewayBudgetAndIssueGrant({
        controlStore: store, env: f.env, mode: 'live', isSmokeTest: true, modelId, routeKey: 'ai-smoke',
        actorKey: approval.approvedActorKey, exactSmokeEvidence: approval, reservedUsd: fundedQuote,
        idempotencyKey: 'exact-smoke:' + approval.liveApprovalReference, payloadFingerprint: fingerprint,
        nowProvider: () => evaluatedAt
      });
      await assert.rejects(reserve(updatedEvidence), { code: 'EXACT_SMOKE_APPROVAL_CONSUMED', status: 409 });
      await assert.rejects(reserve({ ...updatedEvidence, approvedActorKey: 'fixture-owner-rotated' }), {
        code: 'EXACT_SMOKE_APPROVAL_CONSUMED', status: 409
      });
      assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM ai_budget_reservations').first()).count, 1);

      const freshApproval = { ...updatedEvidence, liveApprovalReference: 'synthetic:new-decision' };
      const racing = await Promise.allSettled([
        reserve(freshApproval), reserve({ ...freshApproval, approvedActorKey: 'fixture-owner-rotated' })
      ]);
      assert.equal(racing.filter(result => result.status === 'fulfilled' && result.value.grant).length, 1);
      assert.equal(racing.find(result => result.status === 'rejected')?.reason.code, 'EXACT_SMOKE_APPROVAL_CONSUMED');
      assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM ai_budget_reservations').first()).count, 2);
      assert.equal(f.requests.length, 0);
    });
  }
});

test('Q1 Editor sends the exact Azure envelope to a stub and records usage once after D1 restart', async t => {
  const { f, reopen } = await editorD1(t);
  const result = await f.run();
  assert.equal(result.code, 'SMOKE_PLAN_VERIFIED', JSON.stringify(result));
  const calls = inferenceRequests(f);
  assert.equal(calls.length, 1);
  const request = calls[0];
  const body = JSON.parse(request.body);
  assert.equal(request.redirect, 'error');
  assert.equal(request.headers['X-OpenRouter-Cache'], 'false');
  assert.equal(body.model, modelId);
  assert.equal(body.max_tokens, 350);
  assert.equal(body.stream, false);
  assert.equal(body.response_format.json_schema.strict, true);
  assert.deepEqual(body.response_format.json_schema.schema.properties.agentId.enum, ['editor']);
  assert.deepEqual(body.provider, {
    only: ['azure'], order: ['azure'], allow_fallbacks: false, require_parameters: true,
    zdr: true, data_collection: 'deny', max_price: { prompt: 0.4, completion: 1.8, request: 0 }
  });
  assert.equal(body.models, undefined);
  assert.equal(body.tools, undefined);
  assert.match(body.messages[0].content, /Editor/);
  assert.match(body.messages[1].content, /Fixture Q1-EDITOR-01:[\s\S]*18\.40[\s\S]*18\.35/);
  assert.match(body.messages[1].content, /Bagian yang boleh diubah: "Ia baru saja melihat bus terakhir berangkat pukul 18\.35\."/);
  assert.match(body.messages[1].content, /Salin teks di luar bagian itu persis/);
  assert.equal(f.marks[0].status, 'reserved');
  const store = createD1AiControlStore(await reopen());
  const spend = await store.getReservation(result.reservationId);
  assert.equal(spend.status, 'settled');
  assert.equal(spend.actualUsd, 0.003);
  const usage = { ...editorUsage, reservationId: result.reservationId };
  const retries = await Promise.all([store.settleSmokeUsage(usage), store.settleSmokeUsage(usage)]);
  assert.deepEqual(retries, Array(2).fill({ ok: true, settled: true, idempotent: true }));
  assert.equal((await store.settleSmokeUsage({ ...usage, outputTokens: 211 })).ok, false);
  const entries = (await store.getHistory()).filter(row => row.reservationId === result.reservationId);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].chapterId, fixtureId);
  assert.equal(entries[0].modelId, modelId);
  const summary = await store.getUsageSummary({ nowMs });
  assert.deepEqual(
    [summary.actualInputTokens, summary.actualOutputTokens, summary.reasoningTokens, summary.dailyActualSpendUsd],
    [400, 210, 50, 0.003]
  );
  const replay = await f.run({ controlStore: store, idempotencyKey: 'different-client-key' });
  assert.equal(replay.deduplicated, true);
  assert.equal(inferenceRequests(f).length, 1);
});

test('Q1 Editor retains the reservation if the usage insert fails and can settle the receipt once', async t => {
  const { db, f } = await editorD1(t);
  await db.prepare(
    "CREATE TRIGGER reject_smoke_usage BEFORE INSERT ON ai_ledger_entries WHEN NEW.id LIKE 'smoke_usage:%' BEGIN SELECT RAISE(ABORT, 'fixture ledger failure'); END"
  ).run();
  const result = await f.run();
  assert.equal(result.code, 'AI_CONTROL_STORE_UNAVAILABLE');
  const held = await f.store.getReservation(result.reservationId);
  assert.equal(held.status, 'pending_reconciliation');
  assert.equal(held.reservedUsd, fundedQuote);
  assert.equal((await f.store.getHistory()).length, 0);
  assert.equal((await f.run()).code, 'IDEMPOTENCY_PENDING_RECONCILIATION');
  assert.equal(inferenceRequests(f).length, 1);

  await db.prepare('DROP TRIGGER reject_smoke_usage').run();
  const usage = { ...editorUsage, reservationId: result.reservationId };
  const writes = await Promise.all([f.store.settleSmokeUsage(usage), f.store.settleSmokeUsage(usage)]);
  assert.equal(writes.filter(write => write.settled && !write.idempotent).length, 1);
  assert.equal(writes.filter(write => write.settled && write.idempotent).length, 1);
  assert.equal((await f.store.getHistory()).length, 1);
  assert.equal((await f.store.getReservation(result.reservationId)).status, 'settled');
});

test('ELG002 flags, authenticated approver, Q1, and client boundary fail closed', async () => {
  const f = await fixture();
  const checks = [
    [{ explicitOwnerApproval: false }, 'OWNER_APPROVAL_REQUIRED'],
    [{ env: { ...f.env, AI_LIVE_OPENROUTER: 'false', AI_LIVE_ENABLED: 'false', AI_LIVE_SMOKE_ENABLED: 'false' } }, 'LIVE_FEATURE_FLAG_DISABLED'],
    [{ actorKey: 'other-owner' }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [{ env: f.env }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [{ requestBody: { exact_smoke_evidence: f.evidence } }, 'CLIENT_POLICY_OVERRIDE_FORBIDDEN'],
    [{}, 'AI_CONTROL_STORE_UNAVAILABLE']
  ];
  for (const [args, code] of checks) {
    assert.equal((await f.run(args)).code, code);
  }
  assert.equal(f.requests.length, 0);
  assert.equal(f.marks.length, 0);
});

test('ELG002 gateway rejects wrong key, fallback and price reservation changes before dispatch', async () => {
  const f = await fixture();
  const input = {
    controlStore: f.store, env: f.env, mode: 'live', isSmokeTest: true, actorKey: 'fixture-owner',
    modelId, providerId: 'openrouter', reservedUsd: fundedQuote, exactSmokeEvidence: f.evidence, nowProvider: () => nowMs
  };
  const checks = [
    [{ reservedUsd: 0.001 }, 'EXACT_SMOKE_RESERVATION_MISMATCH'],
    [{ allowedModels: ['openai/fallback'] }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [{ allowedProviders: ['openai'] }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [{ env: { ...f.env, OPENROUTER_API_KEY: 'wrong-fixture-credential' } }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [{ modelId: 'openai/other' }, 'EXACT_SMOKE_APPROVAL_REQUIRED']
  ];
  for (const [overrides, code] of checks) {
    await assert.rejects(reserveGatewayBudgetAndIssueGrant({ ...input, ...overrides }), { code });
  }
  const { grant } = await reserveGatewayBudgetAndIssueGrant(input);
  const bound = { grant, model: modelId, controlStore: f.store, env: f.env, nowMs, promptTokens: 12000, outputTokens: 350 };
  await assert.rejects(resolveExactSmokeGrantPayload({ ...bound, promptTokens: 12001 }), { code: 'EXACT_SMOKE_GRANT_REQUIRED' });
  await assert.rejects(resolveExactSmokeGrantPayload({ ...bound, outputTokens: 351 }), { code: 'EXACT_SMOKE_GRANT_REQUIRED' });
  const competing = await Promise.allSettled([
    resolveExactSmokeGrantPayload({ ...bound, consume: true }),
    resolveExactSmokeGrantPayload({ ...bound, consume: true })
  ]);
  assert.equal(competing.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(competing.find(result => result.status === 'rejected').reason.code, 'EXACT_SMOKE_GRANT_CONSUMED');
  assert.equal(f.requests.length, 0);
  assert.equal(f.marks.length, 0);
});

test('ELG002 endpoint, latest pricing and explicit ZDR drift block before dispatch', async t => {
  const checks = [
    [f => f.get['/api/v1/models/' + modelId + '/endpoints'].data.endpoints.push({ ...endpoint, tag: 'azure/new-tier' }), 'EXACT_ENDPOINT_AMBIGUOUS'],
    [f => { f.get['/api/v1/models/' + modelId + '/endpoints'].data.endpoints[0].provider_name = 'Reassigned provider'; }, 'EXACT_ENDPOINT_METADATA_UNVERIFIED'],
    [f => { f.get['/api/v1/models/' + modelId + '/endpoints'].data.endpoints[0].pricing.prompt = '0.000001'; }, 'EXACT_ENDPOINT_METADATA_UNVERIFIED'],
    [f => { delete f.get['/api/v1/endpoints/zdr'].data[0].safety_retention; }, 'EXACT_ENDPOINT_ZDR_UNVERIFIED'],
    [f => { f.evidence.accountPrivacy.expiresAt = '2026-12-01T08:30:00Z'; }, 'ZDR_METADATA_EXPIRED'],
    [f => { f.evidence.qualification = 'Q0'; }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [f => { f.evidence.liveApprovalReference = f.evidence.approvedRoute.approvalReference; }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [f => { f.evidence.request.endpointTag = 'azure/non-approved'; }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [f => { f.evidence.fixtureId = 'SYN-03'; }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [f => { f.evidence.request.outputTokens = 351; }, 'EXACT_SMOKE_APPROVAL_REQUIRED'],
    [f => { f.evidence.snapshot.model.alias_target = 'openai/auto'; }, 'EXACT_ENDPOINT_METADATA_UNVERIFIED'],
    [f => { f.evidence.snapshot.endpoints[0].pricing.prompt = '0.0000003';
      f.get['/api/v1/models/' + modelId + '/endpoints'].data.endpoints[0].pricing.prompt = '0.0000003';
    }, 'EXACT_ENDPOINT_METADATA_UNVERIFIED']
  ];
  for (const [change, code] of checks) {
    await t.test(code, async subtest => {
      const { f } = await editorD1(subtest);
      change(f);
      assert.equal((await f.run()).code, code);
      assert.equal(inferenceRequests(f).length, 0);
      assert.equal(f.marks.length, 0);
    });
  }
});

test('ELG002 reservation headroom, dispatch confirmation and last-boundary expiry gate the transport', async t => {
  const { f } = await editorD1(t);
  await reserveGatewayBudgetAndIssueGrant({
    controlStore: f.store, isSmokeTest: true, modelId: 'fixture/occupied-headroom', reservedUsd: 0.04,
    nowProvider: () => nowMs
  });
  assert.match((await f.run()).code, /SMOKE/);
  assert.equal(f.marks.length, 0);
  assert.equal(inferenceRequests(f).length, 0);
  const { f: lost } = await editorD1(t);
  lost.beforeMark = () => { throw Object.assign(new Error('fixture ledger unavailable'), { code: 'AI_RESERVATION_LOST' }); };
  assert.equal((await lost.run()).code, 'AI_RESERVATION_LOST');
  assert.equal(inferenceRequests(lost).length, 0);
  const { f: expiry } = await editorD1(t);
  expiry.evidence.accountPrivacy.expiresAt = '2026-12-01T09:00:01Z';
  expiry.beforeMark = () => { expiry.nowMs += 2000; };
  assert.equal((await expiry.run()).code, 'ZDR_METADATA_EXPIRED');
  assert.equal(inferenceRequests(expiry).length, 0);
});

test('ELG002 synthetic mismatched and unknown receipts hold the reservation without redispatch', async t => {
  for (const [reply, code] of [
    [() => Response.json({ model: modelId, provider: 'Different provider', usage: { prompt_tokens: 100, completion_tokens: 100, cost: 0.003 } }),
      'EXACT_SMOKE_RECEIPT_UNVERIFIED'],
    [() => { throw new TypeError('Synthetic transport disconnected'); }, 'PROVIDER_UPSTREAM_UNCERTAIN']
  ]) {
    const { f } = await editorD1(t);
    f.mockReply = reply;
    const result = await f.run();
    assert.equal(result.code, code);
    assert.equal((await f.store.getReservation(result.reservationId)).status, 'pending_reconciliation');
    assert.equal((await f.run()).code, 'IDEMPOTENCY_PENDING_RECONCILIATION');
    assert.equal(inferenceRequests(f).length, 1);
  }
});
