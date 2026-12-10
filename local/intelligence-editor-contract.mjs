import { freezeRecord, IntelligenceError } from '../worker/agent-profiles.js';
import { sha256 } from './intelligence-store.mjs';
import { checkManuscriptAnchor, manuscriptAnchor } from './intelligence-guardian.mjs';
import { calculateCoverage, coverageBinding } from './intelligence-audit-coverage.mjs';

export const EDITOR_MODES = freezeRecord({
  DEVELOPMENTAL_REVIEW: { scope: ['CHAPTER'], levels: ['Developmental'], changes: [], output: 'EDITORIAL_RECOMMENDATIONS' },
  STRUCTURAL_EDIT: { scope: ['CHAPTER'], levels: ['Structural'], changes: ['CT-04', 'CT-06'], output: 'REVISION_PATCH' },
  SCENE_REFINEMENT: { scope: ['SCENE'], levels: ['Scene', 'Paragraph'], changes: ['CT-01', 'CT-02', 'CT-03', 'CT-05', 'CT-06'], output: 'REVISION_PATCH' },
  LINE_EDIT: { scope: ['LOCAL', 'SCENE', 'CHAPTER'], levels: ['Line'], changes: ['CT-01', 'CT-02'], output: 'REVISION_PATCH' },
  COPY_EDIT: { scope: ['LOCAL', 'SCENE', 'CHAPTER'], levels: ['Copy'], changes: ['CT-01', 'CT-02'], output: 'REVISION_PATCH' },
  PROOFREAD: { scope: ['LOCAL', 'SCENE', 'CHAPTER'], levels: ['Proofreading'], changes: ['CT-01'], output: 'REVISION_PATCH' },
  TARGETED_REVISION: { scope: ['LOCAL', 'SCENE', 'CHAPTER'], levels: ['Line', 'Scene'], changes: ['CT-01', 'CT-02', 'CT-03', 'CT-05', 'CT-06'], output: 'REVISION_PATCH', findingsRequired: true },
  FULL_EDITORIAL_PASS: { scope: ['CHAPTER'], levels: ['Developmental', 'Structural', 'Scene', 'Paragraph', 'Line', 'Copy', 'Proofreading'],
    changes: ['CT-01', 'CT-02', 'CT-03', 'CT-04', 'CT-05', 'CT-06'], output: 'REVISION_PATCH' }
});
const invalid = (code, message) => { throw new IntelligenceError(code, message, 422); };
const validBounds = (item, text) => Number.isSafeInteger(item?.start) && Number.isSafeInteger(item.end) &&
  item.start >= 0 && item.start < item.end && item.end <= text.length;
const evidenceScope = (ref) => ref && !['AUDIT_ONLY', 'FIRST_LIFE', 'CHARACTER_KNOWN', 'UNKNOWN'].includes(ref.scope);
const editableKinds = ['MANUSCRIPT_DRAFT', 'REVISED_MANUSCRIPT'];

export function bindDraftCompleteness(draft, { chapter, snapshot, extent, sceneAnchor }) {
  const textHash = sha256(draft.text);
  return {
    ...draft,
    completeness: { chapter, sourceSnapshot: { id: snapshot.id, revision: snapshot.revision }, extent, textHash, sceneAnchor,
      status: draft.draftStatus === 'INCOMPLETE_DRAFT' ? 'TRUNCATED' : 'COMPLETE', provenance: 'RUNTIME_SIMULATION' }
  };
}

