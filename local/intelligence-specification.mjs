import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AGENT_CONSTITUTION, QUALITY_WEIGHTS, freezeRecord } from '../worker/agent-profiles.js';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function loadPackage(directory, manifestHash, size) {
  const root = new URL('../docs/specifications/' + directory + '/', import.meta.url);
  const read = (path) => readFileSync(new URL(path, root));
  const manifestBytes = read('manifest.json');
  if (sha256(manifestBytes) !== manifestHash) throw new Error('Verified specification manifest changed: ' + directory);
  const manifest = JSON.parse(manifestBytes);
  const files = new Map(manifest.files.map((file) => [file.path, file]));
  if (files.size !== size || manifest.files.length !== size) throw new Error('Specification inventory mismatch: ' + directory);
  const texts = new Map();
  for (const [path, file] of files) {
    const bytes = read(path);
    if (bytes.length !== file.bytes || sha256(bytes) !== file.sha256) throw new Error('Specification source did not verify: ' + path);
    if (!path.endsWith('.zip')) texts.set(path, bytes.toString('utf8'));
  }
  return { directory, manifestHash, manifest, files, texts };
}

const historical = loadPackage('master-ai-intelligence-v1.0',
  'c38c0c7f27e61b1840adaa74b723eb9decc4a624758b7c06bfdd894e3c3e7b1d', 25);
const replacement = loadPackage('director-author-official-replacement-v1.1',
  'ad1bbdd6e63ea61d236a0c97a4c42ea8c8488966bc2bc93b5fa85d84af85f508', 13);
const { manifest, files, texts: content } = historical;
const packageHash = '1bb355e6bed55a63e67919cc8b3d6e2aaee9fe03f92bfbb12d6477195d985c23';

const promptAuthority = {
  director: 'PROVISIONAL_IMPLEMENTATION',
  author: 'PROVISIONAL_IMPLEMENTATION',
  guardian: 'APPROVED_CONVERSATION_TRANSCRIPTION',
  editor: 'APPROVED_CONVERSATION_TRANSCRIPTION',
  auditor: 'APPROVED_CONVERSATION_TRANSCRIPTION',
  'collaboration-policy': 'APPROVED_CONVERSATION_TRANSCRIPTION'
};

const archivedPrompts = Object.fromEntries(Object.entries(promptAuthority).map(([key, status]) => {
  const path = 'prompts/' + key + '-v1.0.md';
  return [key, { status, path, sha256: files.get(path).sha256, version: '1.0', package: historical.directory }];
}));
const replacedSpecs = { director: 'TW-AGT-003', author: 'TW-AGT-004' };
const activeReplacements = Object.fromEntries(Object.entries(replacedSpecs).map(([role, specificationId]) => {
  const path = 'specifications/' + specificationId + '-v1.1.md';
  const prompt = 'prompts/' + role + '-system-prompt-v1.1.md';
  return [role, {
    specificationId, version: replacement.manifest.packageVersion, package: replacement.directory,
    status: replacement.manifest.approvalStatus, sourceType: replacement.manifest.sourceType,
    path, sha256: replacement.files.get(path).sha256,
    prompt: { path: prompt, sha256: replacement.files.get(prompt).sha256 },
    supersedes: { version: '1.0', path: 'specifications/' + specificationId + '.md',
      sha256: files.get('specifications/' + specificationId + '.md').sha256,
      sourceStatus: manifest.source_status[specificationId] }
  }];
}));

export const SPECIFICATION_REGISTRY = freezeRecord({
  version: manifest.version, sourceCompleteness: manifest.status,
  approval: 'PROJECT_OWNER_APPROVED_SPECIFICATIONS',
  baselineCommit: manifest.baseline_commit, archiveSha256: packageHash, manifestSha256: historical.manifestHash,
  archivedSourceStatuses: manifest.source_status,
  sourceStatuses: { ...manifest.source_status,
    ...Object.fromEntries(Object.values(activeReplacements).map(({ specificationId, status }) => [specificationId, status])) },
  replacement: {
    version: replacement.manifest.packageVersion, status: replacement.manifest.approvalStatus,
    sourceType: replacement.manifest.sourceType, historicalRecovery: replacement.manifest.historicalRecovery,
    baselineCommit: 'cc34c9ae0e40261040090495c481dfea1206d88d', package: replacement.directory,
    archiveSha256: 'dd243be95443d98761247649e7224fbbb11a29906e031b061b00f18a723356e6',
    manifestSha256: replacement.manifestHash, approvalRef: 'APPROVAL_REGISTRY.md', provenanceRef: 'PROVENANCE.md',
    activeByRole: activeReplacements
  },
  archivedPrompts,
  prompts: Object.fromEntries(Object.entries(archivedPrompts).map(([key, historicalPrompt]) => {
    const active = activeReplacements[key];
    return [key, active ? { ...active.prompt, status: active.status, sourceType: active.sourceType,
      version: active.version, specificationId: active.specificationId, package: active.package } : historicalPrompt];
  }))
});

