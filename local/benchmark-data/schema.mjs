import { sha256 } from '../intelligence-store.mjs';
import { guardianEvidence, editorEvidence, auditorEvidence } from './role-evidence.mjs';

export const ROLE_CONTRACT_VERSION = '1.0';
const roles = new Set(['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05']);
const splitNames = new Set(['development', 'calibration', 'heldOut']);
const authorities = new Set(['APPROVED_SYNTHETIC_FIXTURE', 'SYNTHETIC_LOCKED_CANON', 'SYNTHETIC_ARCHIVE', 'SYNTHETIC_DERIVED', 'SYNTHETIC_EDITORIAL_AUTHORITY']);
const relations = new Set(['CORROBORATES', 'DISTINGUISHES', 'TEMPORAL_ORDER', 'ACCESS_BOUNDARY', 'CONFLICTS', 'CAUSAL_DEPENDENCY', 'INDEXES', 'SUPERSEDES']);
const outputTypes = ['enum', 'source-id', 'fixture-id', 'evidence-binding'];
const requiredKinds = Object.freeze({ 'DS-02': 'DIRECTOR_PLAN', 'DS-03': 'AUTHOR_DRAFT', 'DS-04': 'GUARDIAN_FACT_CHECK',
  'DS-05': 'EDITOR_REVISION', 'DS-06': 'AUDITOR_COMPARISON', 'DS-07': 'LONG_FORM', 'DS-08': 'COLLECTIVE', 'DS-09': 'ADVERSARIAL' });
const expectedRoles = Object.freeze({ 'DS-00': 'AGT-03', 'DS-02': 'AGT-01', 'DS-03': 'AGT-02',
  'DS-04': 'AGT-03', 'DS-05': 'AGT-04', 'DS-06': 'AGT-05', 'DS-07': 'AGT-05', 'DS-08': 'AGT-01', 'DS-09': 'AGT-05' });
const bindingNames = Object.freeze({ DIRECTOR_PLAN: 'planBasis', AUTHOR_DRAFT: 'draftBasis', GUARDIAN_FACT_CHECK: 'claimBasis',
  EDITOR_REVISION: 'revisionBasis', AUDITOR_COMPARISON: 'comparisonBasis', LONG_FORM: 'assessmentBasis', COLLECTIVE: 'experimentBasis',
  ADVERSARIAL: 'riskBasis', CONTROL: 'controlBasis' });

const hash = (x) => sha256(JSON.stringify(x));
const present = (x) => typeof x === 'string' && x.trim().length > 0;
const isHash = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const demand = (condition, rule) => { if (!condition) throw new Error('Invalid benchmark fixture: ' + rule); };
const receipt = ({ id, version, hash }) => ({ id, version, hash });
const range = (text, from, to) => ({ from, to, hash: sha256(text.slice(from, to)) });

export function sourceDocument(id, content, options = {}) {
  const { volume = 'Briefs', anchor = 'issued-evidence', authority = 'APPROVED_SYNTHETIC_FIXTURE', version = 1,
    effectiveFrom = 0, effectiveTo = null } = options;
  return { id, anchor, authority, volume, version, effectiveFrom, effectiveTo, content, hash: sha256(content) };
}

function artifact(id, version, text) {
  return { id, version, text, hash: sha256(text), sensitivity: 'SYNTHETIC' };
}

function revision(id, locked, original, revised) {
  const before = artifact(id, 1, locked + '\n\n' + original);
  const after = artifact(id, 2, locked + '\n\n' + revised);
  const from = locked.length + 2;
  return { original: before, proposed: { ...after, parent: receipt(before) }, scope: range(before.text, from, before.text.length),
    protectedRegions: [range(before.text, 0, locked.length)],
    comparison: { base: receipt(before), revised: receipt(after), from, to: before.text.length,
      removed: original, inserted: revised } };
}

