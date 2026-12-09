import { isDeepStrictEqual } from 'node:util';
import { IntelligenceError } from '../worker/agent-profiles.js';
import { sha256 } from './intelligence-store.mjs';
import { checkManuscriptAnchor } from './intelligence-guardian.mjs';
import { independentTextDiff } from './intelligence-revision-audit.mjs';

const fail = (code, message) => { throw new IntelligenceError(code, message, 422); };
export const CHAPTER_WORD_RANGE = Object.freeze([3000, 5000]);
const asrIds = Array.from({ length: 15 }, (_, i) => 'ASR-' + String(i + 1).padStart(2, '0'));

export function validateAuthorWordRange(text, mode, executionMode) {
  if (typeof text !== 'string' || !['SIMULATION', 'PRODUCTION'].includes(executionMode)) {
    fail('AUTHOR_OUTPUT_INTEGRITY', 'Teks dan mode execution perlu diverifikasi.');
  }
  const words = text.trim() ? text.trim().split(/\s+/u).length : 0;
  const applies = mode === 'FULL_CHAPTER' && executionMode === 'PRODUCTION';
  if (applies && (words < CHAPTER_WORD_RANGE[0] || words > CHAPTER_WORD_RANGE[1])) {
    fail('AUTHOR_CHAPTER_WORD_RANGE', 'Chapter lengkap harus berisi 3.000–5.000 kata.');
  }
  return { words, productionTarget: CHAPTER_WORD_RANGE, rangeEnforced: applies };
}

export function authorSelfReview(text, mode, executionMode) {
  return {
    ...validateAuthorWordRange(text, mode, executionMode), literaryAssessment: null,
    checks: asrIds.map((id) => ({ id, status: 'NOT_ASSESSED', evidenceRefs: [] }))
  };
}

export function validateAuthorSelfReview(report, text, mode, executionMode) {
  const count = validateAuthorWordRange(text, mode, executionMode);
  if (report?.words !== count.words || report.rangeEnforced !== count.rangeEnforced || report.literaryAssessment !== null ||
      !Array.isArray(report.productionTarget) || report.productionTarget.join(':') !== CHAPTER_WORD_RANGE.join(':') ||
      !Array.isArray(report.checks) || report.checks.length !== asrIds.length ||
      report.checks.some((check, i) => check?.id !== asrIds[i] || check.status !== 'NOT_ASSESSED' ||
        !Array.isArray(check.evidenceRefs) || check.evidenceRefs.length)) {
    fail('AUTHOR_SELF_REVIEW_INVALID', 'Status self-review sintetis harus lengkap dan terpisah dari penilaian sastra.');
  }
}

export function validateAuthorSceneManifest(draft, pkg) {
  const entries = draft.sceneManifest;
  const complete = draft.draftStatus !== 'INCOMPLETE_DRAFT';
  if (!Array.isArray(entries) || entries.length !== 1 || entries.some((scene) => !scene || scene.anchor !== pkg.sceneAnchor ||
      scene.pov !== pkg.scenePOV || scene.start !== 0 || scene.end !== draft.text.length || scene.complete !== complete ||
      (complete && scene.end <= 0))) {
    fail('AUTHOR_SCENE_MANIFEST_INVALID', 'Scene manifest tidak sesuai scene, POV, status, atau batas artifact.');
  }
}

const n001CreativeSource = 'card-n001#n001';
const creativeFixtureRules = Object.freeze({
  'Gagang lentera terasa dingin.': 'CF-01',
  'Bagus menunda gerak tangan sampai angin reda.': 'CF-02'
});
const creativeSourceHash = '0775c96409ad291d7ae4647b8397774b225e47b7601f87173d9493d01e6b8b1e';

