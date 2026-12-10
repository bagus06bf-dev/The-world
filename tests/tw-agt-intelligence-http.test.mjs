import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLocalStudio } from './intelligence-server-fixture.mjs';
import { fixture } from './fixture.mjs';

const endpoint = '/api/ai-agent/intelligence';
const baselineChecksum = '54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092';
const mutate = (origin, route, body, headers = {}) => fetch(origin + endpoint + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TWStudio', ...headers },
  body: JSON.stringify(body)
});

test('local backend returns retrieved synthetic context and a blocked actual readiness report', async (t) => {
  const origin = await startLocalStudio(t);
  const actual = await fetch(origin + endpoint + '?sourceMode=ACTUAL');
  assert.equal(actual.status, 200);
  const { readiness, contextPackage, validationStatus } = await actual.json();
  assert.equal(readiness.requiredCanonVersion, 'v1.19');
  assert.equal(readiness.detectedCanonVersion, 'v1.18');
  assert.equal(readiness.integrity.sha256, baselineChecksum);
  assert.equal(readiness.detectedVolumes.length, 10);
  assert.deepEqual(readiness.importedVolumes, []);
  assert.equal(readiness.flkrCoverage.approvedCategories, 0);
  assert.equal(validationStatus, 'BLOCKED');
  assert.equal(contextPackage, null);
  const synthetic = await (await fetch(origin + endpoint + '?agentId=AGT-02&targetChapter=N001')).json();
  assert.equal(synthetic.contextPackage.validationStatus, 'PASS');
  assert.equal(synthetic.contextPackage.sourceSnapshot.kind, 'SYNTHETIC');
  assert.ok(synthetic.contextPackage.retrievedSources.some((row) => row.anchor === 'v1' && row.mandatory));
  assert.equal(synthetic.semanticRetrieval, 'DEFERRED');
});

test('local HTTP simulation refuses caller policy, cross-site requests and unauthenticated approval', async (t) => {
  const origin = await startLocalStudio(t);
  const forged = await mutate(origin, '/run', { targetChapter: 'N001', provider: 'openai', validationStatus: 'PASS' });
  assert.equal(forged.status, 400);
  assert.equal((await forged.json()).code, 'INTELLIGENCE_CLIENT_OVERRIDE_FORBIDDEN');
  const crossSite = await mutate(origin, '/run', { targetChapter: 'N001' }, { Origin: 'https://example.test' });
  assert.equal(crossSite.status, 403);
  const response = await mutate(origin, '/run', { targetChapter: 'N001' });
  assert.equal(response.status, 200);
  const run = await response.json();
  assert.equal(run.status, 'AWAITING_HUMAN_APPROVAL');
  assert.equal(run.actualPaidUsd, 0);
  assert.equal(run.stages.length, 5);
  const quick = await mutate(origin, '/run', { targetChapter: 'N001', contextMode: 'QUICK_ASSIST', quickAgent: 'AGT-04' });
  assert.equal(quick.status, 200);
  assert.deepEqual((await quick.json()).stages.map((stage) => stage.agentId), ['AGT-04']);
  assert.ok(run.findings.some((finding) => finding.evidence.length > 0));
  const review = await mutate(origin, '/review', { runId: run.id, decision: 'ACCEPT_SIMULATION_REVIEW',
    artifactVersion: run.approval.artifactVersion, artifactHash: run.approval.artifactHash });
  assert.equal(review.status, 403);
  assert.equal((await review.json()).code, 'OWNER_APPROVAL_REQUIRED');
  const invalid = await fetch(origin + endpoint + '?targetChapter=N099');
  assert.equal((await invalid.json()).contextPackage.validationStatus, 'BLOCKED');
});

test('protected staging retains Cloudflare Access and excludes the local foundation', async (t) => {
  const f = await fixture({ seedBible: false, extraBindings: {
    ENVIRONMENT: 'staging', SYNTHETIC_ONLY: 'true', CF_ACCESS_ENABLED: 'true', PIN_AUTH_DISABLED: 'true'
  } });
  t.after(() => f.mf.dispose());
  const protectedRoute = await f.mf.dispatchFetch(f.origin + '/api/ai-agent/config');
  assert.equal(protectedRoute.status, 403);
  assert.equal((await protectedRoute.json()).code, 'CF_ACCESS_REQUIRED');
  const noLocalSimulation = await f.mf.dispatchFetch(f.origin + endpoint + '/run', { method: 'POST' });
  assert.equal(noLocalSimulation.status, 404);
  const nodeStaging = await startLocalStudio(t, { ENVIRONMENT: 'staging' });
  const denied = await fetch(nodeStaging + endpoint);
  assert.equal(denied.status, 503);
  assert.equal((await denied.json()).code, 'STAGING_WORKER_REQUIRED');
});