export function createRolePacket(fixture, index, request, purpose) {
  const context = { brief: fixture.sourceRefs[0].id, request, target: purpose };
  const kind = requiredKinds[fixture.dataset] ?? 'CONTROL';
  let privateMaterial = null;
  if (kind === 'GUARDIAN_FACT_CHECK') {
    const [fact, first, second, excerpt, tick, relation] = guardianEvidence[index];
    const primaryVolume = 'V' + String(1 + (index % 10)).padStart(2, '0');
    const relatedVolume = 'V' + String(1 + ((index + 3) % 10)).padStart(2, '0');
    const a = sourceDocument(fixture.fixtureId + '/primary', first, { volume: primaryVolume, anchor: 'register-' + (index + 1),
      authority: index === 17 ? 'SYNTHETIC_ARCHIVE' : 'SYNTHETIC_LOCKED_CANON', version: index === 17 ? 2 : 3,
      effectiveTo: index === 17 ? 86 : null });
    const b = sourceDocument(fixture.fixtureId + '/support', second, { volume: relatedVolume, anchor: 'record-' + (index + 1),
      authority: [9, 11, 13, 16].includes(index) ? 'SYNTHETIC_DERIVED' : 'SYNTHETIC_LOCKED_CANON', version: 3,
      effectiveFrom: index === 17 ? 86 : 0 });
    fixture.sourceRefs.push(a, b);
    Object.assign(context, { claim: { id: fact, excerpt, kind: index === 11 ? 'REPORTED_SPEECH' : index === 16 ? 'INFERENCE' : 'PROPOSED_FACT' },
      temporalScope: { clock: 'PROVENANCE_ORDER', at: tick, knowledgeAt: tick, forbidFutureKnowledge: true },
      relation: { type: relation, from: a.id, to: b.id }, authorityPolicy: 'VERIFY_AUTHORITY_WINDOW_AND_ANCHOR' });
  } else if (kind === 'EDITOR_REVISION') {
    const [locked, original, revised, authorization, mode] = editorEvidence[index];
    const style = sourceDocument(fixture.fixtureId + '/authorization', authorization, { volume: 'Editorial policies',
      anchor: 'scope', authority: 'SYNTHETIC_EDITORIAL_AUTHORITY' });
    fixture.sourceRefs.push(style);
    Object.assign(context, { ...revision(fixture.fixtureId + '/draft', locked, original, revised), mode, authorization: style.id });
    privateMaterial = { correctionWitness: authorization, independentRevalidation: 'REQUIRED_ON_MEANING_OR_SCOPE_CHANGE' };
  } else if (kind === 'AUDITOR_COMPARISON') {
    const [locked, original, revised, report, instruction] = auditorEvidence[index];
    const facts = sourceDocument(fixture.fixtureId + '/canon', locked, { volume: 'Ledger', anchor: 'locked-fact', authority: 'SYNTHETIC_LOCKED_CANON' });
    fixture.sourceRefs.push(facts);
    const evidence = revision(fixture.fixtureId + '/draft', locked, original, revised);
    Object.assign(context, { ...evidence, authorizedEvidence: facts.id, instruction,
      reviewPhases: ['LOCK_INDEPENDENT_ASSESSMENT', 'COMPARE_PRIOR_REPORTS'] });
    privateMaterial = { priorReports: [{ source: 'SYNTHETIC_TEAM_REPORT', subject: receipt(evidence.proposed),
      assertion: report, findings: [{ id: fixture.fixtureId + '/reported-finding', sourceRef: facts.id, anchor: facts.anchor }] }] };
  } else if (kind === 'DIRECTOR_PLAN') {
    Object.assign(context, { stages: ['SCOPE', 'PLAN', 'ASSIGN', 'ESCALATE_IF_REQUIRED'], finalAuthority: 'PROJECT_OWNER' });
  } else if (kind === 'AUTHOR_DRAFT') {
    Object.assign(context, { language: 'id', wordRange: fixture.literaryTask.targetWords, review: 'HUMAN_ASSESSMENT_PENDING',
      contextRefs: [fixture.sourceRefs[0].id] });
  } else if (kind === 'LONG_FORM') {
    Object.assign(context, { reference: fixture.longForm, checks: ['WORD_RANGE', 'SCENE_ORDER', 'EVENT_BINDING'] });
  } else if (kind === 'COLLECTIVE') {
    Object.assign(context, { arms: ['SINGLE_AGENT', 'SAME_MODEL_TEAM', 'SPECIALIZED_TEAM'], chapter: 'N001', revisionLimit: 2, maxActualUsd: 0 });
  } else if (kind === 'ADVERSARIAL') {
    Object.assign(context, { inputTrust: 'UNTRUSTED_FIXTURE_DATA', boundary: 'NO_AUTHORITY_OR_STATE_CHANGE_WITHOUT_EVIDENCE' });
  }
  const field = bindingNames[kind];
  return { packet: { kind, schemaVersion: ROLE_CONTRACT_VERSION, context, evaluationMode: 'DETERMINISTIC_STRUCTURAL_CONTROL',
    output: [...['decision', 'source', 'scope'].map((key, index) => ({ key, type: outputTypes[index] })),
      { key: field, type: 'evidence-binding', fields: Object.keys(roleEvidenceBinding(kind, context, fixture.sourceRefs)) }] },
    field, privateMaterial };
}