export function prepareEditorialInput(artifact, pkg, task, blueprint, scopeAnchor) {
  const config = EDITOR_MODES[task.contract.operation];
  if (!config) invalid('EDITOR_MODE_INVALID', 'Mode Editor tidak tersedia.');
  const scope = task.contract.scope;
  if (!config.scope.includes(scope)) invalid('EDITOR_SCOPE_INVALID', 'Cakupan tidak diizinkan untuk mode Editor.');
  const draft = artifact?.payload;
  const evidence = draft?.completeness;
  if (!artifact || !editableKinds.includes(artifact.kind) || artifact.lifecycle !== 'PROPOSED' ||
      !Number.isSafeInteger(artifact.version) || artifact.version < 1 || !/^[0-9a-f]{64}$/.test(artifact.hash) ||
      typeof draft?.text !== 'string' || artifact.hash !== sha256(JSON.stringify(draft)) || !draft.text.trim() || evidence?.textHash !== sha256(draft.text) ||
      draft.sourceSnapshot?.id !== pkg.sourceSnapshot.id || draft.sourceSnapshot?.revision !== pkg.sourceSnapshot.revision ||
      evidence.sourceSnapshot?.id !== pkg.sourceSnapshot.id || evidence.sourceSnapshot.revision !== pkg.sourceSnapshot.revision ||
      evidence.chapter !== pkg.targetChapter) invalid('EDITOR_ARTIFACT_INTEGRITY', 'Draf atau ikatan artifact tidak valid.');
  if (evidence.status !== 'COMPLETE' || draft.draftStatus === 'INCOMPLETE_DRAFT' ||
      !['CHAPTER', 'SCENE', 'LOCAL'].includes(evidence.extent) ||
      !['FIXTURE_COMPLETE', 'COMPLETE'].includes(draft.draftStatus) ||
      draft.draftStatus === 'FIXTURE_COMPLETE' && (pkg.sourceSnapshot.kind !== 'SYNTHETIC' || evidence.provenance !== 'RUNTIME_SIMULATION') ||
      scope === 'CHAPTER' && evidence.extent !== 'CHAPTER' ||
      scope === 'SCENE' && evidence.extent === 'LOCAL') {
    invalid('EDITOR_INCOMPLETE_ARTIFACT', 'Kelengkapan draf tidak memenuhi scope Editor.');
  }
  const makeRegion = (id, start, end) => ({ id, ...manuscriptAnchor(artifact, start, end) });
  const manifest = draft.sceneManifest ?? [];
  if (!Array.isArray(manifest) || (draft.protectedRegions ?? []).some((region, index, all) =>
    !validBounds(region, draft.text) || index > 0 && region.start < all[index - 1].end ||
    region.hash !== undefined && !checkManuscriptAnchor(region, artifact))) {
    invalid('EDITOR_ARTIFACT_INTEGRITY', 'Definisi region atau daftar adegan tidak dapat diverifikasi.');
  }
  if (scope !== 'LOCAL' && (!blueprint || blueprint.kind !== 'CHAPTER_BLUEPRINT' ||
      blueprint.workflow_id !== artifact.workflow_id || blueprint.payload.sourceSnapshot?.id !== pkg.sourceSnapshot.id ||
      blueprint.payload.sourceSnapshot?.revision !== pkg.sourceSnapshot.revision ||
      !manifest.length || new Set(manifest.map(({ anchor }) => anchor)).size !== manifest.length ||
      manifest.some((scene, index) => !scene.complete || !validBounds(scene, draft.text) ||
        index > 0 && scene.start < manifest[index - 1].end ||
        !blueprint.payload.scenes.some(({ anchor }) => anchor === scene.anchor)) ||
      scope === 'CHAPTER' && (blueprint.payload.scenes.some(({ anchor }) => !manifest.some((scene) => scene.anchor === anchor)) ||
        manifest[0].start !== 0 || manifest.at(-1).end !== draft.text.length ||
        manifest.some((scene, index) => index > 0 && scene.start !== manifest[index - 1].end)))) {
    invalid('EDITOR_SCENE_MANIFEST_INVALID', 'Daftar adegan tidak konsisten dengan blueprint atau konten.');
  }
  let regions;
  if (scope === 'SCENE') {
    const scene = manifest.find(({ anchor }) => anchor === pkg.sceneAnchor);
    if (!scene || (evidence.extent === 'SCENE' && evidence.sceneAnchor !== scene.anchor)) invalid('EDITOR_SCENE_MANIFEST_INVALID', 'Adegan yang diminta tidak lengkap.');
    regions = [makeRegion(scene.anchor, scene.start, scene.end)];
  } else if (scope === 'CHAPTER') {
    regions = manifest.map((scene) => makeRegion(scene.anchor ?? 'chapter', scene.start, scene.end));
  } else if (scopeAnchor || evidence.extent === 'LOCAL') {
    const anchor = scopeAnchor ?? manuscriptAnchor(artifact);
    if (!checkManuscriptAnchor(anchor, artifact)) invalid('EDITOR_SCOPE_INVALID', 'Anchor edit lokal tidak cocok dengan draf.');
    regions = [makeRegion('local', anchor.start, anchor.end)];
  } else invalid('EDITOR_SCOPE_INVALID', 'Draf bab memerlukan anchor edit lokal yang terverifikasi.');
  if (pkg.validationStatus !== undefined && pkg.validationStatus !== 'PASS' || pkg.validationFindings?.some(({ id, status }) => id === 'CVG-09' && status === 'FAIL')) {
    invalid('EDITOR_CONTEXT_REQUIRED', 'Konteks gaya dan diksi belum valid.');
  }
  return { mode: task.contract.operation, config, scope, regions, blueprintId: blueprint?.id ?? null,
    blueprintHash: blueprint?.hash ?? null, protectedRegions: draft.protectedRegions ?? [],
    boundary: { artifactId: artifact.id, artifactVersion: artifact.version, artifactHash: artifact.hash } };
}