function creativeSource(pkg) {
  return pkg.retrievedSources.find(({ knowledgeId, hash }) => knowledgeId === n001CreativeSource && hash === creativeSourceHash);
}
export function validateCreativeAdditions(entries = [], pkg, text) {
  const sources = new Set(pkg.retrievedSources
    .filter(({ scope, knowledgeId }) => !['AUDIT_ONLY', 'PLANNING_ONLY'].includes(scope) ||
      (scope === 'PLANNING_ONLY' && knowledgeId === n001CreativeSource && !!creativeSource(pkg)))
    .map(({ knowledgeId }) => knowledgeId));
  if (!Array.isArray(entries) || entries.length > 25) fail('AUTHOR_CREATIVE_ZONE_INVALID', 'Keluaran creative additions tidak valid.');
  const descriptions = new Set();
  return entries.map((entry) => {
    if (!entry || typeof entry.description !== 'string' || !entry.description.trim() || entry.description.length > 400 ||
        !['CF-01', 'CF-02', 'CF-03'].includes(entry.zone) || typeof entry.material !== 'boolean' ||
        !Array.isArray(entry.evidenceRefs) || !entry.evidenceRefs.every((ref) => sources.has(ref))) {
      fail('AUTHOR_CREATIVE_ZONE_INVALID', 'Zona kreatif dan asal bukti harus dinyatakan.');
    }
    if (entry.zone === 'CF-03' || entry.material ||
        (entry.zone === 'CF-02' && (!entry.evidenceRefs.length || entry.review !== 'GUARDIAN_REQUIRED'))) {
      fail('AUTHOR_CREATIVE_REVIEW_REQUIRED', 'Usulan material atau detail yang belum direview tertahan.');
    }
    const source = creativeSource(pkg);
    if (pkg.targetChapter !== 'N001' || !source || creativeFixtureRules[entry.description] !== entry.zone ||
        descriptions.has(entry.description) || entry.evidenceRefs.length !== 1 || entry.evidenceRefs[0] !== n001CreativeSource ||
        (entry.zone === 'CF-01' && !text?.includes(entry.description))) {
      fail('AUTHOR_CREATIVE_BOUNDARY_UNVERIFIED', 'Detail sintetis tidak cocok dengan batas kreatif, teks atau sumber yang sah.');
    }
    descriptions.add(entry.description);
    return { zone: entry.zone, description: entry.description, material: false, evidenceRefs: entry.evidenceRefs,
      review: entry.zone === 'CF-02' ? 'GUARDIAN_REQUIRED' : 'LOCAL_NONMATERIAL' };
  });
}

export function reviewCreativeAdditions(artifact, pkg, taskId, policy) {
  const proposals = artifact.payload.creativeAdditions?.filter(({ zone }) => zone === 'CF-02') ?? [];
  if (!proposals.length) return null;
  const source = creativeSource(pkg);
  const scope = { chapter: pkg.targetChapter, scene: pkg.sceneAnchor, pov: pkg.scenePOV };
  const { text, sourceSnapshot, projectId, workflowId, executionMode } = artifact.payload;
  const sameSnapshot = sourceSnapshot?.id === pkg.sourceSnapshot?.id && sourceSnapshot?.revision === pkg.sourceSnapshot?.revision;
  return {
    artifact: { id: artifact.id, version: artifact.version, hash: artifact.hash },
    sourceSnapshot, projectId, workflowId, executionMode, scope, policy, taskId, reviewer: 'AGT-03',
    method: 'GUARDIAN_SYNTHETIC_CREATIVE_POLICY_V1',
    proposals: proposals.map((proposal) => {
      const start = text.indexOf(proposal.description);
      const end = start + proposal.description.length;
      const pass = !!source && sameSnapshot && scope.chapter === 'N001' &&
        creativeFixtureRules[proposal.description] === 'CF-02' &&
        !proposal.material && proposal.evidenceRefs.length === 1 && proposal.evidenceRefs[0] === source.knowledgeId &&
        start >= 0 && text.indexOf(proposal.description, end) < 0 && artifact.payload.pov === scope.pov &&
        !(artifact.payload.claims ?? []).some(({ factKey, value }) => factKey === 'lantern.mechanism' && value !== 'manual');
      return { proposalHash: sha256(JSON.stringify(proposal)), verdict: pass ? 'ACCEPTED' : 'REJECTED',
        evidence: source ? [{ knowledgeId: source.knowledgeId, anchor: source.anchor, hash: source.hash,
          sourceId: source.sourceId, sourceVersion: source.sourceVersion }] : [],
        textAnchor: start >= 0 ? { start, end, hash: sha256(text.slice(start, end)) } : null };
    })
  };
}

export function validateCreativeReview(report, artifact, pkg, taskId, policy) {
  const expected = reviewCreativeAdditions(artifact, pkg, taskId, policy);
  return !!expected && isDeepStrictEqual(report, expected) && expected.proposals.every(({ verdict }) => verdict === 'ACCEPTED');
}