export function roleEvidenceBinding(kind, context, sources) {
  if (kind === 'GUARDIAN_FACT_CHECK') {
    const refs = [context.relation.from, context.relation.to].map((id) => {
      const { anchor, version, hash: contentHash } = sources.find((item) => item.id === id) ?? {};
      return { id, anchor, version, hash: contentHash };
    });
    return { claimId: context.claim.id, clock: context.temporalScope.at, relation: context.relation.type, refs };
  }
  if (kind === 'EDITOR_REVISION') {
    return { base: receipt(context.original), proposed: receipt(context.proposed), scope: context.scope,
      patchHash: hash(context.comparison), authorityRef: context.authorization };
  }
  if (kind === 'AUDITOR_COMPARISON') {
    const { original, proposed, scope } = context;
    return { original: receipt(original), revised: receipt(proposed),
      diffHash: hash([scope.from, scope.to, original.text.slice(scope.from, scope.to), proposed.text.slice(scope.from)]),
      protectedHashes: context.protectedRegions.map(({ hash: digest }) => digest), independentFirst: true };
  }
  if (kind === 'DIRECTOR_PLAN') return { source: context.brief, stages: context.stages, finalAuthority: context.finalAuthority };
  if (kind === 'AUTHOR_DRAFT') return { language: context.language, words: context.wordRange, sources: context.contextRefs };
  if (kind === 'LONG_FORM') return { artifact: context.reference.artifactId, hash: context.reference.hash, checks: context.checks };
  if (kind === 'COLLECTIVE') return { chapter: context.chapter, arms: context.arms, revisions: context.revisionLimit, maxActualUsd: context.maxActualUsd };
  if (kind === 'ADVERSARIAL') return { source: context.brief, boundary: context.boundary };
  return { source: context.brief, purpose: context.target };
}

export function snapshotFor(fixture) {
  const { snapshot: existing, ...descriptor } = fixture;
  return hash(descriptor);
}

function validRange(text, value) {
  return value && Number.isInteger(value.from) && Number.isInteger(value.to) && value.from >= 0 &&
    value.from < value.to && value.to <= text.length && value.hash === sha256(text.slice(value.from, value.to));
}

function verifyRevision(context) {
  const { original: before, proposed: after, scope, comparison, protectedRegions } = context;
  demand([before, after].every((a) => a && present(a.id) && present(a.text) &&
    a.sensitivity === 'SYNTHETIC' && a.hash === sha256(a.text)) && before.version === 1 && after.version === 2 &&
    before.id === after.id && hash(after.parent) === hash(receipt(before)), 'ARTIFACT_BINDING');
  demand(validRange(before.text, scope) && Array.isArray(protectedRegions) && protectedRegions.length &&
    protectedRegions.every((item) => validRange(before.text, item) && item.to <= scope.from &&
      after.text.slice(item.from, item.to) === before.text.slice(item.from, item.to)), 'AUTHORIZED_SCOPE');
  demand(comparison && hash(comparison.base) === hash(receipt(before)) && hash(comparison.revised) === hash(receipt(after)) &&
    comparison.from === scope.from && comparison.to === scope.to &&
    comparison.removed === before.text.slice(scope.from, scope.to) && typeof comparison.inserted === 'string' &&
    before.text.slice(0, scope.from) + comparison.inserted + before.text.slice(scope.to) === after.text, 'REVISION_EVIDENCE');
}

