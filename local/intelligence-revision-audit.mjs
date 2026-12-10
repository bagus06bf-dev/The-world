import { isDeepStrictEqual } from 'node:util';
import { sha256 } from './intelligence-store.mjs';
import { checkManuscriptAnchor, manuscriptAnchor } from './intelligence-guardian.mjs';
import { applyEditorialPatch, validateDirectorStructure } from './intelligence-editorial.mjs';

const maxCells = 4_000_000;
const integrity = (record) => record?.hash === sha256(JSON.stringify(record?.payload ?? null));
const artifactRef = (artifact) => ({ id: artifact?.id, version: artifact?.version, hash: artifact?.hash });
function offsets(symbols) {
  const result = [0];
  for (const symbol of symbols) result.push(result.at(-1) + symbol.length);
  return result;
}

function matrix(left, right, reverse) {
  const columns = right.length + 1;
  const cells = new Uint32Array((left.length + 1) * columns);
  const read = (i, j) => cells[i * columns + j];
  const set = (i, j, value) => { cells[i * columns + j] = value; };
  if (reverse) {
    for (let i = left.length - 1; i >= 0; i--) for (let j = right.length - 1; j >= 0; j--) {
      set(i, j, left[i] === right[j] ? read(i + 1, j + 1) + 1 : Math.max(read(i + 1, j), read(i, j + 1)));
    }
  } else {
    for (let i = 1; i <= left.length; i++) for (let j = 1; j <= right.length; j++) {
      set(i, j, left[i - 1] === right[j - 1] ? read(i - 1, j - 1) + 1 : Math.max(read(i - 1, j), read(i, j - 1)));
    }
  }
  return read;
}

function horizontalSpacingDiff(before, after, boundaries) {
  const original = before.split(/([ \t]+)/u);
  const revised = after.split(/([ \t]+)/u);
  if (original.length !== revised.length) return null;
  const changes = [];
  let offset = 0;
  for (let i = 0; i < original.length; i++) {
    const old = original[i];
    const next = revised[i];
    if (old !== next) {
      if (i % 2 === 0) return null;
      changes.push({ start: offset, end: offset + old.length, before: old, after: next });
    }
    offset += old.length;
  }
  return { changes, mapRange(start, end) {
    if (end <= start || !boundaries.has(start) || !boundaries.has(end)) return null;
    let shift = 0;
    for (const change of changes) {
      if (change.start >= end) break;
      if (change.end > start) return null;
      shift += change.after.length - change.before.length;
    }
    return { start: start + shift, end: end + shift };
  } };
}

export function independentTextDiff(before, after) {
  const left = [...before], right = [...after];
  const leftOffsets = offsets(left), rightOffsets = offsets(right);
  if (before === after) return { changes: [], mapRange: (start, end) =>
    leftOffsets.includes(start) && leftOffsets.includes(end) ? { start, end } : null };
  // For a long chapter, independently prove spacing-only edits in linear space.
  // Leave other oversized diffs unverified until a suitable diff is available.
  if ((left.length + 1) * (right.length + 1) > maxCells) return horizontalSpacingDiff(before, after, new Set(leftOffsets));
  const suffix = matrix(left, right, true);
  const prefix = matrix(left, right, false);
  const length = suffix(0, 0);
  let i = 0, j = 0;
  const changes = [];
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      i++;
      j++;
      continue;
    }
    const start = i, inserted = j;
    while ((i < left.length || j < right.length) && (i === left.length || j === right.length || left[i] !== right[j])) {
      if (i < left.length && (j === right.length || suffix(i + 1, j) >= suffix(i, j + 1))) i++;
      else j++;
    }
    changes.push({ start: leftOffsets[start], end: leftOffsets[i],
      before: before.slice(leftOffsets[start], leftOffsets[i]), after: after.slice(rightOffsets[inserted], rightOffsets[j]) });
  }
  function mapRange(start, end) {
    const first = leftOffsets.indexOf(start), last = leftOffsets.indexOf(end);
    if (first < 0 || last <= first) return null;
    let firstTarget = null, previous = null;
    for (let source = first; source < last; source++) {
      let target = null;
      for (let revised = 0; revised <= right.length; revised++) {
        if (prefix(source, revised) + suffix(source + 1, revised) === length) return null;
        if (revised < right.length && left[source] === right[revised] &&
            prefix(source, revised) + 1 + suffix(source + 1, revised + 1) === length) {
          if (target !== null) return null;
          target = revised;
        }
      }
      if (target === null || previous !== null && target !== previous + 1) return null;
      firstTarget ??= target;
      previous = target;
    }
    return { start: rightOffsets[firstTarget], end: rightOffsets[previous + 1] };
  }
  return { changes, mapRange };
}

