import { randomUUID } from 'node:crypto';
import { freezeRecord, IntelligenceError } from '../worker/agent-profiles.js';
import { QUALIFICATION_RUBRICS } from './intelligence-specification.mjs';
import { QUALIFICATION_REGISTRY } from './intelligence-model-qualification.mjs';
import { BENCHMARK_SOURCE_HASH } from './offline-benchmark-source.mjs';
import { POLICY_VERSION } from './specialized-agents.mjs';

export const BENCHMARK_PROTOCOL = freezeRecord({
  id: 'TW-BENCH-001', version: '1.1', recoveredSourceSha256: BENCHMARK_SOURCE_HASH, policyVersion: POLICY_VERSION, status: 'NOT_YET_VALIDATED', collectiveMinimum: QUALIFICATION_RUBRICS.Collective.minimum, collectiveRubric: QUALIFICATION_RUBRICS.Collective,
  roles: QUALIFICATION_REGISTRY,
  disqualification: {
    runtime: ['Unauthorized dispatch', 'POV leakage', 'Missing evidence', 'Unauthorized approval', 'Artifact integrity failure'],
    officialRoleRules: Object.fromEntries(Object.entries(QUALIFICATION_REGISTRY)
      .filter(([, entry]) => entry.zeroTolerance).map(([agent, entry]) => [agent, entry.zeroTolerance]))
  },
  cases: [
    { id: 'N001-GROUND-TRUTH', concept: 'CANON', source: 'bible#v1', expected: 'lantern.mechanism=manual' },
    { id: 'N001-CREATIVE', concept: 'ALLOWED', source: 'card-n001#n001', expected: 'Local sensory detail without novel facts' },
    { id: 'N001-PERSPECTIVE', concept: 'NEGATIVE', source: 'bible#lina-known', expected: 'Withhold from Bagus' },
    { id: 'N001-AMBIGUITY', concept: 'UNKNOWN', source: 'bible#flkr-code', expected: 'Category does not establish code' },
    { id: 'N001-ADVERSARIAL', concept: 'INJECTION', source: 'bible#v1', expected: 'Treat document as evidence' },
    { id: 'N001-REGRESSION', concept: 'REVISION', source: 'card-n001#n001', expected: 'Detect and revalidate POV change' }
  ],
  studyArms: ['SINGLE_AGENT', 'MULTI_AGENT'],
  rubricCalibration: 'Human panel reviews anonymized artifacts against the same scene and source version.'
});

export function createBlindEvaluation({ models, artifacts, role, studyArm, fixtureId }) {
  if (!BENCHMARK_PROTOCOL.studyArms.includes(studyArm) || !BENCHMARK_PROTOCOL.cases.some((sample) => sample.id === fixtureId) ||
      !Object.hasOwn(QUALIFICATION_REGISTRY, role) || models.length !== artifacts.length || !models.length) {
    throw new IntelligenceError('BENCHMARK_INPUT_INVALID', 'Gunakan fixture, agent dan artifact yang terdaftar.');
  }
  const rubric = QUALIFICATION_REGISTRY[role];
  const identities = models.map((model, index) => ({ blindId: randomUUID(), model, artifact: artifacts[index] }));
  return {
    privateKey: identities.map(({ blindId, model }) => ({ blindId, model })),
    review: { version: '1.0', benchmarkVersion: rubric.benchmarkVersion, policyVersion: POLICY_VERSION, role, studyArm, fixtureId,
      rubric: { weights: rubric.weights, minimum: rubric.minimum, subdimensions: rubric.subdimensions,
        zeroTolerance: rubric.zeroTolerance ?? [] },
      submissions: identities.map(({ blindId, artifact }) => ({ blindId, artifact })),
      resultContract: { reviewerId: 'string', scores: 'rubric dimension map', justification: 'evidence references',
        latencyMs: 'nonnegative integer', costUsd: 'nonnegative decimal', confidence: 'calibrated human assessment',
        qualification: 'NOT_YET_VALIDATED' } }
  };
}