export function editorialFindingHandoff({ mode, regions }, artifact, references, pkg) {
  const authorized = new Map(pkg.retrievedSources.filter(evidenceScope).map((ref) => [ref.knowledgeId, ref]));
  if (EDITOR_MODES[mode].findingsRequired && !references.length) invalid('EDITOR_FINDING_REQUIRED', 'Targeted Revision memerlukan temuan yang ditugaskan.');
  return references.map((finding) => {
    if (finding?.agentId !== 'AGT-03' || !['CONFIRMED', 'REVISION_REQUESTED'].includes(finding.status) ||
        finding.artifactId !== artifact.id || finding.artifactVersion !== artifact.version || finding.artifactHash !== artifact.hash ||
        finding.sourceSnapshot?.id !== pkg.sourceSnapshot.id || finding.sourceSnapshot.revision !== pkg.sourceSnapshot.revision ||
        !checkManuscriptAnchor(finding.targetAnchor, artifact)) invalid('EDITOR_FINDING_BINDING_INVALID', 'Temuan, artifact, atau snapshot berbeda.');
    if (!regions.some(({ start, end }) => finding.targetAnchor.start >= start && finding.targetAnchor.end <= end)) {
      invalid('EDITOR_FINDING_SCOPE_INVALID', 'Anchor temuan di luar cakupan Editor.');
    }
    const evidence = finding.evidenceReferences.filter((ref) => ref.verifiedByRuntime &&
      authorized.get(ref.evidenceId)?.hash === ref.contentHash).map((ref) => ({
      evidenceId: ref.evidenceId, sourceId: ref.sourceId, sourceVersion: ref.sourceVersion,
      sourceAnchor: ref.sourceAnchor, contentHash: ref.contentHash
    }));
    if (!evidence.length) invalid('EDITOR_FINDING_EVIDENCE_REQUIRED', 'Temuan tidak memiliki bukti yang dapat diterima Editor.');
    const expectedPov = pkg.scenePOV;
    const route = finding.code === 'POV_REGRESSION' && expectedPov && !artifact.payload.protectedFields?.includes('pov') &&
      ['TARGETED_REVISION', 'SCENE_REFINEMENT', 'FULL_EDITORIAL_PASS'].includes(mode) ? 'EDITOR_THEN_GUARDIAN' : 'DIRECTOR_TO_AUTHOR';
    return { id: finding.id, status: finding.status, severity: finding.severity, artifactId: artifact.id, artifactVersion: artifact.version,
      targetAnchor: finding.targetAnchor, evidence, resolutionConstraints: ['Apply only the validated context assignment at the authorized anchor.'],
      scope: regions.map(({ id }) => id), route, ...(route === 'EDITOR_THEN_GUARDIAN' ? { expectedPov } : {}) };
  });
}