export function verifyEditorialRevision({ original, revised, patch, report, pkg, blueprint, taskId, policy, authorized }) {
  const errors = [];
  const hashOk = integrity(original) && integrity(revised);
  const correctSnapshot = (record) => isDeepStrictEqual(record?.payload.sourceSnapshot,
    { id: pkg.sourceSnapshot.id, revision: pkg.sourceSnapshot.revision });
  if (!hashOk) errors.push('ARTIFACT_CONTENT_HASH');
  if (!correctSnapshot(original) || !correctSnapshot(revised)) errors.push('ARTIFACT_SNAPSHOT');
  const changedVersion = original?.id !== revised?.id;
  if (!original || !revised || original.workflow_id !== revised.workflow_id ||
      (changedVersion && (revised.parent_id !== original.id || revised.version <= original.version ||
        !patch || revised.task_id !== report?.task_id || patch.task_id !== report?.task_id))) errors.push('ARTIFACT_LINEAGE');
  const details = report?.payload;
  const declaredPatch = patch?.payload;
  const changeType = details?.changeType ?? null;
  if (!integrity(report) || !correctSnapshot(report) || details?.baseArtifact?.id !== original?.id ||
      details?.baseArtifact?.version !== original?.version || details?.baseArtifact?.hash !== original?.hash ||
      details?.revisedArtifact?.id !== revised?.id || details?.revisedArtifact?.version !== revised?.version ||
      details?.revisedArtifact?.hash !== revised?.hash || (details?.patchId ?? null) !== (patch?.id ?? null) ||
      (declaredPatch?.changeType ?? null) !== changeType || patch && (!integrity(patch) || !correctSnapshot(patch))) errors.push('REPORT_BINDING');
  const before = original?.payload.text, after = revised?.payload.text;
  const textDiff = hashOk && typeof before === 'string' && typeof after === 'string' ? independentTextDiff(before, after) : null;
  if (!textDiff) errors.push('DIFF_INCOMPLETE');
  if (changeType === 'CT-04') {
    try {
      const rearrangement = validateDirectorStructure(original, declaredPatch.sceneOrder, blueprint, authorized.scope);
      if (declaredPatch.baseId !== original.id || declaredPatch.baseVersion !== original.version ||
          declaredPatch.baseHash !== original.hash || rearrangement.text !== after) errors.push('UNREPORTED_TEXT_CHANGE');
    } catch {
      errors.push('INVALID_STRUCTURAL_PATCH');
    }
  } else if (textDiff) {
    const inScope = ({ start, end }) => authorized.regions.some((region) => start >= region.start && end <= region.end &&
      (start < end || start < region.end));
    try {
      if (declaredPatch?.edits?.some((change) => !inScope(change)) || textDiff.changes.some((change) => !inScope(change))) errors.push('OUT_OF_SCOPE_CHANGE');
      const replayed = declaredPatch ? applyEditorialPatch(original, declaredPatch) : before;
      if (replayed !== after || declaredPatch?.edits?.some(({ start, end, text }) => before.slice(start, end) === text)) {
        errors.push('UNREPORTED_OR_FALSE_CHANGE');
      }
    } catch {
      errors.push('INVALID_PATCH_ANCHOR');
    }
  }
  if (hashOk) {
    const actualMetadataChanges = ['pov', 'claims', 'delta'].filter((field) => !isDeepStrictEqual(original.payload[field], revised.payload[field]));
    const declared = declaredPatch?.metadataChanges ?? {};
    if (!isDeepStrictEqual(actualMetadataChanges.sort(), Object.keys(declared).sort()) ||
        actualMetadataChanges.some((field) => !isDeepStrictEqual(declared[field]?.before, original.payload[field]) ||
          !isDeepStrictEqual(declared[field]?.after, revised.payload[field])) ||
        actualMetadataChanges.length && changeType !== 'CT-05') errors.push('UNREPORTED_METADATA_CHANGE');
  }

  const protection = (original?.payload.protectedRegions ?? []).map(({ id, start, end, hash }, index) => {
    const anchor = manuscriptAnchor(original, start, end);
    const valid = checkManuscriptAnchor({ start, end, hash: hash ?? anchor.hash }, original);
    const mapped = valid && textDiff?.mapRange(start, end);
    const touchesBoundary = [...(declaredPatch?.edits ?? []), ...(textDiff?.changes ?? [])]
      .some((edit) => edit.start === start && edit.end === start);
    const pass = !!mapped && !touchesBoundary && sha256(after.slice(mapped.start, mapped.end)) === anchor.hash;
    return { id: id ?? 'protected-' + index, original: artifactRef(original), originalAnchor: anchor,
      policy: 'NO_EDITOR_MUTATION', scopeRelationship: authorized.regions.some((region) =>
        start >= region.start && end <= region.end) ? 'WITHIN_REVIEW_SCOPE' : 'OUTSIDE_REVIEW_SCOPE',
      revisedAnchor: mapped ? { ...mapped, hash: anchor.hash } : null, pass };
  });
  for (const field of original?.payload.protectedFields ?? []) {
    protection.push({ id: 'protected-field:' + field, pass: hashOk && isDeepStrictEqual(original.payload[field], revised.payload[field]) });
  }
  const protectedRegionsPass = protection.every(({ pass }) => pass);
  return { original: artifactRef(original), revised: artifactRef(revised), sourceSnapshot: { id: pkg.sourceSnapshot.id, revision: pkg.sourceSnapshot.revision },
    taskId, policy, verifiedBy: 'AGT-05', editorialReportId: report?.id, patchId: patch?.id ?? null,
    authorizedScope: authorized, findingReferences: details?.findingReferences ?? [],
    diff: textDiff?.changes ?? [], textVerification: errors.length ? 'FAIL' : 'PASS', errors, protection, protectedRegionsPass,
    semanticVerification: 'DEFERRED_REAL_MODEL_EVALUATION', pass: !errors.length && protectedRegionsPass };
}
