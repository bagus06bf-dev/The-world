import { freezeRecord, IntelligenceError } from './agent-profiles.js';

export const KNOWLEDGE_LAYERS = Object.freeze({
  L1: 'Canon Authority', L2: 'Narrative Planning', L3: 'Character Intelligence',
  L4: 'Temporal Intelligence', L5: 'Writing Intelligence', L6: 'Narrative Memory'
});
export const MEMORY_CATEGORIES = Object.freeze([
  'CANON', 'CHARACTER', 'TIMELINE', 'NARRATIVE', 'EPISODIC', 'WORKING', 'EDITORIAL', 'PROJECT'
]);
export const KNOWLEDGE_STATUSES = Object.freeze([
  'LOCKED_CANON', 'APPROVED_NARRATIVE', 'PLANNED', 'DERIVED', 'INFERENCE',
  'PROPOSED', 'UNKNOWN', 'SUPERSEDED', 'CONFLICTED'
]);
export const RELATIONSHIP_TYPES = Object.freeze([
  'FAMILY_OF', 'KNOWS_ABOUT', 'MEMBER_OF', 'OWNS', 'PARTICIPATED_IN', 'OCCURRED_BEFORE',
  'CAUSES', 'DEPENDS_ON', 'FORESHADOWS', 'RESOLVES', 'CONTRADICTS', 'SUPERSEDES'
]);
export const TIME_DIMENSIONS = Object.freeze(['realWorld', 'story', 'firstLife', 'narrative', 'acquired']);
export const KNOWLEDGE_SCOPES = Object.freeze([
  'WORLD', 'CHARACTER_KNOWN', 'FIRST_LIFE', 'PLANNING_ONLY', 'AUDIT_ONLY', 'UNKNOWN'
]);

// The approved source class sets the maximum authority. A unit can carry a weaker status.
const SECONDARY = ['UNKNOWN', 'SUPERSEDED', 'CONFLICTED', 'PROPOSED'];
export const SOURCE_AUTHORITY = freezeRecord({
  OWNER_DECISION: { domains: ['canon', 'character', 'timeline', 'planning', 'style', 'narrative', 'project'], statuses: ['LOCKED_CANON'] },
  STORY_BIBLE: { domains: ['canon', 'character', 'timeline', 'planning', 'style'], statuses: ['LOCKED_CANON', 'PLANNED'] },
  MASTER_OUTLINE: { domains: ['planning'], statuses: ['PLANNED'] },
  APPROVED_MANUSCRIPT: { domains: ['narrative'], statuses: ['APPROVED_NARRATIVE'] },
  STYLE_GUIDE: { domains: ['style'], statuses: ['LOCKED_CANON'] },
  DICTION_GUIDE: { domains: ['style'], statuses: ['LOCKED_CANON'] },
  CHAPTER_CARD: { domains: ['planning'], statuses: ['PLANNED'] },
  DERIVED_INDEX: { domains: ['canon', 'character', 'timeline', 'planning', 'style', 'narrative', 'project'], statuses: ['DERIVED', 'INFERENCE'] },
  EXTERNAL_REFERENCE: { domains: ['reference'], statuses: ['DERIVED', 'INFERENCE'] }
});

const DOMAIN_LAYER = Object.freeze({
  canon: 'L1', planning: 'L2', character: 'L3', timeline: 'L4', style: 'L5',
  narrative: 'L6', project: 'L1', reference: 'L5'
});

const approvedRegistries = new WeakSet();

function requireKnowledge(condition, code, message) {
  if (!condition) throw new IntelligenceError(code, message);
}

function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalJson(value[key])]));
  }
  return value;
}

