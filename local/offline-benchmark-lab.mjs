import { randomInt, randomUUID } from 'node:crypto';
import { AGENT_STAGE_ACTIONS, IntelligenceError, freezeRecord } from '../worker/agent-profiles.js';
import { compileAgentInstructions, POLICY_VERSION, SPECIALIZED_PROFILES } from './specialized-agents.mjs';
import { openIntelligenceStore, sha256 } from './intelligence-store.mjs';
import { BENCHMARK_PROTOCOL } from './intelligence-benchmarks.mjs';
import { benchmarkInventory, benchmarkCases, benchmarkControlArtifacts, scoreBenchmarkArtifact } from './offline-benchmark-dataset.mjs';

import * as archived from './offline-benchmark-dataset-v1.mjs';
import { assessBenchmarkCeilings, benchmarkScreeningControls, BUDGET_CAPS, simulatedCalibration } from './offline-benchmark-controls.mjs';
import { MANUSCRIPT_WEIGHTS } from './intelligence-specification.mjs';
import { compareCollectiveFixture, OFFICIAL_STUDY_ARMS } from './offline-benchmark-study.mjs';
import { evaluateLongForm, longFormReference } from './offline-benchmark-long-form.mjs';
import { BENCHMARK_ORIGINAL_SHA256, BENCHMARK_SOURCE_HASH } from './offline-benchmark-source.mjs';

const failure = (code, explanation, status = 422) => { throw new IntelligenceError(code, explanation, status); };
export const LOCAL_STUDY_ARMS = Object.freeze([...BENCHMARK_PROTOCOL.studyArms, 'RULE_BASELINE']);
export { OFFICIAL_STUDY_ARMS };
export const OFFLINE_CANDIDATE_FAMILIES = freezeRecord([
  'OpenAI GPT', 'Anthropic Claude', 'Google Gemini', 'Meta Llama', 'Mistral', 'DeepSeek', 'Alibaba Qwen', 'xAI Grok'
].map((family) => ({ family, modelId: null, eligibility: 'UNVERIFIED_CATALOG', qualification: 'NOT_YET_VALIDATED' })));

export function planOfflineBenchmarkBudget({ inputTokens, outputTokens, trials, inputMicrosPerMillion, outputMicrosPerMillion, extraTokens = 0,
  prior = { lifetime: 0, daily: 0, workflow: 0, smoke: 0 }, smoke = false, outcomeCertain = true }) {
  const quantities = [inputTokens, outputTokens, trials, inputMicrosPerMillion, outputMicrosPerMillion, extraTokens];
  if (!quantities.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000) || !trials) {
    failure('BENCHMARK_BUDGET_INPUT', 'Kuantitas harus bilangan bulat nonnegatif dan trial minimal satu.');
  }
  const weighted = BigInt(trials) * (BigInt(inputTokens) * BigInt(inputMicrosPerMillion) + (BigInt(outputTokens) + BigInt(extraTokens)) * BigInt(outputMicrosPerMillion));
  const projected = (weighted + 999999n) / 1000000n;
  const caps = assessBenchmarkCeilings({
    estimatedMicros: projected <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(projected) : null, prior, smoke, outcomeCertain
  });
  return { projectedMicros: projected.toString(), referenceCeilingMicros: BUDGET_CAPS.lifetime, authorizedMicros: 0,
    ...caps, estimateProvenance: 'HYPOTHETICAL_PLANNING_INPUT', caps: BUDGET_CAPS,
    exceedsReferenceCeiling: projected > 5000000n, providerDispatch: 'BLOCKED', actualPaidMicros: 0 };
}

const operations = {
  'AGT-01': 'REQUEST_ANALYSIS', 'AGT-02': 'SCENE_BASED', 'AGT-03': 'SCENE_VALIDATION',
  'AGT-04': 'SCENE_REFINEMENT', 'AGT-05': 'SCENE_AUDIT'
};
function promptBinding(fixture) {
  const order = { agent: fixture.role, action: AGENT_STAGE_ACTIONS[fixture.role][0], operation: operations[fixture.role], id: fixture.fixtureId, scope: 'SCENE', revisionRound: 0 };
  return {
    role: fixture.role, promptSourceHash: SPECIALIZED_PROFILES[fixture.role].promptProvenance.sha256,
    promptHash: sha256(compileAgentInstructions(order)), policy: POLICY_VERSION
  };
}

