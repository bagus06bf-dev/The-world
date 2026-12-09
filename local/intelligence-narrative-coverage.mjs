import { isDeepStrictEqual } from 'node:util';
import { sha256 } from './intelligence-store.mjs';

export const NARRATIVE_EVENT_STATUSES = Object.freeze([
  'VERIFIED_PRESENT', 'VERIFIED_MISSING', 'PARTIAL', 'UNVERIFIED', 'NOT_APPLICABLE_WITH_AUTHORIZATION'
]);

// Approved local fixture identifiers with explicit, deterministic text witnesses. The
// source supplies the requirement; the synthetic witnesses stand in for semantic review.
const fixtureWitnesses = new Map([
  ['card-n001#n001', {
    sourceHash: '0775c96409ad291d7ae4647b8397774b225e47b7601f87173d9493d01e6b8b1e',
    requirement: 'Bagus menemui Lina di mercusuar dan memeriksa lentera. Izinkan detail indrawi setempat.',
    fragments: ['Bagus bertemu Lina di mercusuar.', 'Bagus memeriksa badan lentera.']
  }],
  ['card-n001#n001-scene-1', {
    sourceHash: '30d50f719c69e9f67fb3c8a47a3f0b2b89e362b924ed092c9b3b6759364e1008',
    requirement: 'Fokus pada tindakan Bagus menghadapi angin di ruang lentera.',
    fragments: ['Angin menerpa ruang lentera.', 'Bagus melindungi nyala lentera dari angin.']
  }],
  ['card-n030#n030', {
    sourceHash: '852e552aff70731736c96beebb680539e59a568e6f192fa75530d1d6f570b8c2',
    requirement: 'Lina bertemu kembali dengan Bagus.',
    fragments: ['Lina bertemu kembali dengan Bagus.', 'Lina menagih janji Bagus.']
  }]
]);
function witnessed(requirement, sourceRef) {
  const fixture = fixtureWitnesses.get(sourceRef?.knowledgeId);
  return fixture?.sourceHash === sourceRef?.hash && fixture?.requirement === requirement ? fixture.fragments : null;
}

const verifiers = new Set(['AGT-03', 'AGT-05']);
const ref = (artifact) => ({ id: artifact.id, version: artifact.version, hash: artifact.hash });

export function extractMandatoryEvents(cards, sceneAnchor) {
  const scenes = cards.filter((item) => item.knowledge_type === 'SCENE_PLAN' &&
    (!sceneAnchor || sceneAnchor === item.source_anchor));
  const chapter = cards.filter((item) => item.knowledge_type === 'CHAPTER_CARD');
  const requirements = sceneAnchor && scenes.length ? scenes : [...chapter, ...scenes];
  return requirements.map((item) => ({
    eventId: 'event:' + item.knowledge_id,
    requirement: item.text,
    sourceRef: { knowledgeId: item.knowledge_id, anchor: item.source_anchor, hash: item.content_hash }
  }));
}

// These closed synthetic event predicates have explicit positive and negative
// witnesses. Absence of a phrase is never interpreted as semantic absence.
const prohibitedPredicates = new Map([
  ['card-n001#n001', {
    requirement: 'Use an electric mechanism in the lantern inspection.',
    occurrence: '[Fixture: lentera listrik.]', absence: '[Fixture: mekanisme lentera manual.]',
    claim: { factKey: 'lantern.mechanism', value: 'manual' }
  }],
  ['card-n001#n001-scene-1', {
    requirement: 'Use an electric mechanism while protecting the lantern.',
    occurrence: '[Fixture: lentera listrik.]', absence: '[Fixture: mekanisme lentera manual.]',
    claim: { factKey: 'lantern.mechanism', value: 'manual' }
  }],
  ['card-n030#n030', {
    requirement: 'Assign the reunion viewpoint to Bagus.',
    occurrence: '[Fixture: sudut pandang Bagus.]', absence: '[Fixture: sudut pandang Lina.]', pov: 'lina'
  }]
]);
export function extractProhibitedEvents(events) {
  return events.flatMap(({ sourceRef }) => {
    const predicate = prohibitedPredicates.get(sourceRef.knowledgeId);
    return predicate ? [{ eventId: 'prohibited:' + sourceRef.knowledgeId, requirement: predicate.requirement, sourceRef }] : [];
  });
}