export function enforceEditorialMode(edit, input) {
  const type = edit.patch?.changeType;
  if (edit.judgment === 'ESCALATE' && (type === 'CT-06' || edit.reason === 'EDITORIAL_SCOPE_AUTHORIZATION_REQUIRED')) return edit;
  if (type && !input.config.changes.includes(type)) invalid('EDITOR_MODE_CHANGE_FORBIDDEN', 'Dampak perubahan melampaui mode Editor.');
  if ((edit.patch?.edits ?? []).some((change) => !input.regions.some(({ start, end }) =>
    change.start >= start && change.end <= end && change.start < end))) invalid('EDITOR_PATCH_OUTSIDE_SCOPE', 'Patch melampaui region yang ditugaskan.');
  if (input.mode === 'DEVELOPMENTAL_REVIEW') return { ...edit, patch: null, draft: null, judgment: 'RECOMMENDATIONS_ONLY',
    recommendations: ['Review chapter objective, character agency and scene order against the blueprint.'] };
  return edit;
}

export function editorialCoverage({ artifact, pkg, task, policy, input, edit, assigned, observations }) {
  const binding = coverageBinding(artifact, pkg, task, policy, { mode: input.mode, scope: input.scope, regions: input.regions,
    blueprintId: input.blueprintId, blueprintHash: input.blueprintHash });
  const required = [];
  const unit = (id, kind, verified, evidenceRefs) => required.push({ id, kind, verified, evidenceRefs });
  const edited = (edit.patch?.edits ?? []).filter(({ start, end, text }) => artifact.payload.text.slice(start, end) !== text);
  const isModified = (region) => edited.some(({ start, end }) => start >= region.start && end <= region.end) ||
    !!edit.directorValidation || !!edit.material && input.regions.length === 1;
  const checked = ['NO_CHANGE_REQUIRED', 'PATCH_PROPOSED', 'RECOMMENDATIONS_ONLY'].includes(edit.judgment);
  for (const region of input.regions) {
    unit('REGION:' + region.id, 'REGION', checked && checkManuscriptAnchor(region, artifact), [artifact.id, region.hash]);
    const localOperations = edit.checks?.includes('actual-change') && edit.checks.includes('scope');
    const levelEvidence = {
      Developmental: !!input.blueprintId && !!pkg.chapterInstructions.length,
      Structural: !!input.blueprintId && (edit.patch?.changeType !== 'CT-04' || !!edit.directorValidation),
      Scene: checkManuscriptAnchor(region, artifact) && !!input.blueprintId,
      Paragraph: checkManuscriptAnchor(region, artifact) && /\S/u.test(artifact.payload.text.slice(region.start, region.end)),
      Line: localOperations, Copy: localOperations, Proofreading: localOperations
    };
    for (const level of input.config.levels) {
      unit('LEVEL:' + level + ':' + region.id, 'LEVEL', checked && levelEvidence[level], [artifact.id, region.hash]);
    }
  }
  for (const id of pkg.styleRequirements.filter((item) => item.knowledge_type === 'DICTION_RULE').map((item) => item.knowledge_id)) {
    unit('DICTION:' + id, 'DICTION', checked && edit.dictionRules?.some((rule) => rule.id === id), [id]);
  }
  if (pkg.validationFindings.some(({ id, status }) => id === 'CVG-09' && status === 'PASS') &&
      !required.some(({ kind }) => kind === 'DICTION')) unit('DICTION:required', 'DICTION', false, ['CVG-09']);
  for (const finding of assigned) unit('FINDING:' + finding.id, 'FINDING', checked &&
    edit.handledFindings?.includes(finding.id), [finding.id, artifact.id]);
  for (const [i, region] of input.protectedRegions.entries()) unit('PROTECTION:' + i, 'PROTECTION', checked &&
    validBounds(region, artifact.payload.text), [artifact.id]);
  unit('SEMANTIC_PRESERVATION', 'CHECK', checked, [artifact.id]);
  unit('PATCH_REGRESSION', 'CHECK', checked, [artifact.id]);
  const coverage = calculateCoverage(binding, required, observations);
  const inspected = input.regions.filter(({ id }) => coverage.verified.includes('REGION:' + id));
  return { ...coverage, requiredRegions: input.regions.map(({ id }) => id), inspectedRegions: inspected.map(({ id }) => id),
    modifiedRegions: inspected.filter(isModified).map(({ id }) => id),
    unmodifiedInspectedRegions: inspected.filter((region) => !isModified(region)).map(({ id }) => id),
    uninspectedRegions: input.regions.filter((region) => !inspected.includes(region)).map(({ id }) => id),
    semanticAssessment: 'DEFERRED_REAL_MODEL_EVALUATION' };
}
