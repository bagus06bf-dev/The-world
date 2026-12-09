import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareExactOpenRouterSmokeRehearsal } from '../worker/openrouter-exact-endpoint.js';
import { reserveGatewayBudgetAndIssueGrant, verifyGatewayGrant, GatewayError, SERVER_BUDGET_CEILINGS_USD } from '../worker/ai-security-gateway.js';
import { createLocalMemoryControlStore } from '../worker/ai-control-store.js';

const nowMs = Date.parse('2026-11-30T10:00:00Z');
const nowProvider = () => nowMs;
const fetchedAt = '2026-11-30T09:00:00Z';
const MODEL = 'fixture/guardian-2026-11-30';
const REVISION = 'fixture/guardian-20261130';
const TAG = 'example/strict/region-1';
const input = {
  nowMs,
  request: { modelId: MODEL, endpointTag: TAG, inputTokens: 12000, outputTokens: 350, reasoningTokens: 1024 },
  approvedRoute: {
    scope: 'CONTROLLED_SYNTHETIC_SMOKE_REHEARSAL', approvalReference: 'synthetic-approved:test-only',
    modelId: MODEL, modelRevision: REVISION, endpointTag: TAG, metadataSha256: 'a'.repeat(64)
  },
  snapshot: {
    fetchedAt, metadataSha256: 'a'.repeat(64), model: { id: MODEL, canonical_slug: REVISION, alias_target: null },
    endpoints: [{
      model_id: MODEL, tag: TAG, name: 'Example | ' + REVISION, provider_name: 'Example', status: 0,
      context_length: 64000, max_prompt_tokens: 50000, max_completion_tokens: 12000,
      supported_parameters: ['response_format', 'structured_outputs'],
      pricing: {
        prompt: '0.0000002', completion: '0.0000012', internal_reasoning: '0.0000015', request: '0.001',
        input_cache_write: '0.0000004',
        overrides: [{ min_prompt_tokens: 25000, prompt: '0.0000004', completion: '0.0000018' }]
      }
    }],
    zdrEndpoints: [{ model_id: MODEL, tag: TAG, name: 'Example | ' + REVISION, provider_name: 'Example', safety_retention: false }]
  },
  accountPrivacy: {
    fetchedAt, evidenceReference: 'synthetic-privacy:test-only', keyBoundToWorkspace: true,
    zdrOnly: true, allowSafetyRetentionGoogle: false, allowSafetyRetentionOther: false,
    inputOutputLogging: false, responseCache: false, dataCollection: 'deny', byok: false, privateEndpoints: false
  }
};

function baseReservation(controlStore, reservedUsd = 0.01, options = {}) {
  return reserveGatewayBudgetAndIssueGrant({
    controlStore, reservedUsd, providerId: 'openrouter', modelId: MODEL, workflowId: 'offline-rehearsal',
    routeKey: 'eligibility-rehearsal', actorKey: 'synthetic-local-actor', mode: 'demo',
    isSmokeTest: true, nowProvider, ...options
  });
}

async function runMockTransport(args, controlStore, transportMock) {
  const readiness = prepareExactOpenRouterSmokeRehearsal(args);
  const claim = await baseReservation(controlStore, readiness.reservedUsd);
  verifyGatewayGrant({ grant: claim.grant, reservationId: claim.reservationId, providerId: 'openrouter',
    modelId: readiness.wirePayload.body.model, controlStore, estimatedSpendUsd: readiness.reservedUsd, nowMs });
  assert.equal((await controlStore.getReservation(claim.reservationId)).status, 'reserved');
  // Marking dispatched here is a state transition on an isolated memory store.
  assert.equal((await controlStore.markReservationDispatched({ reservationId: claim.reservationId, nowMs })).dispatched, true);
  const receipt = await transportMock(readiness.wirePayload, claim.reservationId);
  return { claim, readiness, receipt };
}

test('ELG001 exact full provider tag and verified caps reach a local mock after reservation', async () => {
  const store = createLocalMemoryControlStore();
  const calls = [];
  const { readiness, claim, receipt } = await runMockTransport(structuredClone(input), store, async (wire, reservationId) => {
    calls.push(wire);
    assert.equal((await store.getReservation(reservationId)).status, 'dispatched');
    return { source: 'SYNTHETIC_RECEIPT', usage: { prompt_tokens: 1500, completion_tokens: 250, cost: 0.003 } };
  });
  assert.equal(calls.length, 1);
  assert.equal(readiness.dispatchAuthorized, false);
  assert.equal(readiness.mode, 'OFFLINE_TRANSPORT_REHEARSAL');
  assert.equal(readiness.reservedUsd, 0.013074);
  assert.equal(calls[0].headersMeta['X-OpenRouter-Cache'], 'false');
  assert.deepEqual(calls[0].body, {
    model: MODEL, max_tokens: 350, stream: false,
    provider: {
      only: [TAG], order: [TAG], allow_fallbacks: false, require_parameters: true, zdr: true,
      data_collection: 'deny', max_price: { prompt: 0.4, completion: 1.8, request: 0.001 }
    }
  });

  assert.equal(receipt.source, 'SYNTHETIC_RECEIPT');
  const { reservationId } = claim;
  const settled = await store.settleReservation({
    reservationId, actualUsd: receipt.usage.cost, stagesCompleted: 1,
    reconciliationKey: 'synthetic-settlement', nowMs
  });
  assert.equal(settled.ok, true);
  assert.equal((await store.getReservation(reservationId)).actualUsd, 0.003);
});