function prohibitedCoverage(blueprint, manuscript, verification, synthetic) {
  const text = manuscript.payload.text;
  const declarations = blueprint.payload.prohibitedEventContracts;
  if (!Array.isArray(declarations) || declarations.some((item) => !item?.sourceRef)) return [];
  return declarations.map(({ eventId, requirement, sourceRef }) => {
    const predicate = prohibitedPredicates.get(sourceRef.knowledgeId);
    const pinned = synthetic && predicate?.requirement === requirement &&
      eventId === 'prohibited:' + sourceRef.knowledgeId && fixtureWitnesses.get(sourceRef.knowledgeId)?.sourceHash === sourceRef.hash;
    const presence = pinned ? witnessAnchors(text, [predicate.occurrence], manuscript) : [];
    const absence = pinned ? witnessAnchors(text, [predicate.absence], manuscript) : [];
    const claims = pinned ? (manuscript.payload.claims ?? []).filter(({ type, factKey }) =>
      type === 'OBJECTIVE' && factKey === predicate.claim?.factKey) : [];
    const typedAbsence = pinned && (predicate.claim ?
      claims.length === 1 && claims[0].value === predicate.claim.value : manuscript.payload.pov === predicate.pov);
    const typedOccurrence = pinned && (predicate.claim ?
      claims.some(({ value }) => value === 'electric') : manuscript.payload.pov === 'bagus');
    const ambiguous = pinned && (text.includes('[Fixture: status peristiwa ambigu.]') ||
      (presence.length && absence.length) || (presence.length && typedAbsence) || (absence.length && typedOccurrence));
    const status = ambiguous ? 'AMBIGUOUS' : (presence.length || typedOccurrence) ? 'VERIFIED_PRESENT' :
      absence.length && typedAbsence ? 'VERIFIED_ABSENT' : 'UNVERIFIED';
    return { eventId, requirement, sourceRef, blueprintRef: ref(blueprint), manuscriptRef: ref(manuscript),
      sourceSnapshot: blueprint.payload.sourceSnapshot, status, evidenceAnchors: [...presence, ...absence],
      semanticStatus: 'NOT_EVALUATED', verification: { ...verification, method: 'CLOSED_SYNTHETIC_EVENT_V1' } };
  });
}

export function addSyntheticEventWitnesses(text, blueprint, variant) {
  const events = blueprint?.payload.mandatoryEvents ?? [];
  const witnesses = events.flatMap(({ requirement, sourceRef }, index) => {
    const fragments = witnessed(requirement, sourceRef) ?? [];
    if (index === 0 && variant === 'NARRATIVE_OMISSION') return [];
    if (index === 0 && variant === 'NARRATIVE_PARTIAL') return fragments.slice(0, 1);
    return fragments;
  });
  for (const { sourceRef } of blueprint?.payload.prohibitedEventContracts ?? []) {
    const predicate = prohibitedPredicates.get(sourceRef.knowledgeId);
    if (predicate && !text.includes(predicate.occurrence) && !text.includes('[Fixture: status peristiwa ambigu.]')) {
      if (!witnesses.includes(predicate.absence)) witnesses.push(predicate.absence);
    }
  }
  const missing = witnesses.filter((witness) => !text.includes(witness));
  return missing.length ? text.trimEnd() + '\n\n' + missing.join(' ') : text;
}

function witnessAnchors(text, witnesses, manuscript) {
  return (witnesses ?? []).flatMap((witness) => {
    const start = text.indexOf(witness);
    if (start < 0) return [];
    const end = start + witness.length;
    return [{ unit: 'UTF16', start, end, sha256: sha256(text.slice(start, end)),
      evidenceRef: manuscript.id + '#utf16:' + start + '-' + end }];
  });
}

export function createNarrativeCoverage(blueprint, manuscript, { actor, taskId }) {
  if (!blueprint || !manuscript || !verifiers.has(actor) || !taskId ||
      !Array.isArray(blueprint.payload.mandatoryEvents) || typeof manuscript.payload.text !== 'string') return null;
  const synthetic = blueprint.payload.groundTruth === 'SYNTHETIC_FIXTURE' &&
    ['ABBREVIATED_SIMULATION', 'FULL_LENGTH_SIMULATION'].includes(manuscript.payload.abbreviation);
  const text = manuscript.payload.text;
  return {
    schemaVersion: '1.0', blueprintRef: ref(blueprint), manuscriptRef: ref(manuscript),
    sourceSnapshot: blueprint.payload.sourceSnapshot,
    prohibitedEvents: prohibitedCoverage(blueprint, manuscript, { actor, taskId }, synthetic),
    events: blueprint.payload.mandatoryEvents.map(({ eventId, requirement, sourceRef }) => {
      const witnesses = synthetic ? witnessed(requirement, sourceRef) : null;
      const anchors = witnessAnchors(text, witnesses, manuscript);
      const status = !witnesses ? 'UNVERIFIED' : anchors.length === witnesses.length ? 'VERIFIED_PRESENT' :
        anchors.length ? 'PARTIAL' : 'VERIFIED_MISSING';
      return {
        eventId, blueprintRef: ref(blueprint), requirement, sourceRef,
        manuscriptId: manuscript.id, manuscriptVersion: manuscript.version,
        status, evidenceAnchors: anchors,
        verification: { actor, taskId, method: 'SYNTHETIC_GROUND_TRUTH_V1' }
      };
    })
  };
}

