import { test } from 'node:test';
import assert from 'node:assert/strict';
import { benchmarkInventory, benchmarkCases, benchmarkControlArtifacts, scoreBenchmarkArtifact, auditBenchmarkFixture } from '../local/offline-benchmark-dataset.mjs';
import * as formalArchive from '../local/offline-benchmark-dataset-formal.mjs';
import { snapshotFor, validateBenchmarkFixture } from '../local/benchmark-data/schema.mjs';
import { compareCollectiveFixture, OFFICIAL_STUDY_ARMS } from '../local/offline-benchmark-study.mjs';
import { sha256 } from '../local/intelligence-store.mjs';

const fixtures = benchmarkInventory().splits.flatMap(benchmarkCases);
const find = (dataset) => fixtures.find((fixture) => fixture.dataset === dataset);
const changed = (source, mutate) => {
  const fixture = structuredClone(source);
  mutate(fixture);
  fixture.snapshot = snapshotFor(fixture);
  return fixture;
};

test('TARGETED-BENCH08 validates all role inputs and keeps prior evaluation bindings and evaluator-only material separate', () => {
  assert.equal(fixtures.length, 132);
  assert.equal(formalArchive.benchmarkInventory().version, 'source-reconciliation-1');
  assert.notEqual(formalArchive.benchmarkInventory().hash, benchmarkInventory().hash);
  assert.deepEqual(formalArchive.benchmarkInventory().groups, benchmarkInventory().groups);
  assert.ok(fixtures.every((fixture) => auditBenchmarkFixture(fixture.fixtureId)));
  for (const fixture of fixtures) {
    const { reference, counterexample } = benchmarkControlArtifacts(fixture.fixtureId);
    assert.equal(scoreBenchmarkArtifact(fixture.fixtureId, reference).contractPassed, true);
    assert.equal(scoreBenchmarkArtifact(fixture.fixtureId, counterexample).contractPassed, false);
    const proof = fixture.outputKeys.at(-1);
    assert.equal(scoreBenchmarkArtifact(fixture.fixtureId, { ...reference, [proof]: fixture.snapshot }).contractPassed, false);
    assert.deepEqual(Object.keys(reference[proof]), fixture.roleContract.output.at(-1).fields);
    const serialized = JSON.stringify(fixture);
    assert.ok(!serialized.includes('"groundTruth"') && !serialized.includes('"priorReports"') && !serialized.includes('"correctionWitness"'));
  }
  for (const fixture of fixtures.filter(({ dataset }) => dataset === 'DS-04')) {
    assert.equal(fixture.roleContract.kind, 'GUARDIAN_FACT_CHECK');
    assert.ok(new Set(fixture.sourceRefs.map(({ volume }) => volume)).size >= 3);
    assert.equal(fixture.roleContract.context.temporalScope.forbidFutureKnowledge, true);
  }
  for (const fixture of fixtures.filter(({ dataset }) => dataset === 'DS-05' || dataset === 'DS-06')) {
    const { original, proposed, comparison, protectedRegions } = fixture.roleContract.context;
    assert.equal(proposed.parent.hash, original.hash);
    assert.equal(comparison.revised.hash, proposed.hash);
    assert.equal(protectedRegions[0].hash, sha256(original.text.slice(protectedRegions[0].from, protectedRegions[0].to)));
  }
});

test('TARGETED-BENCH08 rejects fixtures with missing role evidence, bad sources, stale artifacts, false comparisons and malformed contracts', () => {
  const guardian = find('DS-04');
  const editor = find('DS-05');
  const auditor = find('DS-06');
  const variants = [
    [guardian, (x) => { delete x.roleContract.context.claim; }, /GUARDIAN_EVIDENCE/],
    [guardian, (x) => { x.sourceRefs[1].hash = '0'.repeat(64); }, /SOURCE_REFERENCE/],
    [guardian, (x) => { x.roleContract.context.relation.to = 'not-imported'; }, /GUARDIAN_EVIDENCE/],
    [guardian, (x) => { x.mandatoryContext[1] = x.mandatoryContext[0]; }, /SOURCE_BINDING/],
    [editor, (x) => { x.roleContract.context.proposed.parent.version = 0; }, /ARTIFACT_BINDING/],
    [editor, (x) => { delete x.roleContract.context.comparison.inserted; }, /REVISION_EVIDENCE/],
    [auditor, (x) => { x.roleContract.context.comparison.revised.hash = '0'.repeat(64); }, /REVISION_EVIDENCE/],
    [auditor, (x) => { x.roleContract.context.priorReports = ['pre-lock']; }, /AUDITOR_REVIEW_INPUTS/],
    [editor, (x) => { x.roleContract.output[3].type = 'raw-text'; }, /ROLE_CONTRACT/],
    [find('DS-03'), (x) => { x.roleContract.context.language = 'en'; }, /AUTHOR_PROMPT/],
    [auditor, (x) => { x.roleContract.output[3].fields.pop(); }, /EVALUATION_CONTRACT/]
  ];
  for (const [base, mutate, expected] of variants) {
    assert.throws(() => validateBenchmarkFixture(changed(base, mutate)), expected);
  }
  assert.throws(() => validateBenchmarkFixture({ ...guardian, snapshot: '0'.repeat(64) }), /SNAPSHOT_BINDING/);
});