const permissible = (actor, id) => typeof actor === 'string' && !!actor && typeof id === 'string' && !!id && id.length <= 128;
function openLab(path, { benchmarkInventory, benchmarkCases, benchmarkControlArtifacts, scoreBenchmarkArtifact }, studyArms) {
  const inventory = benchmarkInventory();
  const allCases = () => inventory.splits.flatMap(benchmarkCases);
  const db = openIntelligenceStore(path);
  db.tx(() => {
    db.run(`CREATE TABLE IF NOT EXISTS offline_benchmark_record (
      actor TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, hash TEXT NOT NULL,
      PRIMARY KEY (actor, kind, id)
    )`);
  });
  function put(actor, kind, id, value) {
    const data = JSON.stringify(value);
    db.run('INSERT INTO offline_benchmark_record VALUES (?, ?, ?, ?, ?)', actor, kind, id, data, sha256(data));
    return value;
  }
  function read(actor, kind, id) {
    if (!permissible(actor, id)) failure('BENCHMARK_RECORD_INPUT', 'Identitas record tidak sah.');
    const record = db.one('SELECT data,hash FROM offline_benchmark_record WHERE actor=? AND kind=? AND id=?', actor, kind, id);
    if (!record || record.hash !== sha256(record.data)) failure('BENCHMARK_RECORD_UNAVAILABLE', 'Record offline tidak dapat diverifikasi.', 404);
    return JSON.parse(record.data);
  }
  function current({ datasetHash, policy }) {
    if (datasetHash !== inventory.hash || policy !== POLICY_VERSION) {
      failure('BENCHMARK_BINDING_STALE', 'Dataset atau policy record telah berubah.', 409);
    }
  }
  function summary({ id, split, datasetHash, datasetVersion, policy, total, positivePassed, negativeRejected, actualPaidUsd }) {
    return { id, split, datasetHash, datasetVersion, policy, total, positivePassed, negativeRejected, actualPaidUsd };
  }
  function referenceFor(actor, fixtureId) {
    if (!permissible(actor, fixtureId)) failure('BENCHMARK_RECORD_INPUT', 'Identitas fixture tidak sah.');
    const fixture = benchmarkCases('calibration').find((item) => item.fixtureId === fixtureId && item.longForm);
    const reference = fixture && longFormReference(fixtureId);
    if (!reference) failure('BENCHMARK_CALIBRATION_SCOPE', 'Referensi hanya tersedia untuk fixture kalibrasi yang sah.', 404);
    const rubric = Object.entries(MANUSCRIPT_WEIGHTS).map(([id, weight]) => ({ id, weight }));
    const evaluation = evaluateLongForm(fixtureId, reference.artifact, reference.sourceSnapshot);
    const rubricVersion = 'master-manuscript-1.0:' + sha256(JSON.stringify(rubric));
    const segmentReviews = evaluation.segments.flatMap(({ id: segmentId }) => {
      const id = segmentReviewId(fixtureId, reference.artifact.hash, reference.sourceSnapshot, segmentId, rubricVersion);
      return db.one("SELECT 1 FROM offline_benchmark_record WHERE actor=? AND kind='SEGMENT_REVIEW' AND id=?", actor, id) ?
        [read(actor, 'SEGMENT_REVIEW', id)] : [];
    });
    return { ...reference, rubric, rubricVersion, evaluation, segmentReviews, datasetVersion: inventory.version, datasetHash: inventory.hash, policy: POLICY_VERSION,
      ...promptBinding(fixture), qualification: 'NOT_YET_VALIDATED' };
  }
  function segmentReviewId(fixtureId, artifactHash, sourceSnapshot, segmentId, rubricVersion) {
    return sha256(JSON.stringify([fixtureId, artifactHash, sourceSnapshot, segmentId, rubricVersion, inventory.hash, POLICY_VERSION]));
  }
  function recordSegmentReview(actor, { fixtureId, artifactHash, artifactVersion, rubricVersion, sourceSnapshot, segmentId, scores, reviewMode = 'CALIBRATION_INPUT' }) {
    const reference = referenceFor(actor, fixtureId);
    const segment = reference.evaluation.segments.find(({ id, complete }) => id === segmentId && complete);
    const criteria = reference.rubric.map(({ id }) => id);
    if (!segment || artifactHash !== reference.artifact.hash || sourceSnapshot !== reference.sourceSnapshot ||
        (artifactVersion !== undefined && artifactVersion !== reference.artifact.version) ||
        (rubricVersion !== undefined && rubricVersion !== reference.rubricVersion)) {
      failure('BENCHMARK_SEGMENT_BINDING', 'Assessment segment harus terikat pada artifact dan snapshot yang aktif.', 409);
    }
    if (!['CALIBRATION_INPUT', 'SIMULATED_REVIEW'].includes(reviewMode)) {
      failure('BENCHMARK_REVIEW_MODE', 'Jenis masukan review tidak dikenali.');
    }
    if (!scores || Object.keys(scores).length !== criteria.length ||
        !criteria.every((id) => Number.isFinite(scores[id]) && scores[id] >= 0 && scores[id] <= 100)) {
      failure('BENCHMARK_REVIEW_SCORES', 'Skor segment harus memuat setiap kriteria dengan nilai 0–100.');
    }
    const id = segmentReviewId(fixtureId, artifactHash, sourceSnapshot, segmentId, reference.rubricVersion);
    const { datasetHash, datasetVersion, policy, promptHash, promptSourceHash, rubric } = reference;
    return db.tx(() => {
      if (db.one("SELECT 1 FROM offline_benchmark_record WHERE actor=? AND kind='SEGMENT_REVIEW' AND id=?", actor, id)) {
        failure('BENCHMARK_REVIEW_DUPLICATE', 'Assessment segment telah tersimpan.', 409);
      }
      return put(actor, 'SEGMENT_REVIEW', id, {
        id, fixtureId, datasetHash, datasetVersion, policy, promptHash, promptSourceHash, rubric, rubricVersion: reference.rubricVersion, reviewMode,
        sourceSnapshot, artifact: segment.artifact, segmentId, evidence: segment.evidence, scores,
        weighted: rubric.reduce((sum, criterion) => sum + scores[criterion.id] * criterion.weight, 0) / 100,
        provenance: 'REVIEWER_INPUT_FOR_SYNTHETIC_REFERENCE', reviewerBinding: sha256(actor), actualModelQualification: 'NOT_YET_VALIDATED'
      });
    });
  }
  async function runStudy(actor, fixtureId) {
    if (!permissible(actor, fixtureId)) failure('BENCHMARK_RECORD_INPUT', 'Identitas fixture tidak sah.');
    const fixture = benchmarkCases('development').find((item) => item.fixtureId === fixtureId && item.dataset === 'DS-08');
    if (!fixture || studyArms !== OFFICIAL_STUDY_ARMS) failure('BENCHMARK_STUDY_FIXTURE', 'Fixture kolektif tidak tersedia.');
    const data = await compareCollectiveFixture(fixture);
    const id = randomUUID();
    return db.tx(() => put(actor, 'STUDY', id, {
      id, ...data, datasetVersion: inventory.version, datasetHash: inventory.hash, policy: POLICY_VERSION,
      sourceHash: BENCHMARK_SOURCE_HASH, originalSourceHash: BENCHMARK_ORIGINAL_SHA256, fixtureHash: sha256(JSON.stringify(fixture)),
      promptBindings: Object.keys(SPECIALIZED_PROFILES).map((role) => promptBinding({ fixtureId, role }))
    }));
  }
  function getDashboard(actor) {
    const history = db.all("SELECT id FROM offline_benchmark_record WHERE actor=? AND kind='RUN' ORDER BY rowid DESC LIMIT 12", actor)
      .map(({ id }) => read(actor, 'RUN', id))
      .filter(({ datasetHash, policy }) => datasetHash === inventory.hash && policy === POLICY_VERSION)
      .map(summary);
    return { inventory, qualification: 'NOT_YET_VALIDATED', execution: 'SYNTHETIC_OFFLINE', actualPaidUsd: 0,
      calibrationFixtures: benchmarkCases('calibration').map(({ fixtureId }) => fixtureId),
      longFormCalibrationFixtures: benchmarkCases('calibration').filter(({ longForm }) => longForm).map(({ fixtureId }) => fixtureId),
      collectiveFixtures: studyArms === OFFICIAL_STUDY_ARMS ?
        benchmarkCases('development').filter(({ dataset }) => dataset === 'DS-08').map(({ fixtureId }) => fixtureId) : [],
      familyStatus: 'LOCAL_REFERENCE_CATALOG', families: OFFLINE_CANDIDATE_FAMILIES,
      screeningControls: studyArms === OFFICIAL_STUDY_ARMS ? benchmarkScreeningControls() : [], studyArms, history };
  }
  function run(actor, split) {
    if (!permissible(actor, split) || !inventory.splits.includes(split) && split !== 'all') {
      failure('BENCHMARK_SPLIT_INVALID', 'Split benchmark tidak valid.');
    }
    const selected = split === 'all' ? allCases() : benchmarkCases(split);
    const id = sha256(JSON.stringify([actor, split, inventory.hash, POLICY_VERSION]));
    return db.tx(() => {
      const existing = db.one("SELECT 1 FROM offline_benchmark_record WHERE actor=? AND kind='RUN' AND id=?", actor, id);
      if (existing) return summary(read(actor, 'RUN', id));
      const records = selected.map((fixture) => {
        const controls = benchmarkControlArtifacts(fixture.fixtureId);
        const results = Object.fromEntries(Object.entries(controls).map(([kind, artifact]) => [kind, {
          artifact, artifactHash: sha256(JSON.stringify(artifact)), evaluation: scoreBenchmarkArtifact(fixture.fixtureId, artifact)
        }]));
        return { fixtureId: fixture.fixtureId, fixtureHash: sha256(JSON.stringify(fixture)), ...promptBinding(fixture), results };
      });
      const data = put(actor, 'RUN', id, {
        id, split, datasetHash: inventory.hash, datasetVersion: inventory.version, policy: POLICY_VERSION,
        total: records.length, positivePassed: records.filter(({ results }) => results.reference.evaluation.contractPassed).length,
        negativeRejected: records.filter(({ results }) => !results.counterexample.evaluation.contractPassed).length,
        sourceHash: BENCHMARK_SOURCE_HASH, originalSourceHash: BENCHMARK_ORIGINAL_SHA256, resultManifestHash: sha256(JSON.stringify(records)),
        execution: 'DETERMINISTIC_CONTROL_REPLAY', actualPaidUsd: 0, records
      });
      return summary(data);
    });
  }
  function checkedRun(actor, id) {
    const run = read(actor, 'RUN', id);
    current(run);
    if (run.sourceHash !== BENCHMARK_SOURCE_HASH ||
        (studyArms === OFFICIAL_STUDY_ARMS && run.originalSourceHash !== BENCHMARK_ORIGINAL_SHA256) ||
        run.resultManifestHash !== sha256(JSON.stringify(run.records))) {
      failure('BENCHMARK_RESULT_INTEGRITY', 'Manifest hasil tidak cocok dengan rekaman offline.');
    }
    return run;
  }
  function openPair(actor, runId, fixtureId) {
    return db.tx(() => {
      const run = checkedRun(actor, runId);
      const fixture = benchmarkCases('calibration').find((item) => item.fixtureId === fixtureId);
      const record = run.records.find((item) => item.fixtureId === fixtureId);
      if (!fixture || !record || sha256(JSON.stringify(fixture)) !== record.fixtureHash) {
        failure('BENCHMARK_CALIBRATION_SCOPE', 'Kalibrasi hanya menerima fixture dari split calibration yang terikat.');
      }
      const rubric = BENCHMARK_PROTOCOL.roles[record.role];
      const randomized = Object.entries(record.results);
      if (randomInt(2)) randomized.reverse();
      const sides = randomized.map(([, { artifact, artifactHash }]) => ({ id: randomUUID(), artifact, artifactHash }));
      const id = randomUUID();
      const binding = {
        id, runId, fixtureHash: record.fixtureHash, datasetVersion: run.datasetVersion, datasetHash: run.datasetHash,
        policy: run.policy, role: record.role, rubricVersion: rubric.benchmarkVersion,
        promptHash: record.promptHash, promptSourceHash: record.promptSourceHash
      };
      const packet = {
        ...binding, fixture, sides, pairHash: sha256(JSON.stringify({ binding, sides })),
        scoresRequired: rubric.weights.map(({ id }) => id), studyArm: 'RULE_BASELINE',
        qualification: 'NOT_YET_VALIDATED'
      };
      put(actor, 'PAIR', id, packet);
      put(actor, 'PAIR_MAPPING', id, { id, pairHash: packet.pairHash, entries: sides.map((side, index) => ({
        blindId: side.id, control: randomized[index][0], artifactHash: side.artifactHash
      })) });
      return packet;
    });
  }
  function recordReview(actor, { id, pairHash, preference, scores }) {
    return db.tx(() => {
      const pair = read(actor, 'PAIR', id);
      current(pair);
      if (pair.pairHash !== pairHash || !['TIE', 'ABSTAIN', ...pair.sides.map(({ id }) => id)].includes(preference)) {
        failure('BENCHMARK_REVIEW_BINDING', 'Pilihan review tidak terikat pada pasangan yang aktif.');
      }
      if (db.one("SELECT 1 FROM offline_benchmark_record WHERE actor=? AND kind='REVIEW' AND id=?", actor, id)) {
        failure('BENCHMARK_REVIEW_DUPLICATE', 'Review untuk pasangan ini sudah tersimpan.', 409);
      }
      const rubric = BENCHMARK_PROTOCOL.roles[pair.role];
      const abstain = preference === 'ABSTAIN';
      if (!abstain && (!scores || Object.keys(scores).length !== 2 || !pair.sides.every((side) => {
        const values = scores[side.id];
        return values && Object.keys(values).length === pair.scoresRequired.length &&
          pair.scoresRequired.every((key) => Number.isFinite(values[key]) && values[key] >= 0 && values[key] <= 100);
      }))) failure('BENCHMARK_REVIEW_SCORES', 'Kedua sisi memerlukan skor 0–100 untuk seluruh dimensi peran.');
      const weighted = abstain ? null : Object.fromEntries(pair.sides.map((side) => [side.id, rubric.weights.reduce(
        (sum, { id: key, weight }) => sum + scores[side.id][key] * weight, 0) / 100]));
      const { fixture, sides, scoresRequired, qualification, ...binding } = pair;
      return put(actor, 'REVIEW', id, {
        ...binding, artifactRefs: sides.map(({ id, artifactHash }) => ({ id, artifactHash })), preference, scores: abstain ? null : scores, weighted, reviewerBinding: sha256(actor), lockedAt: Date.now(),
        qualification, provenance: 'HUMAN_REVIEW_OF_SYNTHETIC_CONTROLS', actualPaidUsd: 0
      });
    });
  }
  function recordCalibrationControl(actor, pairId) {
    return db.tx(() => {
      const pair = read(actor, 'PAIR', pairId);
      current(pair);
      const existing = db.one("SELECT 1 FROM offline_benchmark_record WHERE actor=? AND kind='CALIBRATION_CONTROL' AND id=?", actor, pairId);
      if (existing) return read(actor, 'CALIBRATION_CONTROL', pairId);
      const { datasetHash, datasetVersion, policy, promptHash, rubricVersion, fixtureHash, pairHash } = pair;
      return put(actor, 'CALIBRATION_CONTROL', pairId, { pairId, datasetHash, datasetVersion, policy, promptHash,
        rubricVersion, fixtureHash, pairHash, artifactRefs: pair.sides.map(({ artifactHash }) => artifactHash),
        ...simulatedCalibration([{ expected: 80, rating: 70 }, { expected: 90, rating: 90 }]) });
    });
  }
  function recordQualificationDisposition(actor, reviewId) {
    return db.tx(() => {
      const review = read(actor, 'REVIEW', reviewId);
      current(review);
      const existing = db.one("SELECT 1 FROM offline_benchmark_record WHERE actor=? AND kind='QUALIFICATION' AND id=?", actor, reviewId);
      if (existing) return read(actor, 'QUALIFICATION', reviewId);
      const { datasetHash, datasetVersion, fixtureHash, policy, promptHash, promptSourceHash, artifactRefs, pairHash, role } = review;
      return put(actor, 'QUALIFICATION', reviewId, { reviewId, datasetHash, datasetVersion, fixtureHash, policy,
        promptHash, promptSourceHash, artifactRefs, pairHash, role, status: 'NOT_YET_VALIDATED',
        reason: 'SYNTHETIC_CONTROLS_NO_MODEL_EVIDENCE', dispatchAuthorized: false, actualPaidUsd: 0 });
    });
  }
  function revealPair(actor, id) {
    const review = read(actor, 'REVIEW', id);
    current(review);
    const mapping = read(actor, 'PAIR_MAPPING', id);
    if (mapping.pairHash !== review.pairHash || !mapping.entries.every(({ blindId, artifactHash }) =>
      review.artifactRefs.some((entry) => entry.id === blindId && entry.artifactHash === artifactHash))) {
      failure('BENCHMARK_REVIEW_BINDING', 'Identitas blind tidak cocok dengan review yang dikunci.');
    }
    return mapping;
  }
  return { close: db.close, getDashboard, run, openPair, recordReview, revealPair, recordQualificationDisposition, recordCalibrationControl, referenceFor, recordSegmentReview, runStudy,
    studyResult: (actor, id) => { const record = read(actor, 'STUDY', id); current(record); return record; },
    resultManifest: (actor, id) => {
      const { resultManifestHash, datasetHash, datasetVersion, sourceHash, originalSourceHash, policy } = checkedRun(actor, id);
      return { id, resultManifestHash, datasetHash, datasetVersion, sourceHash, originalSourceHash, policy };
    },
    getReview: (actor, id) => read(actor, 'REVIEW', id) };
}

export function openOfflineBenchmarkLab(path) {
  return openLab(path, { benchmarkInventory, benchmarkCases, benchmarkControlArtifacts, scoreBenchmarkArtifact }, OFFICIAL_STUDY_ARMS);
}

export function openArchivedOfflineBenchmarkLab(path) {
  return openLab(path, archived, LOCAL_STUDY_ARMS);
}