export function validateNarrativeCoverage({ blueprint, manuscript, report, verifier, localExemption }) {
  if (localExemption === 'NON_MATERIAL_QUICK_ASSIST' && !blueprint && manuscript) {
    return { pass: true, status: 'NOT_APPLICABLE_WITH_AUTHORIZATION', authority: 'RUNTIME_QUICK_ASSIST_SCOPE', issues: [], events: [] };
  }
  const acknowledgement = (issues) => ({ pass: false, status: 'UNVERIFIED', issues, events: [] });
  if (!blueprint || !manuscript || blueprint.kind !== 'CHAPTER_BLUEPRINT' || manuscript.workflow_id !== blueprint.workflow_id ||
      !blueprint.payload.sourceSnapshot || !isDeepStrictEqual(blueprint.payload.sourceSnapshot, manuscript.payload.sourceSnapshot) ||
      !Array.isArray(blueprint.payload.mandatoryEvents) || !blueprint.payload.mandatoryEvents.length) {
    return acknowledgement(['MISSING_APPLICABLE_BLUEPRINT_EVENTS']);
  }
  if (!report || !verifiers.has(verifier?.actor) || !verifier.taskId ||
      !isDeepStrictEqual(report.blueprintRef, ref(blueprint)) || !isDeepStrictEqual(report.manuscriptRef, ref(manuscript)) ||
      !isDeepStrictEqual(report.sourceSnapshot, blueprint.payload.sourceSnapshot) || !Array.isArray(report.events)) {
    return acknowledgement(['MISSING_OR_STALE_COVERAGE']);
  }

  if (blueprint.payload.mandatoryEvents.some((item) => !item || typeof item.eventId !== 'string' ||
      typeof item.requirement !== 'string' || typeof item.sourceRef?.knowledgeId !== 'string' ||
      !/^[0-9a-f]{64}$/.test(item.sourceRef.hash))) return acknowledgement(['INVALID_BLUEPRINT_EVENT']);
  const reconstructed = createNarrativeCoverage(blueprint, manuscript, verifier);
  const expected = reconstructed?.events;
  if (!expected) return acknowledgement(['INVALID_MANUSCRIPT_TEXT']);
  const expectedById = new Map(expected.map((entry) => [entry.eventId, entry]));
  const actualById = new Map();
  const issues = [];
  if (expectedById.size !== expected.length) issues.push('DUPLICATE_BLUEPRINT_EVENT');
  for (const event of report.events) {
    if (!event || !expectedById.has(event.eventId)) issues.push('UNKNOWN_EVENT_ID');
    else if (actualById.has(event.eventId)) issues.push('DUPLICATE_EVENT_EVIDENCE:' + event.eventId);
    else actualById.set(event.eventId, event);
  }

  const events = expected.map((event) => {
    const evidence = actualById.get(event.eventId);
    if (!evidence || !isDeepStrictEqual(event, evidence)) {
      issues.push((evidence ? 'INVALID_EVENT_EVIDENCE:' : 'MISSING_EVENT_EVIDENCE:') + event.eventId);
      return { ...event, evidenceAnchors: [], status: 'UNVERIFIED' };
    }
    if (event.status !== 'VERIFIED_PRESENT') issues.push(event.status + ':' + event.eventId);
    return event;
  });
  const prohibitedEvents = reconstructed.prohibitedEvents;
  if (blueprint.payload.prohibitedEventContracts !== undefined) {
    const declared = blueprint.payload.prohibitedEventContracts;
    const required = extractProhibitedEvents(blueprint.payload.mandatoryEvents);
    if (!isDeepStrictEqual(required, declared)) issues.push('INVALID_PROHIBITED_EVENT_CONTRACT');
    if (!isDeepStrictEqual(prohibitedEvents, report.prohibitedEvents)) issues.push('INVALID_PROHIBITED_EVENT_EVIDENCE');
    for (const event of prohibitedEvents) {
      if (event.status !== 'VERIFIED_ABSENT') issues.push(event.status + ':' + event.eventId);
    }
  }
  return { pass: issues.length === 0, status: issues.length ? 'UNVERIFIED' : 'VERIFIED_PRESENT', issues, events, prohibitedEvents,
    blueprintRef: ref(blueprint), manuscriptRef: ref(manuscript) };
}
