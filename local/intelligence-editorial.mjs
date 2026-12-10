import { isDeepStrictEqual } from 'node:util';
import { assertAgentPermission, IntelligenceError } from '../worker/agent-profiles.js';

const reject = (code, reason, status = 422) => { throw new IntelligenceError(code, reason, status); };
const changeTypes = ['CT-01', 'CT-02', 'CT-03', 'CT-04', 'CT-05', 'CT-06'];
const proposalKeys = ['baseId', 'baseHash', 'baseVersion', 'edits', 'claimedChangeType', 'pov', 'claims', 'delta', 'sceneOrder', 'canonProposals'];
const supportedClaimTypes = new Set(['OBJECTIVE', 'BELIEF', 'INFERENCE', 'DIALOGUE', 'METAPHOR', 'INTENTIONAL_LIE', 'CREATIVE']);

// Exact controlled pairs support deterministic simulation. Free-form semantic claims require review.
const syntheticEquivalences = [
  { before: 'Bagus memeriksa lentera.', after: 'Lentera itu diperiksa Bagus.', type: 'CT-02', source: 'card-n001#n001',
    hash: '0775c96409ad291d7ae4647b8397774b225e47b7601f87173d9493d01e6b8b1e' },
  { before: 'Angin menggoyang nyala lentera.', after: 'Nyala lentera bergoyang ketika angin berembus.',
    type: 'CT-03', source: 'card-n001#n001-scene-1', hash: '30d50f719c69e9f67fb3c8a47a3f0b2b89e362b924ed092c9b3b6759364e1008' }
];

