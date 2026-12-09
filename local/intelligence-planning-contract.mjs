import { freezeRecord, IntelligenceError } from '../worker/agent-profiles.js';

export const INTENT_RULES = freezeRecord(Object.fromEntries([
  ['DISCUSS', 'A0', 'R0'], ['PLAN', 'A0', 'R1'], ['WRITE', 'A1', 'R2'], ['REVISE', 'A1', 'R2'],
  ['EDIT', 'A1', 'R2'], ['AUDIT', 'A1', 'R2'], ['VERIFY_CANON', 'A1', 'R2'],
  ['DEVELOP_CANON', 'A2', 'R3'], ['COMPARE', 'A0', 'R1'], ['RESEARCH', 'A2', 'R3'],
  ['APPROVE', 'A3', 'R4'], ['REJECT', 'A3', 'R4'], ['CONTINUE', 'A1', 'R2'],
  ['INSPECT', 'A0', 'R0'], ['CONTROL', 'A3', 'R3']
].map(([intent, autonomy, risk], index) => [intent, { code: 'INT-' + String(index + 1).padStart(2, '0'), autonomy, risk }])));

const intentsByAgent = { 'AGT-01': 'PLAN', 'AGT-02': 'WRITE', 'AGT-03': 'VERIFY_CANON', 'AGT-04': 'EDIT', 'AGT-05': 'AUDIT' };
const fail = (code, reason) => { throw new IntelligenceError(code, reason, 422); };

export function validateIntentGraph(nodes) {
  if (!Array.isArray(nodes) || !nodes.length || nodes.length > 15 || nodes.some((node) => !node || typeof node !== 'object')) fail('INTENT_GRAPH_INVALID', 'Inventaris intent tidak valid.');
  const kinds = new Set(nodes.map(({ intent }) => intent));
  if (kinds.size !== nodes.length) fail('INTENT_GRAPH_INVALID', 'Intent duplikat.');
  const visited = new Set();
  for (const { intent, dependencies } of nodes) {
    if (!Object.hasOwn(INTENT_RULES, intent) || !Array.isArray(dependencies) || new Set(dependencies).size !== dependencies.length ||
        !dependencies.every((kind) => visited.has(kind))) {
      fail('INTENT_GRAPH_INVALID', 'Intent tidak dikenal, berulang, atau dependency belum direncanakan.');
    }
    visited.add(intent);
  }
  return nodes.map(({ intent, dependencies }) => {
    const rule = INTENT_RULES[intent];
    return {
      intent, dependencies: [...dependencies], ...rule,
      authority: rule.autonomy === 'A3' ? 'OWNER_ONLY' : rule.autonomy === 'A2' ? 'PROPOSAL_ONLY' : 'SCOPED',
      canDispatch: rule.autonomy === 'A1'
    };
  });
}

export function stageIntent(agent, operation) {
  if (agent !== 'AGT-02') return intentsByAgent[agent];
  if (operation === 'CONTINUATION') return 'CONTINUE';
  return operation === 'TARGETED_REVISION' ? 'REVISE' : 'WRITE';
}

export function assertIntentDispatch(agent, operation) {
  const intent = stageIntent(agent, operation);
  const rule = INTENT_RULES[intent];
  if (!rule || rule.autonomy !== 'A1' || rule.risk !== 'R2') {
    fail('DIRECTOR_INTENT_DISPATCH_DENIED', 'Intent di luar scope stage yang dapat dikirim.');
  }
}

