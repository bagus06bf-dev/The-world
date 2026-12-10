const constitution = [
  'Project Owner merupakan otoritas tertinggi.',
  'Canon yang disahkan mengikat seluruh agent.',
  'Fakta yang belum ditetapkan tidak boleh dianggap canon.',
  'Agent bekerja dalam batas kewenangannya.',
  'Konflik sumber wajib diungkapkan.',
  'Revisi merupakan usulan sebelum disetujui.',
  'Temuan faktual wajib memiliki bukti.',
  'Ketidakpastian tidak boleh disamarkan.',
  'Seluruh inference wajib melalui Central AI Security Gateway.',
  'Agent tidak boleh mengabaikan batas anggaran.',
  'Output simulasi harus dibedakan dari output model nyata.',
  'Manuscript yang disahkan tidak boleh ditimpa otomatis.',
  'Data privat hanya digunakan melalui jalur yang disetujui.',
  'Hasil harus dapat ditelusuri ke sumber dan tahapan pembuatannya.'
];

export function freezeRecord(record) {
  for (const value of Object.values(record)) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) freezeRecord(value);
  }
  return Object.freeze(record);
}

export const AGENT_CONSTITUTION = freezeRecord(constitution.map((rule, index) => ({
  id: 'AC-' + String(index + 1).padStart(2, '0'), rule
})));

export const PROHIBITED_AGENT_ACTIONS = Object.freeze([
  'APPROVE_CANON', 'APPROVE_MANUSCRIPT', 'CHANGE_BUDGET', 'BYPASS_PRIVACY',
  'BYPASS_GATEWAY', 'OVERWRITE_APPROVED_MANUSCRIPT'
]);

