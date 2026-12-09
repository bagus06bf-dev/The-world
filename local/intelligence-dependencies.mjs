import { IntelligenceError } from '../worker/agent-profiles.js';
import { isTemporallyVisible } from '../worker/intelligence-knowledge.js';

const authoritative = new Set(['LOCKED_CANON', 'APPROVED_NARRATIVE', 'PLANNED']);
const validTime = (range, clocks) => isTemporallyVisible(range, clocks ?? {});
const directional = new Set(['DEPENDS_ON', 'CAUSES', 'OCCURRED_BEFORE', 'FORESHADOWS', 'RESOLVES', 'SUPERSEDES']);
const invalid = (code) => { throw new IntelligenceError(code, 'Referensi dependency Guardian tidak sah.', 422); };
const sorted = (items) => [...items].sort((a, b) => a.localeCompare(b, 'en'));

export function dependencyEvidence(unit) {
  return {
    knowledgeId: unit.knowledge_id, sourceId: unit.source_id, sourceVersion: unit.source_version,
    anchor: unit.source_anchor, hash: unit.content_hash, volume: unit.volume, authorityStatus: unit.authority_status,
    temporalValidity: unit.temporal, scope: unit.scope, domain: unit.domain, chapter: unit.chapter,
    characterStates: unit.knowledge_type === 'CHARACTER_STATE' ? unit.related_entities : []
  };
}

