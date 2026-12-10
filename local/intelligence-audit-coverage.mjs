import { isDeepStrictEqual } from 'node:util';
import { guardianObservationKey, checkManuscriptAnchor } from './intelligence-guardian.mjs';

export function coverageBinding(artifact, pkg, task, policy, scope) {
  return { artifactId: artifact.id, artifactVersion: artifact.version, artifactHash: artifact.hash,
    sourceSnapshot: { id: pkg.sourceSnapshot.id, revision: pkg.sourceSnapshot.revision },
    taskId: task.id, workflowId: artifact.workflow_id, policy, scope };
}

// Runtime owns the denominator and the check results. Adapter observations can attest
// only to checks that also have runtime evidence, or report a subset of those checks.
export function calculateCoverage(binding, required, observations) {
  const unique = new Map(required.map((unit) => [unit.id, unit]));
  const reported = new Map();
  const errors = [];
  if (observations !== undefined) {
    if (!Array.isArray(observations) || observations.length > 512) errors.push('INVALID_OBSERVATION_LIST');
    else for (const observation of observations) {
      const unit = unique.get(observation?.id);
      if (!unit || !isDeepStrictEqual(observation.binding, binding) ||
          !Array.isArray(observation.evidenceRefs) || !observation.evidenceRefs.length ||
          !unit.evidenceRefs.every((ref) => observation.evidenceRefs.includes(ref)) ||
          !observation.evidenceRefs.every((ref) => unit.evidenceRefs.includes(ref))) {
        errors.push('INVALID_OBSERVATION:' + (unit?.id ?? 'OUTSIDE_SCOPE'));
      } else if (reported.has(unit.id)) errors.push('DUPLICATE_OBSERVATION:' + unit.id);
      else reported.set(unit.id, observation);
    }
  }
  const units = [...unique.values()].map(({ verified, exemption, ...unit }) => ({
    ...unit, status: exemption ? 'NOT_APPLICABLE_WITH_AUTHORIZATION' :
      !verified ? 'UNVERIFIED' : observations !== undefined && !reported.has(unit.id) ? 'MISSING' : 'VERIFIED',
    ...(exemption ? { exemption } : {})
  }));
  const select = (status) => units.filter((unit) => unit.status === status).map(({ id }) => id);
  const verified = select('VERIFIED');
  const unverified = select('UNVERIFIED'), missing = select('MISSING'), notApplicable = select('NOT_APPLICABLE_WITH_AUTHORIZATION');
  const applicable = units.length - notApplicable.length;
  return { binding, units, required: units.map(({ id }) => id), verified, inspected: [...verified, ...unverified],
    missing, unverified, notApplicable, errors, applicable, coverage: applicable ? Math.floor(verified.length * 100 / applicable) : 100,
    complete: verified.length === applicable && !errors.length, verificationDepth: 'DETERMINISTIC_SYNTHETIC' };
}

export function guardianAuditCoverage({ artifact, pkg, task, policy, blueprint, narrative, dependencies, findings, pending = [], observations }) {
  const binding = coverageBinding(artifact, pkg, task, policy, { mode: task.contract.operation, chapter: pkg.targetChapter,
    requestedScene: task.contract.scope === 'SCENE' ? pkg.sceneAnchor : null, blueprintId: blueprint?.id ?? null, blueprintHash: blueprint?.hash ?? null });
  const units = [];
  const add = (kind, ref, verified, evidenceRefs, exemption) => units.push({
    id: guardianObservationKey(kind, ref), kind, ref, verified: !!verified, evidenceRefs, exemption
  });
  const source = new Map(pkg.retrievedSources.map((ref) => [ref.knowledgeId, ref]));
  const canonical = (ref) => /^[0-9a-f]{64}$/.test(ref?.hash ?? '');
  for (const id of pkg.mandatoryRules) {
    const item = source.get(id);
    add('MANDATORY_RULE', id, canonical(item), [id]);
    if (item?.flkrKind || pkg.firstLifeKnowledge.some((unit) => unit.knowledge_id === id)) {
      add('FLKR', id, canonical(item) && artifact.payload.flkrConsidered?.includes(id), [id]);
    }
  }
  for (const id of ['CVG-04', 'CVG-05', 'CVG-07']) {
    const check = pkg.validationFindings.find((entry) => entry.id === id);
    add('CONTEXT_CHECK', id, check?.status === 'PASS', [id],
      check?.status === 'NOT_APPLICABLE' ? { by: 'RUNTIME_CONTEXT_GATE', reason: check.reason } : undefined);
  }
  for (const unit of [...pkg.characterKnowledge, ...pkg.timelineConstraints, ...pkg.firstLifeKnowledge]) {
    const ref = source.get(unit.knowledge_id);
    const firstLife = unit.knowledge_type === 'FLKR_RECORD';
    const verified = canonical(ref) && (firstLife ? !pkg.mandatoryRules.includes(unit.knowledge_id) ||
      artifact.payload.flkrConsidered?.includes(unit.knowledge_id) : true);
    add('CONTEXT_CONSTRAINT', unit.knowledge_id, verified, [unit.knowledge_id]);
  }
  const scenes = blueprint?.payload.scenes ?? [];
  for (const scene of scenes) {
    if (task.contract.scope === 'SCENE' && scene.anchor !== pkg.sceneAnchor) continue;
    const matched = artifact.payload.sceneManifest?.find((entry) => entry.anchor === scene.anchor);
    add('SCENE', scene.anchor ?? 'chapter', matched?.complete, [blueprint.id, artifact.id]);
  }
  for (const event of blueprint?.payload.mandatoryEvents ?? []) {
    const checked = narrative?.events?.find(({ eventId }) => eventId === event.eventId);
    add('BLUEPRINT_EVENT', event.eventId, !!checked && checked.status !== 'UNVERIFIED', [blueprint.id, artifact.id]);
  }
  for (const claim of artifact.payload.claims ?? []) {
    const code = claim.factKey ?? claim.evidenceId ?? 'UNKNOWN_CLAIM';
    const inspected = findings.some((finding) => finding.code === code && checkManuscriptAnchor(finding.targetAnchor, artifact));
    add('CLAIM', code, inspected, [artifact.id]);
  }
  for (const { evidence } of dependencies.dependencies.entries) {
    add('DEPENDENCY', evidence.knowledgeId, canonical(evidence), [evidence.knowledgeId]);
  }
  for (const gap of dependencies.dependencies.missing) add('DEPENDENCY', gap.knowledgeId, false, [gap.knowledgeId]);
  add('DEPENDENCY_GRAPH', 'required', dependencies.dependencies.complete, [artifact.id]);
  for (const finding of pending) {
    const checkedCurrent = findings.some(({ code }) => code === finding.code) ||
      finding.code === 'POV_REGRESSION' && artifact.payload.pov === pkg.scenePOV;
    add('REVALIDATION', finding.id, checkedCurrent && finding.artifactId !== artifact.id, [finding.id, artifact.id]);
  }
  return calculateCoverage(binding, units, observations);
}

export function coverageApplies(record, artifact, pkg, task, policy) {
  return !!pkg && record?.complete === true && isDeepStrictEqual(record.binding,
    coverageBinding(artifact, pkg, task, policy, record.binding.scope));
}