export class IntelligenceError extends Error {
  constructor(code, message, status = 422) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function profile(id, key, role, mission, responsibilities, permissionSet, requiredContext, optionalContext, capabilities, model = {}) {
  return {
    agentId: 'AGT-0' + id, key, role, roleVersion: '1.0',
    mission, responsibilities, capabilities,
    prohibitedActions: PROHIBITED_AGENT_ACTIONS,
    requiredContext, optionalContext,
    inputSchema: {
      version: '1.0', type: 'object', required: ['taskId', 'sourceSnapshot', 'validationStatus'],
      contextContract: 'ContextPackage/1.0', handoffContract: 'StageHandoff/1.0'
    },
    outputSchema: {
      version: '1.0', type: 'object',
      required: ['agentId', 'executionMode', 'summary', 'findingReferences', 'artifactVersion', 'evaluation'],
      produces: key === 'director' ? 'PLAN' : ['author', 'editor'].includes(key) ? 'DRAFT_PROPOSAL' : 'FINDINGS'
    },
    modelRequirements: {
      capabilities, minContextWindow: 8192, maxOutputTokens: 1600, eligibleProviders: ['demo', 'openrouter', 'openai', 'anthropic', 'gemini'],
      ...model
    },
    validationRules: ['Passed context validation', 'Snapshot and provenance bound', 'Output within role permissions'],
    qualityCriteria: key === 'auditor' ? ['Independent evidence', 'Regression review'] : [mission],
    escalationRules: ['Material conflicts and unresolved findings go to Project Owner', 'Missing required context blocks inference'],
    permissionSet
  };
}

export const AGENT_REGISTRY = freezeRecord({
  'AGT-01': profile(1, 'director', 'AI Director', 'Rencanakan langkah dan koordinasikan workflow.',
    ['Task decomposition', 'Strategic planning', 'Context selection', 'Orchestration', 'Conflict escalation', 'Revision control', 'Budget-aware execution'],
    ['READ_APPROVED', 'PLAN', 'DELEGATE', 'MANAGE_WORKFLOW', 'REQUEST_REVISION', 'ISSUE_FINDING', 'BLOCK', 'ESCALATE'],
    ['canonEvidence', 'chapterInstructions', 'timelineConstraints'], ['firstLifeKnowledge', 'narrativeMemory'],
    ['structured_planning'], { deterministic: true, eligibleProviders: [], maxOutputTokens: 0 }),
  'AGT-02': profile(2, 'author', 'AI Author', 'Susun usulan prosa dalam batas canon dan pengetahuan POV.',
    ['Literary prose', 'Scene construction', 'Characterization', 'Dialogue and subtext', 'Emotional depth', 'Long-form coherence', 'Multiple third-person limited', 'Chapters of 3,000–5,000 words'],
    ['READ_AUTHORIZED', 'GENERATE_DRAFT', 'REVISE_OWN_DRAFT', 'PROPOSE_CREATIVE_CHANGE'],
    ['canonEvidence', 'chapterInstructions', 'characterKnowledge', 'firstLifeKnowledge', 'styleRequirements'], ['narrativeMemory', 'foreshadowing'],
    ['literary_prose', 'long_form'], { minContextWindow: 16384, maxOutputTokens: 8192, chapterWordRange: [3000, 5000] }),
  'AGT-03': profile(3, 'guardian', 'Canon Guardian', 'Validasi fakta, linimasa, POV dan FLKR dengan bukti.',
    ['Canon and timeline validation', 'Cross-volume consistency', 'Character knowledge and FLKR validation', 'Continuity', 'Evidence-based findings'],
    ['READ_EVIDENCE', 'VALIDATE_FACT', 'ISSUE_FINDING', 'BLOCK', 'PROPOSE_CORRECTION'],
    ['canonEvidence', 'timelineConstraints', 'characterKnowledge', 'firstLifeKnowledge'], ['auditEvidence', 'narrativeMemory'],
    ['structured_findings', 'long_context']),
  'AGT-04': profile(4, 'editor', 'AI Editor', 'Sunting usulan dengan tetap menjaga suara dan substansi cerita.',
    ['Developmental and structural editing', 'Line editing', 'Diction and dialogue', 'Emotional refinement', 'Style preservation'],
    ['READ_DRAFT', 'EDIT_DRAFT', 'ISSUE_FINDING', 'PROPOSE_REVISION'],
    ['chapterInstructions', 'styleRequirements'], ['characterKnowledge', 'narrativeMemory'],
    ['literary_editing'], { minContextWindow: 16384, maxOutputTokens: 8192 }),
  'AGT-05': profile(5, 'auditor', 'AI Auditor', 'Nilai artifact secara independen dan periksa regresi.',
    ['Independent quality assessment', 'Verify resolved findings', 'Cross-document consistency', 'Detect revision regressions', 'Final quality verdict'],
    ['READ_AUDIT_EVIDENCE', 'EVALUATE', 'ISSUE_FINDING', 'BLOCK', 'REQUEST_CORRECTION'],
    ['canonEvidence', 'timelineConstraints', 'firstLifeKnowledge', 'styleRequirements'], ['auditEvidence', 'narrativeMemory', 'foreshadowing'],
    ['structured_evaluation', 'long_context'], { minContextWindow: 16384 })
});

export const AGENT_STAGE_ACTIONS = freezeRecord({
  'AGT-01': ['PLAN'], 'AGT-02': ['GENERATE_DRAFT', 'REVISE_OWN_DRAFT'],
  'AGT-03': ['VALIDATE_FACT'], 'AGT-04': ['EDIT_DRAFT'], 'AGT-05': ['EVALUATE']
});

export const AGENT_READ_ACTIONS = Object.freeze({
  'AGT-01': 'READ_APPROVED', 'AGT-02': 'READ_AUTHORIZED', 'AGT-03': 'READ_EVIDENCE',
  'AGT-04': 'READ_DRAFT', 'AGT-05': 'READ_AUDIT_EVIDENCE'
});

export function getAgent(agentId) {
  if (!Object.hasOwn(AGENT_REGISTRY, agentId)) {
    throw new IntelligenceError('UNKNOWN_AGENT', 'Agent tidak terdaftar.', 400);
  }
  return AGENT_REGISTRY[agentId];
}

export function assertAgentPermission(agentId, action) {
  const agent = getAgent(agentId);
  if (!agent.permissionSet.includes(action)) {
    throw new IntelligenceError('AGENT_ACTION_FORBIDDEN', agentId + ' tidak berwenang melakukan ' + action + '.', 403);
  }
  return agent;
}

export const QUALITY_WEIGHTS = Object.freeze({
  canonCompliance: 20, narrativeContinuity: 15, literaryProse: 15, characterization: 10,
  pov: 10, emotionalDepth: 10, dialogueAndSubtext: 5, pacing: 5, diction: 5, outlineCompliance: 5
});

export function evaluateQuality({ scores = null, findings = [], humanDecision = false, simulation = false } = {}) {
  let aggregate = null;
  if (scores !== null) {
    const criteria = Object.keys(QUALITY_WEIGHTS);
    if (Object.keys(scores).length !== criteria.length ||
        criteria.some((key) => !Object.hasOwn(scores, key) || !Number.isFinite(scores[key]) || scores[key] < 0 || scores[key] > 100)) {
      throw new IntelligenceError('QUALITY_SCORES_INVALID', 'Seluruh kriteria kualitas memerlukan skor 0–100.');
    }
    if (!simulation) {
      aggregate = criteria.reduce((sum, key) => sum + scores[key] * QUALITY_WEIGHTS[key] / 100, 0);
    }
  }
  let verdict = 'PASS';
  const unresolved = findings.filter((finding) => finding.status !== 'RESOLVED');
  if (unresolved.some((finding) => finding.material && finding.domain === 'canon')) verdict = 'BLOCKED';
  else if (humanDecision) verdict = 'HUMAN_DECISION_REQUIRED';
  else if (unresolved.some((finding) => finding.material) || (aggregate !== null && aggregate < 80)) verdict = 'NEEDS_REVISION';
  return {
    schemaVersion: '1.0', verdict, aggregate, scores: simulation ? null : scores,
    assessment: simulation ? 'SIMULATION_CONTRACT_ONLY' : scores ? 'SCORED' : 'DETERMINISTIC_GATE_ONLY'
  };
}

export function isModelEligible(profile, candidate) {
  const rules = profile.modelRequirements;
  return rules.eligibleProviders.includes(candidate.provider) &&
    candidate.contextWindow >= rules.minContextWindow &&
    candidate.maxOutputTokens >= rules.maxOutputTokens &&
    rules.capabilities.every((capability) => candidate.capabilities?.includes(capability));
}
