import { isDeepStrictEqual } from 'node:util';
import { IntelligenceError } from '../worker/agent-profiles.js';
import { sha256 } from './intelligence-store.mjs';

export const GUARDIAN_SEVERITIES = Object.freeze(['CRITICAL', 'MAJOR', 'MODERATE', 'MINOR', 'INFORMATIONAL']);
const verdicts = ['SUPPORTED', 'CONTRADICTED', 'UNVERIFIED', 'CREATIVE_ALLOWED', 'CONTEXT_DEPENDENT', 'SOURCE_CONFLICT', 'NOT_APPLICABLE'];
const evidenceStatuses = ['VERIFIED_DIRECT', 'VERIFIED_DERIVED', 'PARTIAL_SUPPORT', 'AMBIGUOUS', 'INSUFFICIENT', 'CONFLICTING'];
const category = (value) => typeof value === 'string' && /^CGC-(0[1-9]|1[0-9]|2[0-5])$/.test(value);
const token = (value) => typeof value === 'string' && /^[\w.:-]{1,160}$/.test(value);
const entryText = (value) => typeof value === 'string' && value.trim() && value.length <= 2000;
const list = (value, validate) => Array.isArray(value) && value.length <= 128 && value.every(validate);
const findingFields = new Set(['findingId', 'code', 'agentId', 'taskId', 'workflowId', 'artifactId', 'artifactVersion', 'artifactHash',
  'sourceSnapshot', 'targetChapter', 'sceneId', 'targetAnchor', 'category', 'secondaryCategories', 'severity', 'claimStatus',
  'evidenceStatus', 'evidenceReferences', 'verificationStatus', 'findingStatus', 'affectedFacts', 'impactScope',
  'affectedArtifacts', 'description', 'recommendedAction', 'resolutionConstraints', 'ownerDecisionRequired']);
const reject = (field) => { throw new IntelligenceError('GUARDIAN_FINDING_INVALID', 'Temuan Guardian ditolak pada ' + field + '.', 422); };

export const manuscriptAnchor = (artifact, start = 0, end = artifact.payload.text.length) => ({
  start, end, hash: sha256(artifact.payload.text.slice(start, end))
});

export function checkManuscriptAnchor(anchor, artifact) {
  const text = artifact?.payload?.text;
  return typeof text === 'string' && !!anchor && Number.isSafeInteger(anchor.start) &&
    Number.isSafeInteger(anchor.end) && anchor.start >= 0 && anchor.start < anchor.end &&
    anchor.end <= text.length && anchor.hash === sha256(text.slice(anchor.start, anchor.end));
}

export function guardianFindingBinding(row, task, artifact, pkg, dependencyReport) {
  const direct = pkg.retrievedSources;
  const dependencies = dependencyReport.dependencies.entries.map(({ evidence }) => evidence);
  const conflicts = dependencyReport.dependencies.conflicts.flatMap(({ evidence }) => evidence);
  return { workflowId: row.id, taskId: task.id, agentId: 'AGT-03', artifact, targetChapter: pkg.targetChapter,
    sceneId: pkg.sceneAnchor, sourceSnapshot: { id: row.snapshot_id, revision: row.snapshot_revision },
    evidence: new Map([...direct, ...dependencies, ...conflicts].map((ref) => [ref.knowledgeId, ref])),
    conflicts: dependencyReport.dependencies.conflicts };
}

function evidenceBinding(ref, canonical) {
  const derived = ['DERIVED', 'INFERENCE'].includes(canonical.authorityStatus);
  return { evidenceId: canonical.knowledgeId, sourceId: canonical.sourceId, sourceVersion: canonical.sourceVersion,
    sourceAnchor: canonical.anchor, contentHash: canonical.hash, authorityStatus: canonical.authorityStatus,
    evidenceType: derived ? 'DERIVED' : 'DIRECT', supportRelation: ref.supportRelation,
    temporalValidity: canonical.temporalValidity ?? {}, verifiedByRuntime: true };
}