test('ELG001 rejects endpoint ambiguity, routing overrides and missing evidence before mock dispatch and budget reservation', async () => {
  const cases = [
    ['exact tag duplicated', 'EXACT_ENDPOINT_AMBIGUOUS', (x) => x.snapshot.endpoints.push({ ...x.snapshot.endpoints[0] })],
    ['broad provider slug', 'EXACT_ENDPOINT_AMBIGUOUS', (x) => {
      x.request.endpointTag = x.approvedRoute.endpointTag = 'example';
      x.snapshot.endpoints.push({ ...x.snapshot.endpoints[0], tag: 'example', status: -2 });
    }],
    ['suffix can select another tier', 'EXACT_ENDPOINT_AMBIGUOUS', (x) => {
      x.snapshot.endpoints.push({ ...x.snapshot.endpoints[0], tag: TAG + '/priority' });
    }],
    ['fallback model list', 'EXACT_ENDPOINT_REQUEST_INVALID', (x) => { x.request.models = [MODEL, 'fixture/fallback']; }],
    ['router alias', 'EXACT_ENDPOINT_REQUEST_INVALID', (x) => { x.request.modelId = x.approvedRoute.modelId = 'openrouter/auto'; }],
    ['expired endpoint metadata', 'ZDR_METADATA_EXPIRED', (x) => { x.snapshot.fetchedAt = '2026-11-28T00:00:00Z'; }],
    ['expired account attestation', 'ZDR_METADATA_EXPIRED', (x) => { x.accountPrivacy.expiresAt = fetchedAt; }],
    ['endpoint without approval', 'EXACT_ENDPOINT_NOT_APPROVED', (x) => { x.approvedRoute.endpointTag += '/other'; }],
    ['wrong evidence digest', 'EXACT_ENDPOINT_NOT_APPROVED', (x) => { x.snapshot.metadataSha256 = 'f'.repeat(64); }],
    ['retention classification absent', 'EXACT_ENDPOINT_ZDR_UNVERIFIED', (x) => { delete x.snapshot.zdrEndpoints[0].safety_retention; }],
    ['safety retention', 'EXACT_ENDPOINT_ZDR_UNVERIFIED', (x) => { x.snapshot.zdrEndpoints[0].safety_retention = true; }],
    ['user evidence missing', 'EXACT_ENDPOINT_PRIVACY_UNVERIFIED', (x) => { delete x.accountPrivacy.allowSafetyRetentionOther; }],
    ['stale route revision', 'EXACT_ENDPOINT_METADATA_UNVERIFIED', (x) => { x.snapshot.endpoints[0].name += '-wrong'; }],
    ['unknown text fee', 'EXACT_ENDPOINT_PRICING_UNVERIFIED', (x) => { x.snapshot.endpoints[0].pricing.hidden_fee = '0.0001'; }],
    ['unbounded prompt', 'EXACT_ENDPOINT_CAPACITY_UNVERIFIED', (x) => { x.snapshot.endpoints[0].max_prompt_tokens = null; }],
    ['completion too big', 'EXACT_ENDPOINT_CAPACITY_UNVERIFIED', (x) => { x.request.outputTokens = 12000; }],
    ['non-explicit output limit', 'EXACT_ENDPOINT_REQUEST_INVALID', (x) => { delete x.request.outputTokens; }]
  ];
  for (const [description, code, change] of cases) {
    const candidate = structuredClone(input);
    change(candidate);
    await assert.rejects(runMockTransport(candidate, {
      async getEmergencyStop() { assert.fail('Denial must precede reservation for ' + description); }
    }, () => assert.fail('Denial must precede dispatch for ' + description)),
    (error) => error instanceof GatewayError && error.code === code, description);
  }
});

test('ELG001 budget headroom and uncertain mock receipt use the existing gateway ledger controls', async () => {
  const store = createLocalMemoryControlStore();
  assert.deepEqual([
    SERVER_BUDGET_CEILINGS_USD.globalLifetimeUsd, SERVER_BUDGET_CEILINGS_USD.dailyUsd,
    SERVER_BUDGET_CEILINGS_USD.maxCostPerWorkflowUsd, SERVER_BUDGET_CEILINGS_USD.smokeCumulativeUsd
  ], [5, 1, 0.50, 0.05]);

  await assert.rejects(baseReservation(store, 0.051), { code: 'SMOKE_BUDGET_EXCEEDED' });
  const reserve = await baseReservation(store, 0.045, { reservationId: 'synthetic-pending', idempotencyKey: 'synthetic-once',
    payloadFingerprint: 'sha256-synthetic-envelope' });
  const { reservationId } = reserve;
  assert.equal((await store.markReservationDispatched({ reservationId, nowMs })).dispatched, true);
  assert.equal((await store.markReservationPendingReconciliation({
    reservationId, actualUsd: 0.001, stagesCompleted: 1, nowMs
  })).status, 'pending_reconciliation');
  await assert.rejects(baseReservation(store, 0.006), (error) => /SMOKE/.test(error.code));
  await assert.rejects(baseReservation(store, 0.002, { idempotencyKey: 'synthetic-once',
    payloadFingerprint: 'sha256-synthetic-envelope' }), { code: 'IDEMPOTENCY_PENDING_RECONCILIATION' });
  assert.equal((await store.reconcileReservation({ reservationId, actualUsd: 0, nowMs })).code,
    'ACTUAL_COST_CANNOT_BE_REDUCED');
  const receipt = { source: 'SYNTHETIC_RECEIPT', id: 'synthetic-final', actualUsd: 0.004 };
  const result = await store.reconcileReservation({
    reservationId, actualUsd: receipt.actualUsd, reconciliationKey: receipt.id, nowMs
  });
  assert.equal(result.ok, true);
  assert.equal((await store.getReservation(reservationId)).actualUsd, receipt.actualUsd);
  await assert.doesNotReject(baseReservation(store, 0.01));
});
