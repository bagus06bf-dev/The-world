import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startLocalStudio } from './intelligence-server-fixture.mjs';

const endpoint = '/api/ai-agent/intelligence';
async function post(origin, route, body, headers = {}) {
  const response = await fetch(origin + endpoint + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TWStudio', ...headers },
    body: JSON.stringify(body)
  });
  return { status: response.status, data: await response.json() };
}

test('Node HTTP server restart restores tasks, ordered checkpoint history, and scoped artifacts', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tw-http-restart-'));
  const env = { TW_INTELLIGENCE_DB: join(dir, 'workflow.sqlite') };
  const first = await startLocalStudio(t, env, { withHandle: true });
  const started = await post(first.origin, '/run', { targetChapter: 'N001', defer: true }, { 'Idempotency-Key': 'http-restart-proof' });
  assert.equal(started.status, 200);
  assert.equal(started.data.status, 'RECEIVED');
  const duplicate = await post(first.origin, '/run', { targetChapter: 'N001', defer: true }, { 'Idempotency-Key': 'http-restart-proof' });
  assert.equal(duplicate.data.id, started.data.id);
  const runId = started.data.id;
  const step = (origin, old, action) => post(origin, '/control', { runId, expectedVersion: old.version, action });
  const before = (await step(first.origin, started.data, 'STEP')).data;
  assert.equal(before.tasks.filter(({ state }) => state === 'DONE').length, 1);
  await first.stop(); // This terminates the Node server process, not just a runtime object.
  const second = await startLocalStudio(t, env, { withHandle: true });
  t.after(async () => { await second.stop(); await rm(dir, { recursive: true, force: true }); });
  const restored = await (await fetch(second.origin + endpoint + '/detail?' + new URLSearchParams({ runId }))).json();
  assert.deepEqual(restored.checkpoints, before.checkpoints);
  assert.equal(restored.tasks[0].id, before.tasks[0].id);
  const history = await (await fetch(second.origin + endpoint + '/history')).json();
  assert.equal(history.workflows[0].id, runId);
  const blueprint = restored.registry.find((item) => item.kind === 'CHAPTER_BLUEPRINT');
  const detail = await (await fetch(second.origin + endpoint + '/artifact?' + new URLSearchParams({ runId, ref: blueprint.id }))).json();
  assert.equal(detail.hash, blueprint.hash);
  const run = await step(second.origin, restored, 'RESUME');
  assert.equal(run.data.status, 'AWAITING_HUMAN_APPROVAL');
  assert.equal(run.data.tasks[0].contract.attemptNumber, 1);
  assert.equal((await step(second.origin, restored, 'PAUSE')).data.code, 'WORKFLOW_VERSION_CONFLICT');
  const approval = await post(second.origin, '/review', { ...run.data.approval, runId, expectedVersion: run.data.version,
    decision: 'ACCEPT_SIMULATION_REVIEW', user: { type: 'AUTHENTICATED_OWNER' } });
  assert.equal(approval.status, 403);
});
