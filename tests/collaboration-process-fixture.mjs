import { writeFileSync } from 'node:fs';
import { openIntelligenceStore } from '../local/intelligence-store.mjs';
import { createCollaborationRuntime } from '../local/collaboration-runtime.mjs';
import { createSyntheticKnowledgeStore } from '../worker/intelligence-fixtures.js';
import { createAiAgentService } from '../worker/ai-orchestrator.js';
const [path, action, id, expected] = process.argv.slice(2);
let wrote = false;
const db = openIntelligenceStore(path, { fault(point) {
  if (point === 'AFTER_ARTIFACT_WRITE') wrote = true;
  if (action === 'interrupt-artifact' && point === 'AFTER_ARTIFACT_WRITE' ||
      action === 'interrupt-commit' && wrote && point === 'BEFORE_WORKFLOW_COMMIT' ||
      action === 'interrupt-after' && point === 'AFTER_COMMIT') process.exit(81);
} });
try {
  const knowledge = await createSyntheticKnowledgeStore();
  const service = createAiAgentService();
  const runtime = createCollaborationRuntime({ db, knowledge,
    service: action === 'uncertain' ? { ...service, async runIntelligenceSimulationStage(options) {
      await service.runIntelligenceSimulationStage(options);
      process.exit(82);
    } } : service });
  const actorKey = action === 'formal-benchmark-resume' ? expected : 'test-owner';
  if (action === 'advance') await runtime.advance(id, { actorKey, limit: 2 });
  else if (action === 'revise') runtime.control(id, actorKey, 'REVISE', Number(expected));
  else if (action === 'recover') {
    const row = runtime.view(id, actorKey);
    runtime.control(id, actorKey, 'RESUME', row.version);
    await runtime.advance(id, { actorKey });
  } else await runtime.advance(id, { actorKey });
  writeFileSync(1, JSON.stringify(runtime.view(id, actorKey)) + '\n');
} catch (error) {
  writeFileSync(1, JSON.stringify({ code: error.code ?? 'UNKNOWN', message: error.message }) + '\n');
  process.exitCode = 2;
} finally {
  db.close();
}