export function validateGuardianFinding(proposal, binding) {
  const { artifact, evidence } = binding;
  if (!proposal || Object.keys(proposal).some((key) => !findingFields.has(key)) ||
      !token(proposal.findingId) || !token(proposal.code)) reject('identity');
  if (proposal.agentId !== binding.agentId || proposal.taskId !== binding.taskId ||
      proposal.workflowId !== binding.workflowId) reject('agent/task/workflow');
  if (proposal.artifactId !== artifact.id || proposal.artifactVersion !== artifact.version ||
      proposal.artifactHash !== artifact.hash || proposal.targetChapter !== binding.targetChapter ||
      proposal.sceneId !== binding.sceneId) reject('artifact/scope');
  if (!isDeepStrictEqual(proposal.sourceSnapshot, binding.sourceSnapshot)) reject('snapshot');
  if (!checkManuscriptAnchor(proposal.targetAnchor, artifact)) reject('target anchor');
  if (!category(proposal.category) || !list(proposal.secondaryCategories, category) ||
      !GUARDIAN_SEVERITIES.includes(proposal.severity) || !verdicts.includes(proposal.claimStatus)) reject('classification');
  if (proposal.findingStatus !== 'OPEN' || proposal.verificationStatus !== 'PENDING_RUNTIME_VERIFICATION') reject('lifecycle');
  if (!entryText(proposal.description) || !entryText(proposal.recommendedAction) ||
      !list(proposal.affectedFacts, token) || !/^I[0-5]$/.test(proposal.impactScope) ||
      !list(proposal.affectedArtifacts, (ref) => ref === artifact.id) ||
      !list(proposal.resolutionConstraints, entryText) || typeof proposal.ownerDecisionRequired !== 'boolean') reject('resolution');
  if (!evidenceStatuses.includes(proposal.evidenceStatus) || !list(proposal.evidenceReferences, (ref) => {
    const canonical = evidence.get(ref?.evidenceId);
    return canonical && ['SUPPORTS', 'CONTRADICTS', 'CONTEXT'].includes(ref.supportRelation) &&
      ref.evidenceType === (['DERIVED', 'INFERENCE'].includes(canonical.authorityStatus) ? 'DERIVED' : 'DIRECT') &&
      Object.entries(evidenceBinding(ref, canonical)).every(([key, value]) => key === 'verifiedByRuntime' || isDeepStrictEqual(ref[key], value));
  })) reject('evidence/provenance');
  const refs = proposal.evidenceReferences;
  if (new Set(refs.map(({ evidenceId }) => evidenceId)).size !== refs.length) reject('duplicate evidence');
  const conflict = binding.conflicts.some(({ evidence: conflicting }) =>
    conflicting.every(({ knowledgeId }) => refs.some(({ evidenceId }) => evidenceId === knowledgeId)));
  if (proposal.claimStatus === 'SOURCE_CONFLICT' ? proposal.evidenceStatus !== 'CONFLICTING' || !conflict || !proposal.ownerDecisionRequired :
      proposal.evidenceStatus === 'CONFLICTING') reject('evidence conflict');
  const relation = proposal.claimStatus === 'CONTRADICTED' ? 'CONTRADICTS' : 'SUPPORTS';
  if (['CONTRADICTED', 'SUPPORTED'].includes(proposal.claimStatus) &&
      (proposal.evidenceStatus !== 'VERIFIED_DIRECT' || !refs.some((ref) => ref.evidenceType === 'DIRECT' &&
        ref.supportRelation === relation && (['LOCKED_CANON', 'APPROVED_NARRATIVE'].includes(ref.authorityStatus) ||
          proposal.category === 'CGC-19' && ref.authorityStatus === 'PLANNED')))) reject('evidence sufficiency');
  if (proposal.evidenceStatus.startsWith('VERIFIED') && !refs.some(({ evidenceType }) => evidenceType === proposal.evidenceStatus.slice(9))) reject('evidence status');
  if (proposal.claimStatus === 'UNVERIFIED' && proposal.evidenceStatus.startsWith('VERIFIED')) reject('evidence status');
  return { ...proposal, targetAnchor: { start: proposal.targetAnchor.start, end: proposal.targetAnchor.end, hash: proposal.targetAnchor.hash },
    evidenceReferences: refs.map((ref) => evidenceBinding(ref, evidence.get(ref.evidenceId))) };
}

export function bindDeterministicFindings(reports, binding) {
  const { artifact } = binding;
  return reports.map((report) => {
    const relation = report.verdict === 'CONTRADICTED' ? 'CONTRADICTS' : report.verdict === 'SUPPORTED' ? 'SUPPORTS' : 'CONTEXT';
    const evidenceStatus = report.verdict === 'SOURCE_CONFLICT' ? 'CONFLICTING' :
      ['SUPPORTED', 'CONTRADICTED'].includes(report.verdict) ? 'VERIFIED_DIRECT' : 'INSUFFICIENT';
    const category = { POV_REGRESSION: 'CGC-19', FLKR_CONTEXT_OMISSION: 'CGC-10',
      DEPENDENCY_UNVERIFIED: 'CGC-24', DEPENDENCY_SOURCE_CONFLICT: 'CGC-24' }[report.code] ?? 'CGC-21';
    return validateGuardianFinding({
      findingId: 'finding:' + sha256(JSON.stringify([binding.taskId, report.code])).slice(0, 24), code: report.code,
      agentId: binding.agentId, taskId: binding.taskId, workflowId: binding.workflowId,
      artifactId: artifact.id, artifactVersion: artifact.version, artifactHash: artifact.hash, sourceSnapshot: binding.sourceSnapshot,
      targetChapter: binding.targetChapter, sceneId: binding.sceneId,
      targetAnchor: report.targetAnchor ?? manuscriptAnchor(artifact), category, secondaryCategories: [],
      severity: report.severity, claimStatus: report.verdict, evidenceStatus,
      evidenceReferences: report.evidence.map((ref) => evidenceBinding({ supportRelation: report.contextEvidenceIds?.includes(ref.knowledgeId) ? 'CONTEXT' : relation }, binding.evidence.get(ref.knowledgeId))),
      verificationStatus: 'PENDING_RUNTIME_VERIFICATION', findingStatus: 'OPEN',
      affectedFacts: [report.code], impactScope: report.domain === 'pov' ? 'I2' : 'I3',
      affectedArtifacts: [artifact.id], description: report.recommendation, recommendedAction: report.recommendation,
      resolutionConstraints: ['Revalidate the new artifact and the same source snapshot.'],
      ownerDecisionRequired: report.verdict === 'SOURCE_CONFLICT'
    }, binding);
  });
}

export function findingsForRegistry(findings, binding) {
  return findings.map((finding) => ({ ...finding, verdict: finding.claimStatus,
    domain: finding.category === 'CGC-19' ? 'pov' : 'canon', recommendation: finding.recommendedAction,
    verificationStatus: finding.claimStatus === 'UNVERIFIED' ? 'PENDING_RUNTIME_VERIFICATION' : 'VERIFIED_BY_RUNTIME',
    evidence: finding.evidenceReferences.map(({ evidenceId }) => binding.evidence.get(evidenceId)) }));
}

export const guardianObservationKey = (kind, ref) => kind + ':' + ref;
