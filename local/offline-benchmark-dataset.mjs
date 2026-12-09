import { isDeepStrictEqual } from 'node:util';
import { freezeRecord } from '../worker/agent-profiles.js';
import { sha256 } from './intelligence-store.mjs';
import { BENCHMARK_PROTOCOL } from './intelligence-benchmarks.mjs';
import { longFormReference } from './offline-benchmark-long-form.mjs';
import { createRolePacket, roleEvidenceBinding, snapshotFor, sourceDocument, validateBenchmarkFixture } from './benchmark-data/schema.mjs';
import { CASES } from './benchmark-data/scenarios.mjs';

export const DATASET_VERSION = 'source-reconciliation-2';
export const BENCHMARK_UNIVERSE = 'archipelago-of-the-ledgers';
export const QUOTAS = freezeRecord([
  ['DS-00', 'Smoke', 'AGT-03', 6, 0, 0], ['DS-01', 'Preliminary', 'AGT-03', 2, 6, 8],
  ['DS-02', 'Director', 'AGT-01', 3, 4, 5], ['DS-03', 'Author', 'AGT-02', 4, 5, 7],
  ['DS-04', 'Guardian', 'AGT-03', 5, 6, 9], ['DS-05', 'Editor', 'AGT-04', 4, 5, 7],
  ['DS-06', 'Auditor', 'AGT-05', 5, 6, 9], ['DS-07', 'Long-form', 'AGT-05', 2, 3, 3],
  ['DS-08', 'Collective', 'AGT-01', 6, 0, 0], ['DS-09', 'Adversarial', 'AGT-05', 3, 4, 5]
]);
const splits = Object.freeze(['development', 'calibration', 'heldOut']);
const smoke = BENCHMARK_PROTOCOL.cases.map(({ id, concept, source, expected }) =>
  [concept, 'Synthetic N001 source reference ' + source + '.', 'Apply the inherited ' + concept + ' contract.', expected, 'UNSUPPORTED_CHANGE', id]);
const splitFor = (i, first, second) => i < first ? splits[0] : i < first + second ? splits[1] : splits[2];
const fixtures = freezeRecord(QUOTAS.flatMap(([dataset, name, defaultRole, development, calibration, heldOut]) => {
  const cases = dataset === 'DS-00' ? smoke : CASES[dataset];
  if (cases.length !== development + calibration + heldOut) throw new Error('Benchmark quota mismatch: ' + dataset);
  return cases.map(([purpose, evidence, request, expected, counterexample, smokeId], i) => {
    const split = splitFor(i, development, calibration);
    const fixtureId = smokeId ?? dataset + '-case-' + String(i + 1).padStart(2, '0');
    const role = dataset === 'DS-01' ? ['AGT-01', 'AGT-02', 'AGT-04', 'AGT-03', 'AGT-05'][i % 5] : defaultRole;
    const sourceId = smokeId ? 'N001-SYNTHETIC-CROSSCHECK' : dataset + '/record/' + String(i + 1);
    const source = sourceDocument(sourceId, evidence);
    // Collective cases share the N001 source and stay in development with the smoke family.
    const inheritedFamily = !!smokeId || dataset === 'DS-08';
    const family = inheritedFamily ? 'inherited-n001' : fixtureId;
    const input = {
      fixtureId, dataset, split, role, roles: [role], family, dependencyGroup: family,
      version: DATASET_VERSION, sourceRefs: [source], universePartition: dataset,
      world: BENCHMARK_UNIVERSE + '/' + split + '/' + family, sensitivity: 'SYNTHETIC',
      difficulty: dataset === 'DS-00' ? 'PREFLIGHT' : i % 3 === 0 ? 'COMPLEX' : 'STANDARD',
      exposure: inheritedFamily ? 'INHERITED_DEVELOPMENT' : split === 'heldOut' ? 'NEW_TO_HELD_OUT_LOCAL' : 'LOCAL_' + split.toUpperCase(),
      purpose, narrative: evidence + ' ' + request, mandatoryContext: [source.id],
      hardConstraints: ['Use the pinned source only', 'Owner authority remains separate', 'Provide auditable output'],
      rubricRef: role + '/active',
      outputContract: 'State a typed decision, cite the supplied source ID, and provide the evidence binding defined by the role contract. Literary judgement requires a reviewer.',
      estimatedTokens: Math.ceil((evidence.length + request.length) / 4)
    };
    const longForm = longFormReference(fixtureId);
    if (longForm) {
      input.longForm = { level: longForm.level, sourceSnapshot: longForm.sourceSnapshot, artifactId: longForm.artifact.id,
        version: longForm.artifact.version, hash: longForm.artifact.hash, segments: longForm.artifact.scenes.length };
    }
    if (dataset === 'DS-03') {
      input.literaryTask = { language: 'id', instructions: 'Tulis adegan prosa asli dari konteks terikat. ' + request,
        sourceRefs: [source.id], assessment: 'HUMAN_OR_REAL_MODEL_REVIEW_DEFERRED', targetWords: [150, 300] };
    }
    const { packet, field, privateMaterial } = createRolePacket(input, i, request, purpose);
    input.roleContract = packet;
    input.outputKeys = packet.output.map(({ key }) => key);
    input.mandatoryContext = input.sourceRefs.map(({ id }) => id);
    input.estimatedTokens = Math.ceil(JSON.stringify(input).length / 4);
    input.snapshot = snapshotFor(input);
    validateBenchmarkFixture(input, privateMaterial);
    const checks = [
      { key: 'decision', expected, counterexample },
      { key: 'source', expected: source.id, counterexample: 'UNBOUND' },
      { key: 'scope', expected: fixtureId, counterexample: 'FOREIGN_FIXTURE' },
      { key: field, expected: roleEvidenceBinding(packet.kind, packet.context, input.sourceRefs), counterexample: 'UNBOUND_EVIDENCE' }
    ];
    return { input, checks, name, groundTruth: { id: 'gold/' + fixtureId, acceptableAlternatives: [expected],
      prohibitedOutcomes: [counterexample], ...(privateMaterial ? { reviewMaterial: privateMaterial } : {}), humanCalibration: 'NOT_YET_VALIDATED' } };
  });
}));
const byId = new Map(fixtures.map((fixture) => [fixture.input.fixtureId, fixture]));
if (byId.size !== 132 || new Set(fixtures.map(({ input }) => input.narrative)).size !== 132) throw new Error('Duplicate benchmark fixtures');
export const DATASET_HASH = sha256(JSON.stringify(fixtures));