export function authorContinuation(draft, pkg, blueprint, predecessor) {
  return {
    chapter: pkg.targetChapter, clock: pkg.storyTime, pov: pkg.scenePOV, sourceSnapshot: pkg.sourceSnapshot.id,
    snapshotRevision: pkg.sourceSnapshot.revision, predecessor,
    lastSceneState: { anchor: pkg.sceneAnchor, status: draft.draftStatus },
    remainingObjectives: draft.draftStatus === 'INCOMPLETE_DRAFT' ?
      (blueprint?.payload.mandatoryEvents ?? []).map(({ eventId }) => eventId) : [],
    emotionalState: 'UNSPECIFIED_BY_FIXTURE', transition: draft.draftStatus === 'INCOMPLETE_DRAFT' ? 'RESUME_INCOMPLETE' : 'NEW_PROPOSAL',
    usedFacts: draft.claims.map(({ evidenceId }) => evidenceId).filter(Boolean),
    continuity: { textHash: sha256(draft.text), pov: pkg.scenePOV }, nextScene: null
  };
}

export function validateContinuationInput(input, pkg) {
  const draft = input?.payload;
  const record = draft?.continuation;
  if (!record || typeof draft.text !== 'string' || record.chapter !== pkg.targetChapter || record.sourceSnapshot !== pkg.sourceSnapshot.id ||
      record.snapshotRevision !== pkg.sourceSnapshot.revision || record.pov !== draft.pov || record.pov !== pkg.scenePOV ||
      !Number.isFinite(record.clock) || !Number.isFinite(pkg.storyTime) || record.clock > pkg.storyTime ||
      record.continuity?.textHash !== sha256(draft.text) || record.continuity.pov !== draft.pov ||
      record.lastSceneState?.status !== draft.draftStatus || record.lastSceneState.anchor !== draft.sceneManifest?.at(-1)?.anchor ||
      !['NEW_PROPOSAL', 'RESUME_INCOMPLETE'].includes(record.transition) ||
      !Array.isArray(record.remainingObjectives) || !Array.isArray(record.usedFacts) || typeof record.emotionalState !== 'string' ||
      (record.predecessor !== null && (!record.predecessor?.id || !Number.isSafeInteger(record.predecessor.version) ||
        !/^[a-f0-9]{64}$/.test(record.predecessor.hash)))) {
    fail('AUTHOR_CONTINUATION_UNVERIFIED', 'Continuasi membutuhkan lineage, scene, POV dan snapshot terdahulu yang tervalidasi.');
  }
  for (const fact of record.usedFacts) {
    if (!pkg.retrievedSources.some(({ knowledgeId, scope }) => knowledgeId === fact &&
      !['AUDIT_ONLY', 'PLANNING_ONLY'].includes(scope))) {
      fail('AUTHOR_CONTINUATION_UNVERIFIED', 'Continuasi memakai fakta yang belum terotorisasi.');
    }
  }
}

export function authorizeAuthorRegion(input, anchor, findings) {
  if (anchor !== undefined) {
    if (!checkManuscriptAnchor(anchor, input)) fail('AUTHOR_REVISION_SCOPE', 'Anchor revisi Author tidak cocok dengan artifact.');
    return [anchor];
  }
  const found = findings.filter((item) => item.artifactId === input.id && checkManuscriptAnchor(item.targetAnchor, input))
    .map(({ targetAnchor }) => targetAnchor);
  if (findings.length && found.length !== findings.length) {
    fail('AUTHOR_REVISION_SCOPE', 'Temuan revisi harus terikat pada artifact masukan aktif.');
  }
  return found.length ? found : [{ start: 0, end: input.payload.text.length }];
}

export function verifyAuthorRevision(input, draft, regions, mode) {
  const text = input.payload.text;
  if (mode === 'CONTINUATION' && !draft.text.startsWith(text)) {
    fail('AUTHOR_CONTINUATION_REWRITE', 'Continuation tidak dapat mengganti bagian yang telah tersimpan.');
  }
  const protectedRegions = input.payload.protectedRegions ?? [];
  if (!regions && !protectedRegions.length) return;
  const diff = independentTextDiff(text, draft.text);
  if (!diff) fail('AUTHOR_REVISION_UNVERIFIED', 'Perubahan teks melampaui batas diff lokal.');
  if (regions && diff.changes.some((change) => !regions.some(({ start, end }) => change.start >= start && change.end <= end))) {
    fail('AUTHOR_REVISION_SCOPE', 'Perubahan Author berada di luar scope revisi.');
  }
  const mapped = protectedRegions.map(({ start, end, ...ref }) => {
    const verified = diff.mapRange(start, end);
    if (!verified || text.slice(start, end) !== draft.text.slice(verified.start, verified.end)) {
      fail('AUTHOR_PROTECTED_REGION', 'Konten terlindungi berubah atau tidak dapat dipetakan.');
    }
    return { ...ref, ...verified };
  });
  if (mapped.length) draft.protectedRegions = mapped;
}