export function specificationPrompt(key) {
  const entry = Object.hasOwn(SPECIFICATION_REGISTRY.prompts, key) && SPECIFICATION_REGISTRY.prompts[key];
  if (!entry) throw new Error('Unknown specification prompt');
  return (entry.package === replacement.directory ? replacement.texts : content).get(entry.path);
}

function tableRows(path) {
  return content.get(path).split(/\r?\n/).filter((line) => line.startsWith('|'))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
}

const ac = tableRows('specifications/TW-AGT-001.md').filter(([id]) => /^AC-\d{2}$/.test(id))
  .map(([id, rule]) => ({ id, rule }));
if (JSON.stringify(ac) !== JSON.stringify(AGENT_CONSTITUTION)) throw new Error('AC baseline differs from verified specification');

const policyRows = tableRows('governance/constitutions.md');
export const CONSTITUTIONS = freezeRecord(Object.fromEntries([['EC', 12], ['AUC', 14], ['MCC', 15]].map(([prefix, count]) => {
  const rows = policyRows.filter(([id]) => id.startsWith(prefix + '-')).map(([id, principle, rule]) => ({ id, principle, rule }));
  if (rows.length !== count || rows.some(({ id }, i) => id !== prefix + '-' + String(i + 1).padStart(2, '0'))) {
    throw new Error('Constitution does not match the verified inventory: ' + prefix);
  }
  return [prefix, rows];
})));

const weightRows = tableRows('evaluation/quality-rubrics.md');
const rolePrefixes = { Guardian: 'CG', Editor: 'ED', Auditor: 'AUD', Collective: 'MAC' };
function subthresholds(prefix, text) {
  if (!prefix) return null;
  return Object.fromEntries(text.split(';').flatMap((segment) => {
    const [codes, minimum] = segment.trim().split(' ≥');
    return codes.split(',').flatMap((code) => {
      const match = /^(?:[A-Z]+-)?Q(\d{2})(?:–(\d{2}))?$/.exec(code.trim());
      if (!match || !/^\d+$/.test(minimum)) throw new Error('Unknown qualification threshold: ' + segment);
      const start = Number(match[1]);
      const end = Number(match[2] ?? match[1]);
      return Array.from({ length: end - start + 1 }, (_, i) => [prefix + '-Q' + String(start + i).padStart(2, '0'), Number(minimum)]);
    });
  }));
}

export const ARCHIVED_QUALIFICATION_RUBRICS = freezeRecord(Object.fromEntries(
  tableRows('evaluation/qualification-thresholds.md').filter(([, minimum]) => /^≥\d+$/.test(minimum))
    .map(([role, minimum, published]) => {
      const prefix = rolePrefixes[role];
      const weights = prefix ? weightRows.filter(([id]) => id.startsWith(prefix + '-Q'))
        .map(([id, criterion, weight]) => ({ id, criterion, weight: Number.parseInt(weight) })) : null;
      const thresholds = subthresholds(prefix, published);
      if (weights && (weights.length !== 10 || weights.reduce((sum, row) => sum + row.weight, 0) !== 100 ||
        Object.keys(thresholds).some((key) => !weights.some((row) => row.id === key)))) {
        throw new Error('Invalid role rubric in verified specification: ' + role);
      }
      return [role, { minimum: Number(minimum.slice(1)), weights, subdimensions: thresholds }];
    })
));