export function applyEditorialPatch(artifact, patch, protectedRegions = []) {
  if (artifact.lifecycle !== 'PROPOSED' || artifact.hash !== patch.baseHash || artifact.id !== patch.baseId ||
      (patch.baseVersion !== undefined && artifact.version !== patch.baseVersion)) {
    reject('STALE_OR_PROTECTED_PATCH', 'Patch tidak mengacu pada draf dan versi yang dapat diubah.', 409);
  }
  if (!Array.isArray(patch.edits)) reject('EDITOR_PROPOSAL_INVALID', 'Patch memerlukan daftar edit.');
  let cursor = 0;
  let result = '';
  for (const edit of patch.edits) {
    if (!edit || !Number.isInteger(edit.start) || !Number.isInteger(edit.end) || edit.start < cursor || edit.end < edit.start ||
        edit.end > artifact.payload.text.length || typeof edit.text !== 'string' || protectedRegions.some((region) =>
          edit.start === edit.end ? edit.start >= region.start && edit.start < region.end : edit.start < region.end && edit.end > region.start)) {
      reject('EDITOR_PROTECTED_REGION', 'Patch menyentuh region yang dilindungi atau di luar scope.');
    }
    result += artifact.payload.text.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return result + artifact.payload.text.slice(cursor);
}

function textImpact(artifact, patch, pkg) {
  const changes = patch.edits.map(({ start, end, text }) => {
    const before = artifact.payload.text.slice(start, end);
    if (before === text) return null;
    // Horizontal spacing between prose tokens is safe for this adapter. Preserve leading
    // indentation, line boundaries, and separation between words.
    if (/^[ \t]+$/.test(before) && /^[ \t]+$/.test(text) && /\S/u.test(artifact.payload.text.slice(start - 1, start)) &&
        /\S/u.test(artifact.payload.text.slice(end, end + 1))) return { type: 'CT-01' };
    return syntheticEquivalences.find((pair) => pkg.sourceSnapshot?.kind === 'SYNTHETIC' && pair.before === before &&
      pair.after === text && pkg.retrievedSources.some((source) => source.knowledgeId === pair.source && source.hash === pair.hash)) ??
      { type: 'CT-05', requiresSemanticReview: true };
  }).filter(Boolean);
  return {
    type: changes.reduce((highest, entry) => !highest || entry.type > highest ? entry.type : highest, null),
    requiresSemanticReview: changes.some((entry) => entry.requiresSemanticReview),
    evidence: [...new Set(changes.map((entry) => entry.source).filter(Boolean))]
  };
}

function canonChanges(proposal, original, evidence) {
  if (proposal.canonProposals !== undefined && !Array.isArray(proposal.canonProposals)) {
    reject('EDITOR_PROPOSAL_INVALID', 'Usulan canon memerlukan daftar perubahan dengan bukti.');
  }
  const lockedFacts = new Map(evidence.filter((source) => source.authorityStatus === 'LOCKED_CANON' &&
    ['canon', 'timeline', 'character'].includes(source.domain) && source.fact?.key)
    .map((source) => [source.fact.key, source]));
  const explicit = proposal.canonProposals ?? [];
  for (const item of explicit) {
    const source = lockedFacts.get(item?.factKey);
    if (!source || source.knowledgeId !== item.evidenceId || !Object.hasOwn(item, 'value') ||
        isDeepStrictEqual(source.fact.value, item.value)) {
      reject('EDITOR_CANON_EVIDENCE_INVALID', 'Usulan canon memerlukan perubahan nyata dan bukti locked canon terotorisasi.');
    }
  }
  const changedLocked = (proposal.claims ?? []).filter((claim) => claim.type === 'OBJECTIVE' && lockedFacts.has(claim.factKey) &&
    !isDeepStrictEqual(lockedFacts.get(claim.factKey).fact.value, claim.value) &&
    !original.claims?.some((prior) => isDeepStrictEqual(prior, claim)));
  return [...explicit, ...changedLocked].map(({ factKey, value }) => ({ factKey, value,
    currentValue: lockedFacts.get(factKey).fact.value, evidenceId: lockedFacts.get(factKey).knowledgeId }));
}

export function validateDirectorStructure(artifact, sceneOrder, blueprint, scope) {
  assertAgentPermission('AGT-01', 'PLAN');
  const scenes = artifact.payload.sceneManifest ?? [];
  if (scope !== 'CHAPTER' || blueprint?.kind !== 'CHAPTER_BLUEPRINT' ||
      blueprint.workflow_id !== artifact.workflow_id || !Array.isArray(sceneOrder) ||
      !scenes.every(({ anchor }) => typeof anchor === 'string' && /^[\w.-]+$/.test(anchor)) ||
      sceneOrder.length !== scenes.length || new Set(sceneOrder).size !== scenes.length ||
      !sceneOrder.every((id) => scenes.some((scene) => scene.anchor === id))) {
    reject('DIRECTOR_STRUCTURE_REQUIRED', 'Director memerlukan chapter scope, blueprint, dan susunan scene yang sah.');
  }
  const byAnchor = new Map(scenes.map((scene) => [scene.anchor, scene]));
  const ordered = sceneOrder.map((id) => byAnchor.get(id));
  const assignments = new Map((blueprint.payload.scenes ?? []).map(({ anchor, timeline }) => [anchor, timeline?.story]));
  const time = ordered.map(({ anchor }) => assignments.get(anchor));
  if (time.some((value) => !Number.isFinite(value)) || time.some((value, i) => i > 0 && value < time[i - 1])) {
    reject('DIRECTOR_STRUCTURE_REQUIRED', 'Susunan bertentangan dengan kronologi blueprint atau belum terverifikasi.');
  }
  if (isDeepStrictEqual(scenes, ordered)) return { scenes, text: artifact.payload.text, authority: null };

  const text = artifact.payload.text;
  const headings = [...text.matchAll(/^#{2,6} [^\n]+ \{#([\w.-]+)\}[ \t]*$/gm)];
  if (headings.length !== scenes.length || headings.some((match, i) => match[1] !== scenes[i].anchor)) {
    reject('DIRECTOR_STRUCTURE_REQUIRED', 'Anchor teks harus cocok dengan seluruh scene sebelum penyusunan ulang.');
  }
  const start = headings[0].index;
  if ((artifact.payload.protectedRegions ?? []).some((range) => range.end > start)) {
    reject('EDITOR_PROTECTED_REGION', 'Restrukturisasi menyentuh region terlindungi.');
  }
  const blocks = new Map(headings.map((match, i) => [match[1], text.slice(match.index, headings[i + 1]?.index).trimEnd()]));
  return { scenes: ordered, text: text.slice(0, start) + sceneOrder.map((id) => blocks.get(id)).join('\n\n'),
    authority: { verifiedBy: 'AGT-01', operation: 'PLAN', blueprintId: blueprint.id, blueprintHash: blueprint.hash, artifactId: artifact.id } };
}

function rebindProtectedRegions(regions, edits) {
  return regions.map((region) => {
    const shift = edits.filter((edit) => edit.end <= region.start)
      .reduce((total, { start, end, text }) => total + text.length - (end - start), 0);
    return { ...region, start: region.start + shift, end: region.end + shift };
  });
}

export function evaluateEditorialProposal(artifact, pkg, proposal, { scope, blueprint = null } = {}) {
  assertAgentPermission('AGT-04', 'EDIT_DRAFT');
  const original = artifact.payload;
  if (!proposal || typeof proposal !== 'object' || Array.isArray(proposal) ||
      Object.keys(proposal).some((key) => !proposalKeys.includes(key)) ||
      !Number.isInteger(proposal.baseVersion) ||
      proposal.claimedChangeType != null && !changeTypes.includes(proposal.claimedChangeType) ||
      Object.hasOwn(proposal, 'pov') && (typeof proposal.pov !== 'string' || !proposal.pov || proposal.pov.length > 120) ||
      Object.hasOwn(proposal, 'claims') && (!Array.isArray(proposal.claims) || proposal.claims.some((claim) =>
        !supportedClaimTypes.has(claim?.type) || typeof claim.evidenceId !== 'string')) ||
      Object.hasOwn(proposal, 'delta') && (!proposal.delta || typeof proposal.delta !== 'object' ||
        Object.keys(proposal.delta).some((key) => !['field', 'value', 'scope', 'chapter'].includes(key)) ||
        proposal.delta.scope !== 'PROPOSED_NARRATIVE' || proposal.delta.chapter !== pkg.targetChapter)) {
    reject('EDITOR_PROPOSAL_INVALID', 'Kontrak usulan editorial tidak valid.');
  }
  const patch = { baseId: proposal.baseId, baseHash: proposal.baseHash, baseVersion: proposal.baseVersion, edits: proposal.edits };
  const text = applyEditorialPatch(artifact, patch, original.protectedRegions ?? []);
  const rawImpact = textImpact(artifact, patch, pkg);
  const canon = canonChanges(proposal, original, pkg.retrievedSources);
  const changed = (key) => Object.hasOwn(proposal, key) && !isDeepStrictEqual(original[key], proposal[key]);
  const material = changed('pov') || changed('claims') || changed('delta') || rawImpact.type === 'CT-05';
  if (['pov', 'claims', 'delta'].some((key) => changed(key) && original.protectedFields?.includes(key))) {
    reject('EDITOR_PROTECTED_REGION', 'Perubahan POV, klaim atau state dapat memengaruhi region terlindungi.');
  }
  const structural = proposal.sceneOrder !== undefined && !isDeepStrictEqual(proposal.sceneOrder, (original.sceneManifest ?? []).map(({ anchor }) => anchor));
  const type = canon.length ? 'CT-06' : material ? 'CT-05' : structural ? 'CT-04' : rawImpact.type;
  const status = proposal.claimedChangeType && proposal.claimedChangeType !== type ? 'RECLASSIFIED_BY_RUNTIME' : 'RUNTIME_CLASSIFIED';
  let reason = null;
  if (canon.length) reason = 'OWNER_CANON_DECISION_REQUIRED';
  else if (structural && scope !== 'CHAPTER' || material && !['CHAPTER', 'SCENE'].includes(scope)) reason = 'EDITORIAL_SCOPE_AUTHORIZATION_REQUIRED';
  else if (rawImpact.requiresSemanticReview) reason = 'SEMANTIC_REVIEW_REQUIRED';

  let structure = null;
  if (structural && !reason) {
    if (patch.edits.length || material) reject('EDITOR_PROPOSAL_INVALID', 'Restrukturisasi multipart memerlukan usulan terpisah.');
    structure = validateDirectorStructure(artifact, proposal.sceneOrder, blueprint, scope);
  }
  const draft = reason || !type ? null : {
    ...original, text: structure?.text ?? text, sceneManifest: structure?.scenes ?? original.sceneManifest,
    protectedRegions: rebindProtectedRegions(original.protectedRegions ?? [], patch.edits),
    ...(changed('pov') ? { pov: proposal.pov } : {}), ...(changed('claims') ? { claims: proposal.claims } : {}),
    ...(changed('delta') ? { delta: proposal.delta } : {})
  };
  return {
    patch: { ...patch, changeType: type, ...(structure ? { sceneOrder: proposal.sceneOrder } : {}),
      metadataChanges: Object.fromEntries(['pov', 'claims', 'delta'].filter(changed)
        .map((key) => [key, { before: original[key], after: proposal[key] }])) },
    material: type === 'CT-05', classification: status, claimedChangeType: proposal.claimedChangeType ?? null,
    judgment: reason ? 'ESCALATE' : draft ? 'PATCH_PROPOSED' : 'NO_CHANGE_REQUIRED',
    reason, draft, canonProposals: canon, directorValidation: structure?.authority ?? null,
    semanticEvidence: rawImpact.evidence,
    dictionRules: pkg.styleRequirements.filter((rule) => rule.knowledge_type === 'DICTION_RULE')
      .map((rule) => ({ id: rule.knowledge_id, source: rule.source_id, anchor: rule.source_anchor })),
    checks: ['protected-regions', 'patch-base', 'actual-change', 'scope', 'canon-authority'],
    editorialQualities: 'DEFERRED_REAL_MODEL_EVALUATION'
  };
}

export function editorialReview(artifact, pkg, variant, round, options = {}) {
  const original = artifact.payload;
  const start = original.protectedRegions?.at(-1)?.end ?? 0;
  const edits = options.mode === 'DEVELOPMENTAL_REVIEW' || options.mode === 'STRUCTURAL_EDIT' || options.resolutionPov ? [] :
    [...original.text.slice(start).matchAll(/[ \t]{2,}/g)]
    .filter((match) => /\S/u.test(original.text.slice(start + match.index - 1, start + match.index)) &&
      /\S/u.test(original.text.slice(start + match.index + match[0].length, start + match.index + match[0].length + 1)))
    .map((match) => ({ start: match.index + start, end: match.index + start + match[0].length, text: ' ' }))
    .filter((edit) => !options.regions || options.regions.some((region) => edit.start >= region.start && edit.end <= region.end));
  const regression = variant === 'EDITOR_REGRESSION' && round === 0;
  // The synthetic negative case exercises the same classification and Guardian gate.
  const fixture = { baseId: artifact.id, baseHash: artifact.hash, baseVersion: artifact.version, edits,
    ...(options.resolutionPov ? { pov: options.resolutionPov } : regression ? { pov: 'lina' } : {}) };
  return evaluateEditorialProposal(artifact, pkg, options.proposal === undefined ? fixture : options.proposal, options);
}