export function directorIntentPlan(task, stages) {
  const intents = stages.map((agent) => stageIntent(agent, task.generationMode));
  if (!intents.includes('PLAN')) intents.unshift('PLAN');
  intents.push('APPROVE');
  if (task.requestedIntents !== undefined) {
    const graph = validateIntentGraph(task.requestedIntents);
    const planned = graph.filter(({ intent }) => !['DISCUSS', 'INSPECT'].includes(intent));
    if (planned.map(({ intent }) => intent).join(':') !== intents.join(':')) {
      fail('INTENT_GRAPH_SCOPE', 'Intent pemohon harus terikat pada urutan workflow yang dapat dieksekusi.');
    }
    const ancestors = new Map();
    for (const node of graph) {
      ancestors.set(node.intent, new Set(node.dependencies.flatMap((id) => [id, ...ancestors.get(id)])));
    }
    if (planned.some((node, index) => index > 0 && !ancestors.get(node.intent).has(intents[index - 1]))) {
      fail('INTENT_GRAPH_SCOPE', 'Keputusan atau stage material kehilangan dependency wajib.');
    }
    return graph;
  }
  return validateIntentGraph(intents.map((intent, index) => ({ intent, dependencies: index ? [intents[index - 1]] : [] })));
}

export const DIRECTOR_RESOURCE_WEIGHTS = freezeRecord({ director: 10, author: 35, guardian: 15, editor: 15, auditor: 10, revisionReserve: 15 });
export function directorResourcePlan() {
  return { allocationPercent: DIRECTOR_RESOURCE_WEIGHTS, maximumUsd: 0, estimatedUsd: 0,
    providerDispatch: 'SIMULATION_GATEWAY_ONLY', externalInferenceAuthorized: false };
}

export function validateChapterBlueprint(data, pkg) {
  const sourceIds = new Set(pkg.retrievedSources.map(({ knowledgeId }) => knowledgeId));
  const validRefs = (list) => Array.isArray(list) && list.every((reference) => sourceIds.has(reference));
  const expectedTimeline = JSON.stringify(pkg.clocks);
  if (data.schemaVersion !== '1.0' || data.chapter !== pkg.targetChapter || typeof data.objective !== 'string' ||
      !Array.isArray(data.entryState) || data.exitState !== 'PROPOSE_VERIFIED_DELTA' ||
      !Array.isArray(data.mandatoryEvents) || !data.mandatoryEvents.length ||
      data.mandatoryEvents.some(({ eventId, requirement, sourceRef }) => typeof eventId !== 'string' || typeof requirement !== 'string' ||
        !pkg.retrievedSources.some(({ knowledgeId, anchor, hash }) => knowledgeId === sourceRef?.knowledgeId && anchor === sourceRef.anchor && hash === sourceRef.hash)) ||
      !Array.isArray(data.prohibitedEvents) || !data.prohibitedEvents.length ||
      !Array.isArray(data.scenes) || data.scenes.length !== 1 || data.scenes.some(({ anchor, pov, timeline, objectives }) =>
        anchor !== pkg.sceneAnchor || pov !== pkg.scenePOV || JSON.stringify(timeline) !== expectedTimeline || !Array.isArray(objectives)) ||
      !Array.isArray(data.characterObjectives) || !data.emotionalTrajectory || !validRefs(data.canonConstraints) ||
      !validRefs(data.relevantFlkr) || !validRefs(data.continuity) || !validRefs(data.foreshadowing) ||
      !Array.isArray(data.worldReactionRequirements) || !Array.isArray(data.acceptanceCriteria) || !data.acceptanceCriteria.length ||
      !Array.isArray(data.boundaries) || !data.constraints || !Array.isArray(data.constraints.hard) ||
      !Array.isArray(data.constraints.soft) || !Array.isArray(data.constraints.creative) || !validRefs(data.contextRefs) ||
      !Array.isArray(data.wordRange) || data.wordRange.join(':') !== '3000:5000' ||
      !Array.isArray(data.wordAllocation?.[pkg.sceneAnchor]) || data.wordAllocation[pkg.sceneAnchor].join(':') !== '3000:5000') {
    fail('CHAPTER_BLUEPRINT_INVALID', 'Blueprint tidak cocok dengan schema atau snapshot konteks yang disahkan.');
  }
  return data;
}

export function directorEscalation({ code, reason, problem, evidence, impact, alternatives }) {
  return { code, reason, problem, evidence, impact, alternatives, risk: 'R4',
    recommendation: 'Project Owner memeriksa temuan dan bukti.', decisionRequired: 'OWNER_REVIEW' };
}