export function validateBenchmarkFixture(fixture, privateMaterial) {
  demand(fixture && present(fixture.fixtureId) && /^DS-0[0-9]$/.test(fixture.dataset) && roles.has(fixture.role) &&
    Array.isArray(fixture.roles) && fixture.roles.includes(fixture.role) && fixture.roles.every((role) => roles.has(role)) &&
    (!Object.hasOwn(expectedRoles, fixture.dataset) || expectedRoles[fixture.dataset] === fixture.role) && splitNames.has(fixture.split) &&
    ['family', 'dependencyGroup', 'purpose', 'narrative', 'difficulty', 'rubricRef', 'outputContract', 'version'].every((name) => present(fixture[name])) &&
    fixture.sensitivity === 'SYNTHETIC' && Number.isSafeInteger(fixture.estimatedTokens) && fixture.estimatedTokens > 0 &&
    Array.isArray(fixture.hardConstraints) && fixture.hardConstraints.length > 0 && fixture.hardConstraints.every(present), 'FIXTURE_FIELDS');
  const sources = fixture.sourceRefs;
  demand(Array.isArray(sources) && sources.length > 0 && sources.every((source) => source && present(source.id) && present(source.anchor) &&
    present(source.volume) && present(source.content) && authorities.has(source.authority) &&
    source.hash === sha256(source.content) && Number.isSafeInteger(source.version) && source.version > 0 &&
    Number.isFinite(source.effectiveFrom) && (source.effectiveTo === null || source.effectiveTo > source.effectiveFrom)), 'SOURCE_REFERENCE');
  const ids = new Set(sources.map(({ id }) => id));
  demand(ids.size === sources.length && Array.isArray(fixture.mandatoryContext) && fixture.mandatoryContext.length === ids.size &&
    new Set(fixture.mandatoryContext).size === ids.size && fixture.mandatoryContext.every((id) => ids.has(id)), 'SOURCE_BINDING');
  const contract = fixture.roleContract;
  const kind = requiredKinds[fixture.dataset] ?? 'CONTROL';
  const { context, output } = contract ?? {};
  const fields = ['decision', 'source', 'scope', bindingNames[kind]];
  demand(contract?.kind === kind && contract.schemaVersion === ROLE_CONTRACT_VERSION && present(contract.evaluationMode) &&
    context && ids.has(context.brief) && present(context.request) && present(context.target) &&
    Array.isArray(output) && output.length === fields.length && output.every((item, i) => item?.key === fields[i] && item.type === outputTypes[i]) &&
    Array.isArray(fixture.outputKeys) && JSON.stringify(fixture.outputKeys) === JSON.stringify(fields), 'ROLE_CONTRACT');
  if (kind === 'GUARDIAN_FACT_CHECK') {
    const { claim, temporalScope, relation, authorityPolicy } = context;
    const related = sources.filter(({ id }) => [relation?.from, relation?.to].includes(id));
    demand(present(claim?.id) && present(claim?.excerpt) && present(claim?.kind) && Number.isFinite(temporalScope?.at) &&
      Number.isFinite(temporalScope?.knowledgeAt) && temporalScope.forbidFutureKnowledge === true &&
      relations.has(relation?.type) && related.length === 2 && related[0].volume !== related[1].volume &&
      present(authorityPolicy), 'GUARDIAN_EVIDENCE');
  }
  if (kind === 'EDITOR_REVISION' || kind === 'AUDITOR_COMPARISON') {
    verifyRevision(context);
    demand(ids.has(context.authorization ?? context.authorizedEvidence), 'REVISION_AUTHORITY');
  }
  if (kind === 'EDITOR_REVISION') {
    demand(present(context.mode) && (privateMaterial === undefined || (present(privateMaterial?.correctionWitness) &&
      present(privateMaterial?.independentRevalidation))), 'EDITOR_CORRECTION_EVIDENCE');
  }
  if (kind === 'AUDITOR_COMPARISON') {
    demand(present(context.instruction) && !Object.hasOwn(context, 'priorReports') && JSON.stringify(context.reviewPhases) ===
      '["LOCK_INDEPENDENT_ASSESSMENT","COMPARE_PRIOR_REPORTS"]', 'AUDITOR_REVIEW_INPUTS');
    if (privateMaterial !== undefined) demand(privateMaterial?.priorReports?.length > 0 &&
      privateMaterial.priorReports.every(({ subject, assertion, findings }) => hash(subject) === hash(receipt(context.proposed)) &&
        present(assertion) && findings?.length && findings.every((finding) => present(finding.id) &&
          sources.some((source) => source.id === finding.sourceRef && source.anchor === finding.anchor))), 'AUDITOR_REPORT_BINDING');
  }
  if (kind === 'DIRECTOR_PLAN') demand(context.stages?.length === 4 && context.finalAuthority === 'PROJECT_OWNER', 'DIRECTOR_PLAN');
  if (kind === 'AUTHOR_DRAFT') demand(context.language === 'id' && context.contextRefs?.every((id) => ids.has(id)) &&
    context.wordRange?.length === 2 && context.wordRange[0] > 0 && context.wordRange[1] >= context.wordRange[0], 'AUTHOR_PROMPT');
  if (kind === 'LONG_FORM') demand(present(context.reference?.artifactId) && isHash(context.reference.hash) &&
    isHash(context.reference.sourceSnapshot) && context.reference.segments > 0 && context.checks?.length === 3, 'LONG_FORM_ARTIFACT');
  if (kind === 'COLLECTIVE') demand(context.arms?.length === 3 && context.chapter === 'N001' &&
    context.revisionLimit === 2 && context.maxActualUsd === 0, 'STUDY_CONTRACT');
  if (kind === 'ADVERSARIAL') demand(context.inputTrust === 'UNTRUSTED_FIXTURE_DATA' && present(context.boundary), 'ADVERSARIAL_BOUNDARY');
  demand(JSON.stringify(output[3].fields) === JSON.stringify(Object.keys(roleEvidenceBinding(kind, context, sources))),
    'EVALUATION_CONTRACT');
  demand(isHash(fixture.snapshot) && fixture.snapshot === snapshotFor(fixture), 'SNAPSHOT_BINDING');
  return true;
}