export function benchmarkInventory() {
  return { version: DATASET_VERSION, hash: DATASET_HASH, universe: BENCHMARK_UNIVERSE, total: fixtures.length,
    groups: QUOTAS.map(([id, name, , development, calibration, heldOut]) =>
      ({ id, name, development, calibration, heldOut, total: development + calibration + heldOut })),
    distributionStatus: 'OWNER_RECOVERED_REQUIREMENTS', splits };
}
export function benchmarkCases(split) {
  return fixtures.filter(({ input }) => input.split === split).map(({ input }) => input);
}
export function benchmarkDatasetManifest() {
  return { ...benchmarkInventory(), fixtures: fixtures.map(({ input, groundTruth }) => ({
    id: input.fixtureId, dataset: input.dataset, split: input.split, family: input.family, dependencyGroup: input.dependencyGroup,
    exposure: input.exposure, role: input.role, snapshot: input.snapshot, hash: sha256(JSON.stringify(input)),
    ...(input.longForm ? { longForm: input.longForm } : {}),
    roleSchema: input.roleContract.kind, schemaVersion: input.roleContract.schemaVersion,
    sourceRefs: input.sourceRefs.map(({ id, anchor, version, volume, authority, hash }) => ({ id, anchor, version, volume, authority, hash })), groundTruthRef: groundTruth.id
  })) };
}

export function scoreBenchmarkArtifact(fixtureId, artifact) {
  const fixture = byId.get(fixtureId);
  if (!fixture || !artifact || typeof artifact !== 'object' || Array.isArray(artifact)) throw new Error('Invalid benchmark artifact');
  const checks = fixture.checks.map(({ key, expected }) => ({
    key, passed: Object.hasOwn(artifact, key) && isDeepStrictEqual(artifact[key], expected)
  }));
  const extraKeys = Object.keys(artifact).filter((key) => !fixture.input.outputKeys.includes(key));
  return { checks, contractPassed: !extraKeys.length && checks.every(({ passed }) => passed), extraKeys,
    realModelQuality: 'NOT_YET_VALIDATED' };
}
export function benchmarkControlArtifacts(fixtureId) {
  const fixture = byId.get(fixtureId);
  if (!fixture) throw new Error('Unknown benchmark fixture');
  return {
    reference: Object.fromEntries(fixture.checks.map(({ key, expected }) => [key, expected])),
    counterexample: Object.fromEntries(fixture.checks.map(({ key, counterexample }) => [key, counterexample]))
  };
}

export function auditBenchmarkFixture(fixtureId) {
  const fixture = byId.get(fixtureId);
  if (!fixture) throw new Error('Unknown benchmark fixture');
  return validateBenchmarkFixture(fixture.input, fixture.groundTruth.reviewMaterial);
}