const replacementJson = (path) => JSON.parse(replacement.texts.get('evaluation/' + path + '-v1.1.json'));
const replacedWeights = replacementJson('quality-rubrics');
const replacedThresholds = replacementJson('qualification-thresholds');
const replacementRoles = {
  Director: { prefix: 'DIR', role: 'director' },
  Author: { prefix: 'AUT', role: 'author' }
};
const replacementRubrics = Object.fromEntries(Object.entries(replacementRoles).map(([key, { prefix, role }]) => {
  const weights = replacedWeights[prefix];
  const thresholds = replacedThresholds[prefix];
  const score = (value) => Number.isInteger(value) && value >= 0 && value <= 100;
  if (weights.length !== 10 || weights.some(({ id, weight }, index) =>
      id !== prefix + '-Q' + String(index + 1).padStart(2, '0') || !Number.isInteger(weight) || weight <= 0) ||
      weights.reduce((sum, row) => sum + row.weight, 0) !== 100 || !score(thresholds.overallMinimum) ||
      thresholds.excellent !== undefined && (!score(thresholds.excellent) || thresholds.excellent < thresholds.overallMinimum) ||
      Object.entries(thresholds.subthresholds).some(([id, minimum]) => !score(minimum) || !weights.some((row) => row.id === id)) ||
      !Array.isArray(thresholds.zeroTolerance) || new Set(thresholds.zeroTolerance).size !== thresholds.zeroTolerance.length) {
    throw new Error('Invalid replacement qualification policy: ' + key);
  }
  const { specificationId, version, sha256: specificationSha256 } = activeReplacements[role];
  return [key, { specificationId, specificationSha256, benchmarkVersion: version,
    minimum: thresholds.overallMinimum, ...(thresholds.excellent !== undefined ? { excellent: thresholds.excellent } : {}),
    weights, subdimensions: thresholds.subthresholds, zeroTolerance: thresholds.zeroTolerance }];
}));

export const QUALIFICATION_RUBRICS = freezeRecord({ ...ARCHIVED_QUALIFICATION_RUBRICS, ...replacementRubrics });
export const REPLACEMENT_ACCEPTANCE_CRITERIA = freezeRecord(replacementJson('acceptance-criteria'));

const manuscriptKeys = {
  'Canon compliance': 'canonCompliance', 'Narrative continuity': 'narrativeContinuity',
  'Literary prose': 'literaryProse', Characterization: 'characterization', 'POV discipline': 'pov',
  'Emotional depth': 'emotionalDepth', 'Dialogue and subtext': 'dialogueAndSubtext',
  Pacing: 'pacing', 'Diction control': 'diction', 'Outline compliance': 'outlineCompliance'
};
export const MANUSCRIPT_WEIGHTS = freezeRecord(Object.fromEntries(weightRows.filter(([name]) => Object.hasOwn(manuscriptKeys, name))
  .map(([name, weight]) => [manuscriptKeys[name], Number.parseInt(weight)])));
if (JSON.stringify(MANUSCRIPT_WEIGHTS) !== JSON.stringify(QUALITY_WEIGHTS)) throw new Error('Manuscript rubric differs from baseline');

const gates = tableRows('governance/final-quality-gates.md');
export const FINAL_GATES = freezeRecord(gates.filter(([id]) => /^FQG-\d{2}$/.test(id))
  .map(([id, name, requirement]) => ({ id, name, requirement })));
const targetNames = {
  overall: 'Overall manuscript quality', premium: 'Premium chapter target', canon: 'Canon compliance',
  pov: 'POV discipline', continuity: 'Narrative continuity', outline: 'Outline compliance',
  coverage: 'Mandatory audit coverage', criticalFindings: 'Unresolved critical findings',
  majorFindings: 'Unresolved major findings', materialRegressions: 'Unresolved material regressions',
  unauthorizedCanonChanges: 'Unauthorized canon changes'
};
export const GATE_TARGETS = freezeRecord(Object.fromEntries(Object.entries(targetNames).map(([key, label]) => {
  const raw = gates.find(([name]) => name === label)?.[1];
  if (!raw || !/^(?:≥)?\d+(?:\/100|%)?$/.test(raw)) throw new Error('Missing quality gate target: ' + label);
  return [key, parseInt(raw.replace('≥', ''), 10)];
})));
if (FINAL_GATES.length !== 12) throw new Error('Final quality gate inventory differs from specification');

export const COLLABORATION_AUTHORITY = freezeRecord(tableRows('governance/permission-matrix.md')
  .filter((cells) => cells.length === 6 && !['Tindakan', '---'].includes(cells[0])));