test('TARGETED-DEMO08 runs six comparable three-arm studies with verifiable profile effects and rejects invalid configuration', async () => {
  const seed = fixtures.filter(({ dataset }) => dataset === 'DS-08');
  const studies = [];
  for (const fixture of seed) studies.push(await compareCollectiveFixture(fixture));
  const results = studies.flatMap((study) => {
    assert.deepEqual(study.results.map(({ arm }) => arm), OFFICIAL_STUDY_ARMS);
    for (const arm of study.results) {
      assert.equal(arm.experimentHash, study.contract.hash);
      assert.equal(arm.snapshot, study.contract.snapshot);
      assert.ok(arm.contextConsistency && arm.handoffIntegrity);
      assert.equal(arm.simulatedDispatches.length, arm.calls);
      assert.equal(arm.estimatedInputTokens, arm.simulatedDispatches.reduce((sum, dispatch) => sum + dispatch.estimatedInputTokens, 0));
      assert.equal(arm.estimatedOutputTokens, arm.simulatedDispatches.reduce((sum, dispatch) => sum + dispatch.estimatedOutputTokens, 0));
      assert.equal(arm.actualPaidUsd, 0);
      assert.ok(arm.simulatedDispatches.every((item) => item.actualPaidUsd === 0 && item.profile === arm.taskProfiles[item.agent] &&
        item.contextHash.length === 64 && item.outputHash.length === 64));
      assert.deepEqual(arm.independentEvaluation.artifact, arm.artifact);
      assert.equal(arm.independentEvaluation.humanLiteraryScore, null);
      assert.equal(arm.independentEvaluation.assessor, 'INDEPENDENT_DETERMINISTIC_CONTROL');
      assert.ok(arm.lineage.some(({ hash }) => hash === arm.artifact.hash));
      for (const node of arm.lineage.filter(({ parentId }) => parentId)) {
        assert.ok(arm.lineage.some(({ id, version }) => id === node.parentId && version < node.version));
      }
    }
    return study.results;
  });
  assert.equal(new Set(results.map(({ workflowId }) => workflowId)).size, 18);
  const [cleanA, cleanB, cleanC] = studies.find(({ contract }) => contract.variant === 'NORMAL').results;
  assert.ok(cleanA.calls < cleanB.calls && cleanA.estimatedInputTokens < cleanB.estimatedInputTokens);
  assert.equal(cleanA.independentEvaluation.verdict, 'SYNTHETIC_CHECKS_PASSED');
  assert.equal(cleanC.simulatedDispatches.find(({ agent }) => agent === 'AGT-02').behavior, 'ADD_LOCAL_SENSORY_BEAT');
  assert.equal(cleanB.simulatedDispatches.find(({ agent }) => agent === 'AGT-02').behavior, 'BASELINE_DRAFT');
  assert.notEqual(cleanB.simulatedDispatches.find(({ agent }) => agent === 'AGT-02').estimatedOutputTokens,
    cleanC.simulatedDispatches.find(({ agent }) => agent === 'AGT-02').estimatedOutputTokens);
  const [, shared, specialist] = studies.find(({ contract }) => contract.variant === 'EDITOR_REGRESSION').results;
  assert.equal(shared.simulatedDispatches.find(({ agent }) => agent === 'AGT-04').observedEdit, 'POV_REGRESSION');
  assert.equal(specialist.simulatedDispatches.find(({ agent }) => agent === 'AGT-04').observedEdit, 'PRESERVE_POV');
  assert.ok(shared.revision.rounds > specialist.revision.rounds);
  assert.ok(shared.revisionEvidence.some(({ verdict }) => verdict === 'SUPPORTED'));
  const [authorCorrection] = studies.find(({ contract }) => contract.variant === 'CONTRADICTION').results;
  const [authorOriginal, authorRevised] = authorCorrection.revisionEvidence;
  assert.equal(authorRevised.inputOrigin.artifactId, authorOriginal.artifactId);
  assert.equal(authorRevised.inputOrigin.contentHash, authorOriginal.artifactHash);
  const contract = studies[0].contract;
  await assert.rejects(compareCollectiveFixture(seed[0], {
    profilesByArm: { SINGLE_AGENT: { 'AGT-02': 'synthetic-specialist-AGT-04' } }
  }), { code: 'BENCHMARK_MOCK_PROFILE_INVALID' });
  await assert.rejects(compareCollectiveFixture(seed[0], {
    contractsByArm: { SAME_MODEL_TEAM: { ...contract, revisionsAllowed: contract.revisionsAllowed + 1 } }
  }), { code: 'BENCHMARK_STUDY_NOT_COMPARABLE' });
});