export function guardianDependencies(snapshot, {
  projectId, sourceSnapshot, references, clocks, artifacts = [], maxDepth = 8, maxNodes = 128
}) {
  if (snapshot?.projectId !== projectId) invalid('PROJECT_SCOPE_MISMATCH');
  if (snapshot?.id !== sourceSnapshot?.id || snapshot?.revision !== sourceSnapshot?.revision) invalid('DEPENDENCY_SNAPSHOT_MISMATCH');
  if (!Array.isArray(references) || references.length > 128 || !Number.isSafeInteger(maxDepth) || maxDepth < 0 || maxDepth > 32 ||
      !Number.isSafeInteger(maxNodes) || maxNodes < 1 || maxNodes > 512) invalid('DEPENDENCY_SCOPE_INVALID');
  const units = new Map(snapshot.units.map((unit) => [unit.knowledge_id, unit]));
  const sources = new Map(snapshot.sources.map((source) => [source.sourceId, source]));
  const entities = new Set(snapshot.entities.map(({ id }) => id));
  const active = (unit) => unit && sources.get(unit.source_id)?.version === unit.source_version &&
    unit.scope !== 'UNKNOWN' && !['SUPERSEDED', 'UNKNOWN', 'PROPOSED'].includes(unit.authority_status) && validTime(unit.temporal, clocks);
  const roots = new Set();
  for (const reference of references) {
    if (!reference || (reference.projectId && reference.projectId !== projectId)) invalid('PROJECT_SCOPE_MISMATCH');
    if (reference.entityId) {
      if (!entities.has(reference.entityId)) invalid('DEPENDENCY_REFERENCE_INVALID');
      for (const unit of units.values()) if (active(unit) && unit.related_entities.includes(reference.entityId)) roots.add(unit.knowledge_id);
      continue;
    }
    const unit = units.get(reference.knowledgeId ?? reference.eventId);
    if (!active(unit) || (reference.eventId && unit.knowledge_type !== 'EVENT') ||
        (reference.anchor !== undefined && unit.source_anchor !== reference.anchor) ||
        (reference.sourceId !== undefined && unit.source_id !== reference.sourceId) ||
        (reference.sourceVersion !== undefined && unit.source_version !== reference.sourceVersion) ||
        (reference.hash !== undefined && unit.content_hash !== reference.hash)) invalid('DEPENDENCY_REFERENCE_INVALID');
    roots.add(unit.knowledge_id);
  }

  const forward = new Map(), reverse = new Map();
  function add(from, to, type, unresolved = false) {
    const edge = { from, to, type, unresolved };
    forward.set(from, [...(forward.get(from) ?? []), edge]);
    reverse.set(to, [...(reverse.get(to) ?? []), edge]);
  }
  for (const edge of [...snapshot.relationships, ...snapshot.unresolved.filter((item) => item.reason === 'UNVERIFIED_RELATIONSHIP_ENDPOINT')]) {
    if (!directional.has(edge.type) || !edge.toEvidenceId || !validTime(edge.temporal, clocks)) continue;
    // DEPENDS_ON and RESOLVES point to the prerequisite; CAUSES, BEFORE and FORESHADOWS point to the successor.
    const prerequisiteFirst = ['CAUSES', 'OCCURRED_BEFORE', 'FORESHADOWS'].includes(edge.type);
    add(prerequisiteFirst ? edge.toEvidenceId : edge.evidenceId, prerequisiteFirst ? edge.evidenceId : edge.toEvidenceId,
      edge.type, !!edge.reason || !!edge.projectId && edge.projectId !== projectId);
  }
  for (const unit of units.values()) for (const dep of unit.derived_from) add(unit.knowledge_id, dep.knowledge_id, 'DERIVED_FROM');

  function walk(index, direction) {
    const pending = sorted(roots).slice(0, maxNodes).map((id) => ({ id, path: [] }));
    const visited = new Set(pending.map(({ id }) => id));
    const paths = new Map(), gaps = new Map(), cycles = new Map(), traversed = new Map();
    let limited = roots.size > maxNodes;
    for (let i = 0; i < pending.length; i++) {
      const node = pending[i];
      const edges = [...(index.get(node.id) ?? [])].sort((a, b) =>
        (a.from + '|' + a.to + '|' + a.type).localeCompare(b.from + '|' + b.to + '|' + b.type, 'en'));
      for (const edge of edges) {
        const next = direction === 'REQUIRES' ? edge.to : edge.from;
        const unit = units.get(next);
        const path = [...node.path, { from: node.id, to: next, type: edge.type }];
        const key = JSON.stringify(path.at(-1));
        if (edge.unresolved || !active(unit) ||
            (direction === 'REQUIRES' && edge.type === 'DEPENDS_ON' && !authoritative.has(unit.authority_status))) {
          gaps.set(key, { knowledgeId: next, path, reason: 'MISSING_OR_INAPPLICABLE_DEPENDENCY' });
          continue;
        }
        if (node.path.length >= maxDepth || (!visited.has(next) && visited.size >= maxNodes)) {
          if (!visited.has(next)) limited = true;
          continue;
        }
        traversed.set(node.id, [...(traversed.get(node.id) ?? []), next]);
        if (visited.has(next)) continue;
        visited.add(next);
        paths.set(next, { evidence: dependencyEvidence(unit), path,
          status: direction === 'IMPACTS' ? 'POTENTIAL_IMPACT' : 'VERIFIED_REFERENCE',
          affectedArtifacts: artifacts.filter(({ knowledgeIds }) => knowledgeIds.includes(next)).map(({ knowledgeIds, ...ref }) => ref) });
        pending.push({ id: next, path });
      }
    }
    const finished = new Set(), stack = [];
    function detectCycle(id) {
      const start = stack.indexOf(id);
      if (start >= 0) {
        const cycle = [...stack.slice(start), id];
        cycles.set(cycle.join('|'), cycle);
      } else if (!finished.has(id)) {
        stack.push(id);
        for (const next of new Set(traversed.get(id))) detectCycle(next);
        stack.pop();
        finished.add(id);
      }
    }
    for (const id of visited) detectCycle(id);
    const conflicts = snapshot.conflicts.filter(({ evidenceIds }) => evidenceIds.some((id) => visited.has(id)))
      .map(({ evidenceIds }) => ({ status: 'CONFIRMED_SOURCE_CONFLICT',
        evidence: evidenceIds.filter((id) => active(units.get(id))).map((id) => dependencyEvidence(units.get(id))) }))
      .filter(({ evidence }) => evidence.length > 1 || evidence[0]?.authorityStatus === 'CONFLICTED');
    return { direction, entries: [...paths.values()], missing: [...gaps.values()], cycles: [...cycles.values()], conflicts,
      complete: !limited && !gaps.size && !cycles.size && !conflicts.length, limitReached: limited };
  }

  return {
    projectId, sourceSnapshot, rootReferences: sorted(roots), maximumDepth: maxDepth, maximumNodes: maxNodes,
    dependencies: walk(forward, 'REQUIRES'), impact: walk(reverse, 'IMPACTS')
  };
}
