import { join } from 'node:path';
import { openIntelligenceStore } from '../local/intelligence-store.mjs';
import { createCollaborationRuntime } from '../local/collaboration-runtime.mjs';
import { createAiAgentService } from '../worker/ai-orchestrator.js';
import { createSyntheticKnowledgeStore } from '../worker/intelligence-fixtures.js';

const [command = 'run', argument, value] = process.argv.slice(2);
const actorKey = 'local-simulation-owner';
const token = {};
const db = openIntelligenceStore(process.env.TW_INTELLIGENCE_DB || join('data', 'intelligence', 'demo.sqlite'));
try {
  const knowledge = await createSyntheticKnowledgeStore();
  const runtime = createCollaborationRuntime({ db, knowledge, service: createAiAgentService(), env: process.env,
    authorizeOwner: (candidate) => candidate === token ? { type: 'SIMULATED_OWNER', id: actorKey } : null });
  const task = { taskId: crypto.randomUUID(), projectId: knowledge.projectId, targetChapter: 'N001',
    contextMode: 'FULL_PRODUCTION', operation: 'NEW_CHAPTER' };
  let result;
  if (command === 'start' || command === 'run') {
    const options = { actorKey, variant: argument, limit: command === 'start' ? 1 : 64 };
    result = await runtime.runSimulation(task, options);
  } else if (command === 'resume') {
    const run = runtime.view(argument, actorKey);
    runtime.control(argument, actorKey, 'RESUME', run.version);
    result = await runtime.advance(argument, { actorKey });
  } else if (command === 'inspect') {
    result = runtime.view(argument, actorKey);
  } else if (command === 'approve-simulation') {
    const run = runtime.view(argument, actorKey);
    result = runtime.decide({ ...run.approval, runId: argument, actorKey, authorization: token,
      expectedVersion: run.version, decision: 'ACCEPT_SIMULATION_REVIEW' });
  } else {
    throw new Error('Use run [variant], start [variant], resume <id>, inspect <id>, or approve-simulation <id>');
  }
  console.log(JSON.stringify(value === '--full' ? result : {
    id: result.id, status: result.status, version: result.version, revision: result.revision, executionMode: result.executionMode,
    actualPaidUsd: result.actualPaidUsd, snapshotId: result.snapshotId,
    tasks: result.tasks.map(({ id, code, state, contract }) => ({ id, code, state, attempt: contract.attemptNumber })),
    artifacts: result.registry.map(({ id, kind, hash, version }) => ({ id, kind, version, hash })),
    findings: result.findings.map(({ id, code, status, evidence }) => ({ id, code, status, evidence: evidence.map(({ knowledgeId }) => knowledgeId) })),
    checkpoints: result.checkpoints, quality: result.quality?.verdict, approval: result.approval, block: result.block
  }, null, 2));
} finally {
  db.close();
}