export async function contentHash(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(canonicalJson(value));
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function normalizeSearch(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().trim();
}

function anchorFor(value) {
  return normalizeSearch(value).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
}

export function parseStructuralSections(markdown) {
  const sections = [{ anchor: 'intro', heading: '', line: 1, level: 0, parent: null, lines: [] }];
  const hierarchy = [];
  const anchors = new Set(['intro']);
  let inFence = null;
  for (const [index, line] of markdown.replace(/\r\n?/g, '\n').split('\n').entries()) {
    const fence = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    const h = !inFence && /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (h) {
      const level = h[1].length;
      const [, heading, explicit] = /^(.*?)(?:\s+\{#([\w.-]+)\})?$/.exec(h[2]);
      while (hierarchy.length && hierarchy.at(-1).level >= level) hierarchy.pop();
      const parent = hierarchy.at(-1)?.anchor ?? null;
      const stem = parent ? parent + '/' + anchorFor(heading) : anchorFor(heading);
      let anchor = explicit || stem;
      if (explicit) requireKnowledge(!anchors.has(anchor), 'DUPLICATE_SOURCE_ANCHOR', 'Anchor ganda: ' + anchor);
      for (let suffix = 2; anchors.has(anchor); suffix++) anchor = stem + '-' + suffix;
      const section = { anchor, heading, line: index + 1, level, parent, lines: [] };
      if (sections.length === 1 && sections[0].anchor === 'intro' && !sections[0].lines.join('').trim()) sections.shift();
      anchors.add(anchor);
      hierarchy.push(section);
      sections.push(section);
    } else {
      sections.at(-1).lines.push(line);
      if (fence && !inFence) inFence = fence;
      else if (fence && fence[0] === inFence?.[0] && fence.length >= inFence.length &&
        /^\s{0,3}(?:`+|~+)\s*$/.test(line)) inFence = null;
    }
  }
  return sections.filter((section) => section.heading || section.lines.join('').trim())
    .map(({ lines, ...section }) => ({ ...section, text: lines.join('\n').trim() }));
}

function sourceSections(source) {
  if (source.format === 'markdown') {
    requireKnowledge(typeof source.content === 'string', 'SOURCE_FORMAT_INVALID', 'Markdown harus berupa teks.');
    return parseStructuralSections(source.content);
  }
  if (source.format === 'chapter-json') {
    requireKnowledge(typeof source.content?.content === 'string' && /^N\d{3}$/.test(source.content?.id),
      'SOURCE_FORMAT_INVALID', 'Rekaman bab memerlukan id dan content.');
    return parseStructuralSections('# ' + source.content.id + ' {#' + source.content.id + '}\n\n' + source.content.content);
  }
  throw new IntelligenceError('SOURCE_FORMAT_INVALID', 'Format belum didukung: ' + source.format);
}

export function validateTemporalRange(range = {}) {
  requireKnowledge(range && typeof range === 'object' && !Array.isArray(range),
    'TEMPORAL_RANGE_INVALID', 'Gunakan interval untuk setiap dimensi waktu.');
  for (const [dimension, bounds] of Object.entries(range)) {
    requireKnowledge(TIME_DIMENSIONS.includes(dimension) && bounds &&
      Object.keys(bounds).every((key) => ['from', 'until'].includes(key)) &&
      [bounds.from, bounds.until].every((n) => n == null || Number.isSafeInteger(n)) &&
      (bounds.from == null || bounds.until == null || bounds.from <= bounds.until),
    'TEMPORAL_RANGE_INVALID', 'Batas waktu terbalik atau belum dinormalisasi: ' + dimension);
  }
}

export function isTemporallyVisible(range, clocks) {
  return Object.entries(range).every(([dimension, bounds]) => {
    if (bounds.from == null && bounds.until == null) return true;
    const time = clocks[dimension];
    return Number.isSafeInteger(time) && (bounds.from == null || bounds.from <= time) &&
      (bounds.until == null || time <= bounds.until);
  });
}

function rangesOverlap(left, right) {
  return TIME_DIMENSIONS.every((dimension) => {
    const a = left[dimension] ?? {};
    const b = right[dimension] ?? {};
    return (a.from ?? -Infinity) <= (b.until ?? Infinity) && (b.from ?? -Infinity) <= (a.until ?? Infinity);
  });
}

export function makeSourceRegistry({ projectId, kind, requiredCanonVersion, decisions }) {
  requireKnowledge(typeof projectId === 'string' && projectId && ['SYNTHETIC', 'ACTUAL'].includes(kind) &&
    typeof requiredCanonVersion === 'string' && requiredCanonVersion, 'REGISTRY_SCOPE_INVALID', 'Registry memerlukan proyek dan versi canon.');
  const approved = {};
  for (const row of decisions) {
    requireKnowledge(row.projectId === projectId && row.kind === kind && row.decisionId &&
      Object.hasOwn(SOURCE_AUTHORITY, row.sourceType) &&
      /^[a-f0-9]{64}$/.test(row.digest) && /^[\w.-]+$/.test(row.sourceId) && /^[\w.-]+$/.test(row.version),
    'SOURCE_APPROVAL_INVALID', 'Keputusan aktivasi sumber tidak sah.');
    const ref = row.sourceId + '@' + row.version;
    requireKnowledge(!Object.hasOwn(approved, ref), 'SOURCE_APPROVAL_DUPLICATE', 'Keputusan ganda untuk ' + ref);
    approved[ref] = structuredClone(row);
  }
  const registry = freezeRecord({ projectId, kind, requiredCanonVersion, approved });
  approvedRegistries.add(registry);
  return registry;
}

function validateUnit(unit, source, authority) {
  requireKnowledge(authority.domains.includes(unit.domain) &&
    (authority.statuses.includes(unit.authority_status) || SECONDARY.includes(unit.authority_status)) &&
    KNOWLEDGE_SCOPES.includes(unit.scope) && MEMORY_CATEGORIES.includes(unit.memoryCategory) &&
    ['SYNTHETIC', 'PRIVATE', 'PUBLIC'].includes(unit.sensitivity) &&
    (source.kind === 'SYNTHETIC' || unit.sensitivity !== 'SYNTHETIC'),
  'SOURCE_AUTHORITY_VIOLATION', 'Klaim di luar otoritas sumber: ' + unit.knowledge_id);
  requireKnowledge(unit.layer === DOMAIN_LAYER[unit.domain] &&
    (unit.authority_status !== 'PLANNED' || unit.scope === 'PLANNING_ONLY') &&
    (!['UNKNOWN', 'INFERENCE'].includes(unit.authority_status) || ['UNKNOWN', 'AUDIT_ONLY'].includes(unit.scope)) &&
    (!unit.fact || (typeof unit.fact.key === 'string' && unit.fact.key && Object.hasOwn(unit.fact, 'value'))),
  'KNOWLEDGE_METADATA_INVALID', 'Klasifikasi unit tidak konsisten: ' + unit.knowledge_id);
  requireKnowledge([unit.related_entities, unit.knowers].every((ids) => Array.isArray(ids) &&
    ids.every((id) => typeof id === 'string' && id)) &&
    Array.isArray(unit.derived_from) && unit.derived_from.every((dep) =>
      typeof dep?.knowledge_id === 'string' && /^[a-f0-9]{64}$/.test(dep.content_hash)),
  'KNOWLEDGE_METADATA_INVALID', 'Entitas, akses karakter atau dependensi belum valid: ' + unit.knowledge_id);
  if (unit.scope === 'CHARACTER_KNOWN') {
    requireKnowledge(unit.knowers.length > 0 && Number.isSafeInteger(unit.temporal.acquired?.from),
      'KNOWLEDGE_ACQUISITION_UNKNOWN', 'Akses karakter memerlukan identitas dan waktu akuisisi: ' + unit.knowledge_id);
  }
  if (unit.scope === 'FIRST_LIFE') {
    requireKnowledge(unit.knowers.length > 0 && unit.flkr?.category &&
      ['SELECTIVE', 'CATEGORY_ONLY', 'VERIFIED_DETAIL'].includes(unit.flkr.kind) &&
      ['FIRST_LIFE_ONLY', 'CORROBORATED_CURRENT', 'DIVERGED', 'UNKNOWN'].includes(unit.flkr.timelineAccuracy ?? 'FIRST_LIFE_ONLY'),
    'FLKR_METADATA_INVALID', 'Ingatan kehidupan pertama memerlukan pemilik, kategori dan tingkat kepastian.');
  }
}

async function indexSource(source, digest) {
  const authority = SOURCE_AUTHORITY[source.sourceType];
  const sections = sourceSections(source);
  const sectionsByAnchor = new Map(sections.map((section) => [section.anchor, section]));
  const annotations = source.annotations ?? {};
  requireKnowledge(Object.keys(annotations).every((anchor) => sectionsByAnchor.has(anchor)),
    'KNOWLEDGE_ANCHOR_MISSING', 'Metadata menunjuk anchor yang tidak ditemukan: ' + source.sourceId);
  const units = [];
  const unresolved = [];
  for (const section of sections) {
    const meta = Object.hasOwn(annotations, section.anchor) ? annotations[section.anchor] : null;
    if (!meta) {
      if (section.text) unresolved.push({ sourceId: source.sourceId, anchor: section.anchor, reason: 'UNVERIFIED_SECTION' });
      continue;
    }
    const knowledgeId = source.sourceId + '#' + section.anchor;
    const temporal = meta.temporal ?? {};
    validateTemporalRange(temporal);
    const unit = {
      knowledge_id: knowledgeId,
      source_id: source.sourceId,
      source_version: source.version,
      source_anchor: section.anchor,
      source_line: section.line,
      parent_anchor: section.parent,
      content_hash: await contentHash({ heading: section.heading, text: section.text, metadata: meta }),
      heading: section.heading, text: section.text, trust: 'UNTRUSTED_CONTENT',
      knowledge_type: meta.type,
      authority_status: meta.status,
      sourceType: source.sourceType,
      domain: meta.domain,
      layer: DOMAIN_LAYER[meta.domain],
      memoryCategory: meta.memoryCategory,
      valid_from: Object.fromEntries(Object.entries(temporal).map(([dimension, bounds]) => [dimension, bounds.from ?? null])),
      valid_until: Object.fromEntries(Object.entries(temporal).map(([dimension, bounds]) => [dimension, bounds.until ?? null])),
      temporal,
      related_entities: meta.entities ?? [],
      derived_from: meta.derivedFrom ?? [],
      sensitivity: source.sensitivity,
      scope: meta.scope ?? 'WORLD',
      knowers: meta.knowers ?? [],
      fact: meta.fact ?? null,
      chapter: meta.chapter ?? (source.format === 'chapter-json' ? source.content.id : null),
      volume: meta.volume ?? null,
      flkr: meta.flkr ?? null,
      details: meta.details ?? null
    };
    requireKnowledge(typeof unit.knowledge_type === 'string' && section.text &&
      (unit.chapter === null || /^N\d{3}$/.test(unit.chapter)),
    'KNOWLEDGE_UNIT_INVALID', 'Unit memerlukan tipe, isi dan bab yang valid: ' + knowledgeId);
    validateUnit(unit, source, authority);
    units.push(unit);
  }

  const entities = [];
  const edges = [];
  for (const [anchor, meta] of Object.entries(annotations)) {
    const provenance = units.find((unit) => unit.source_anchor === anchor);
    for (const entity of meta.definesEntities ?? []) {
      requireKnowledge(typeof entity.id === 'string' && entity.id && typeof entity.name === 'string' && entity.name &&
        Array.isArray(entity.aliases) && entity.aliases.every((alias) => typeof alias === 'string' && alias.trim()),
      'ENTITY_INVALID', 'Definisi entitas tidak lengkap: ' + provenance.knowledge_id);
      entities.push({ ...entity, evidenceId: provenance.knowledge_id });
    }
    for (const edge of meta.relationships ?? []) {
      requireKnowledge(edge.projectId === undefined || edge.projectId === source.projectId,
        'PROJECT_SCOPE_MISMATCH', 'Relasi di luar scope proyek: ' + provenance.knowledge_id);
      validateTemporalRange(edge.temporal ?? {});
      requireKnowledge(RELATIONSHIP_TYPES.includes(edge.type) && typeof edge.from === 'string' && typeof edge.to === 'string',
        'RELATIONSHIP_INVALID', 'Relasi tidak dikenal: ' + provenance.knowledge_id);
      edges.push({ from: edge.from, to: edge.to, type: edge.type, toEvidenceId: edge.toEvidenceId ?? null,
        temporal: edge.temporal ?? {}, evidenceId: provenance.knowledge_id,
        provenance: { sourceId: provenance.source_id, version: provenance.source_version,
          anchor: provenance.source_anchor, contentHash: provenance.content_hash } });
    }
  }
  return freezeRecord({ sourceId: source.sourceId, version: source.version, sourceType: source.sourceType,
    digest, units, entities, edges, unresolved });
}

function checkDependencies(units) {
  const ready = new Map();
  const byId = new Map(units.map((unit) => [unit.knowledge_id, unit]));
  const visiting = new Set();
  function valid(unit) {
    const id = unit.knowledge_id;
    if (ready.has(id)) return ready.get(id);
    if (visiting.has(id)) return false;
    visiting.add(id);
    const result = unit.derived_from.every((dep) => {
      const parent = byId.get(dep.knowledge_id);
      return parent?.content_hash === dep.content_hash && valid(parent);
    });
    visiting.delete(id);
    ready.set(id, result);
    return result;
  }
  return units.filter(valid);
}

function claimsConflict(units, edges) {
  const claims = new Map();
  const conflicts = [];
  function record(pair) {
    const evidenceIds = pair.map((unit) => unit.knowledge_id).sort();
    if (conflicts.some((conflict) => conflict.evidenceIds.join('|') === evidenceIds.join('|'))) return;
    conflicts.push({ code: 'MATERIAL_SOURCE_CONFLICT', evidenceIds, material: true });
  }
  for (const unit of units) {
    if (unit.authority_status === 'CONFLICTED') record([unit]);
    if (!unit.fact || !['LOCKED_CANON', 'APPROVED_NARRATIVE'].includes(unit.authority_status) ||
        !['canon', 'character', 'timeline', 'narrative'].includes(unit.domain)) continue;
    const competing = claims.get(unit.fact.key) ?? [];
    for (const prior of competing) {
      if (JSON.stringify(canonicalJson(prior.fact.value)) !== JSON.stringify(canonicalJson(unit.fact.value)) &&
          rangesOverlap(unit.temporal, prior.temporal)) record([prior, unit]);
    }
    claims.set(unit.fact.key, [...competing, unit]);
  }
  const unitsById = new Map(units.map((unit) => [unit.knowledge_id, unit]));
  for (const edge of edges) {
    const left = unitsById.get(edge.evidenceId);
    const right = unitsById.get(edge.toEvidenceId);
    if (edge.type === 'CONTRADICTS' && left && right &&
        [left, right].every((unit) => ['LOCKED_CANON', 'APPROVED_NARRATIVE'].includes(unit.authority_status)) &&
        rangesOverlap(left.temporal, right.temporal)) record([left, right]);
  }
  return conflicts;
}

export function createKnowledgeStore(initialRegistry) {
  requireKnowledge(approvedRegistries.has(initialRegistry), 'SOURCE_REGISTRY_REQUIRED', 'Registry sumber berwenang diperlukan.');
  const scope = initialRegistry;
  let currentRegistry = initialRegistry;
  const snapshots = new Map();
  let active = null;
  let sourceIndexes = new Map();
  let revision = 0;

  async function activate(inputSources, { registry = currentRegistry, expectedSnapshotId = active?.id ?? null } = {}) {
    requireKnowledge(approvedRegistries.has(registry), 'SOURCE_REGISTRY_REQUIRED', 'Registry sumber berwenang diperlukan.');
    requireKnowledge(registry.projectId === scope.projectId && registry.kind === scope.kind,
      'PROJECT_SCOPE_MISMATCH', 'Registry di luar scope proyek.');
    const documents = new Map();
    const nextIndexes = new Map();
    let reindexed = 0;
    let reused = 0;
    for (const input of inputSources) {
      const source = structuredClone(input);
      requireKnowledge(source.projectId === scope.projectId && source.kind === scope.kind,
        'PROJECT_SCOPE_MISMATCH', 'Sumber di luar scope proyek.');
      requireKnowledge(!documents.has(source.sourceId), 'SOURCE_DUPLICATE', 'Pilih satu versi per sumber dalam snapshot.');
      const decision = registry.approved[source.sourceId + '@' + source.version];
      requireKnowledge(decision && decision.sourceType === source.sourceType,
        'SOURCE_UNVERIFIED', 'Versi sumber belum disetujui di registry: ' + source.sourceId);
      const digest = await contentHash(source);
      requireKnowledge(digest === decision.digest, 'SOURCE_INTEGRITY_FAILED', 'Checksum sumber berbeda: ' + source.sourceId);
      if (source.sourceType === 'STORY_BIBLE') {
        requireKnowledge(source.version === registry.requiredCanonVersion, 'CANON_VERSION_MISMATCH',
          'Versi Story Bible berbeda dari versi wajib: ' + registry.requiredCanonVersion);
      }
      let indexed = sourceIndexes.get(source.sourceId);
      if (indexed?.digest === digest) reused++;
      else {
        indexed = await indexSource(source, digest);
        reindexed++;
      }
      nextIndexes.set(source.sourceId, indexed);
      documents.set(source.sourceId, { sourceId: source.sourceId, sourceType: source.sourceType,
        version: source.version, digest, decisionId: decision.decisionId, title: source.title,
        sensitivity: source.sensitivity });
    }

    const indexes = [...nextIndexes.values()];
    const allUnits = indexes.flatMap((index) => index.units);
    const units = checkDependencies(allUnits);
    const ids = new Set(units.map((unit) => unit.knowledge_id));
    const unresolved = indexes.flatMap((index) => index.unresolved);
    const entities = indexes.flatMap((index) => index.entities).filter((entity) => ids.has(entity.evidenceId));
    const entityIds = new Set(entities.map((entity) => entity.id));
    const edges = indexes.flatMap((index) => index.edges).filter((edge) => {
      if (!ids.has(edge.evidenceId)) return false;
      if (entityIds.has(edge.from) && entityIds.has(edge.to) && (!edge.toEvidenceId || ids.has(edge.toEvidenceId))) return true;
      unresolved.push({ ...edge, reason: 'UNVERIFIED_RELATIONSHIP_ENDPOINT' });
      return false;
    });
    const orderedSources = [...documents.values()].sort((a, b) => a.sourceId.localeCompare(b.sourceId));
    const id = await contentHash({ projectId: scope.projectId, kind: scope.kind,
      requiredCanonVersion: registry.requiredCanonVersion, sources: orderedSources });
    requireKnowledge((active?.id ?? null) === expectedSnapshotId, 'SNAPSHOT_CHANGED', 'Snapshot aktif berubah sebelum aktivasi.');
    currentRegistry = registry;
    if (active?.id === id) return active;
    const snapshot = freezeRecord({
      id, revision: ++revision, projectId: scope.projectId, kind: scope.kind,
      requiredCanonVersion: registry.requiredCanonVersion,
      detectedCanonVersion: orderedSources.find((source) => source.sourceType === 'STORY_BIBLE')?.version ?? null,
      integrity: 'VERIFIED_REGISTRY_AND_SHA256', sources: orderedSources,
      units, entities, relationships: edges, unresolved,
      conflicts: claimsConflict(units, edges),
      indexing: { reused, reindexed, invalidated: allUnits.filter((unit) => !ids.has(unit.knowledge_id)).map((unit) => unit.knowledge_id) }
    });
    sourceIndexes = nextIndexes;
    snapshots.set(id, snapshot);
    active = snapshot;
    return snapshot;
  }

  return Object.freeze({ projectId: scope.projectId, kind: scope.kind, activate, getActive: () => active,
    getSnapshot: (id) => snapshots.get(id) ?? null,
    assertCurrent(snapshot) {
      requireKnowledge(snapshot && active?.id === snapshot.id && active.revision === snapshot.revision,
        'SNAPSHOT_CHANGED', 'Snapshot berubah. Mulai ulang workflow untuk kompilasi ulang.');
    }
  });
}

export function traverseRelationships(snapshot, entityIds, { clocks = {}, canRead = () => false, depth = 2 } = {}) {
  const visited = new Set(entityIds);
  const edges = new Set();
  let frontier = new Set(entityIds);
  for (let step = 0; step < depth && frontier.size; step++) {
    const next = new Set();
    for (const edge of snapshot.relationships) {
      if (!canRead(edge.evidenceId) || !isTemporallyVisible(edge.temporal, clocks) ||
          (edge.toEvidenceId && !canRead(edge.toEvidenceId))) continue;
      if (!frontier.has(edge.from) && !frontier.has(edge.to)) continue;
      edges.add(edge);
      for (const id of [edge.from, edge.to]) {
        if (!visited.has(id)) next.add(id);
        visited.add(id);
      }
    }
    frontier = next;
  }
  return { entityIds: [...visited], relationships: [...edges] };
}

export function knowledgeDependents(snapshot, knowledgeId) {
  const found = new Set([knowledgeId]);
  let size;
  do {
    size = found.size;
    for (const unit of snapshot.units) {
      if (unit.derived_from.some((dep) => found.has(dep.knowledge_id))) found.add(unit.knowledge_id);
    }
    for (const edge of snapshot.relationships) {
      if (edge.type === 'DEPENDS_ON' && found.has(edge.toEvidenceId)) found.add(edge.evidenceId);
    }
  } while (found.size > size);
  found.delete(knowledgeId);
  return [...found];
}
