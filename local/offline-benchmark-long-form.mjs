import { isDeepStrictEqual } from 'node:util';
import { freezeRecord } from '../worker/agent-profiles.js';
import { sha256 } from './intelligence-store.mjs';
import { LONG_FORM_LEVELS, LONG_FORM_MATERIAL, writeBeat } from './benchmark-data/long-form.mjs';

const count = (text) => text.trim().split(/\s+/u).filter(Boolean).length;
const records = freezeRecord(Object.fromEntries(LONG_FORM_MATERIAL.map(([title, protagonist, objective, kind, beats], index) => {
  const level = 'LF-' + Math.floor(index / 2);
  const id = 'DS-07-case-' + String(index + 1).padStart(2, '0');
  const sceneWidth = index < 2 ? 1 : index < 6 ? 2 : 6;
  const sceneStarts = beats.filter((_, i) => i % sceneWidth === 0);
  const sceneData = sceneStarts.map((_, i) => {
    const sceneBeats = beats.slice(i * sceneWidth, (i + 1) * sceneWidth);
    const pov = index === 1 && i === 1 ? 'Sela' : protagonist;
    const depth = index < 2 ? 2 : index < 6 ? 3 : 4;
    return {
      id: id + '/scene-' + (i + 1), pov, clock: i + 1,
      entry: i ? 'AUDITED_' + i : 'RECEIVED', exit: 'AUDITED_' + (i + 1), emotionalBeat: ['WAIT', 'DOUBT', 'DECIDE', 'CLOSE'][i % 4],
      text: sceneBeats.map((beat) => writeBeat(kind, pov, beat, depth)).join('\n\n'),
      requiredEvent: sceneBeats.at(-1)[3] + '.'
    };
  });
  const text = sceneData.map(({ text: scene }) => scene).join('\n\n');
  let offset = 0;
  const scenes = sceneData.map(({ text: scene, requiredEvent, ...binding }, index) => {
    const start = offset, end = start + scene.length, eventStart = start + scene.indexOf(requiredEvent);
    offset = end + 2;
    return { ...binding, start, end, hash: sha256(scene), words: count(scene),
      position: index === 0 ? 'BEGINNING' : index === sceneData.length - 1 ? 'END' : 'MIDDLE',
      event: { id: binding.id + '/event', start: eventStart, end: eventStart + requiredEvent.length, hash: sha256(requiredEvent) } };
  });
  const artifact = { id: id + '/reference', version: 1, hash: sha256(text), text, finishReason: 'stop', scenes };
  const sourceSnapshot = sha256(JSON.stringify([id, title, objective, scenes.map(({ event }) => event)]));
  if (count(text) < LONG_FORM_LEVELS[level][0] || count(text) > LONG_FORM_LEVELS[level][1]) {
    throw new Error('Long-form length out of contracted range for ' + id + ': ' + count(text));
  }
  return [id, { fixtureId: id, title, objective, level, sourceSnapshot, artifact,
    provenance: 'ORIGINAL_SYNTHETIC_REFERENCE', rubricAssessment: 'PENDING_HUMAN_CALIBRATION' }];
})));

export function longFormReference(fixtureId) {
  return records[fixtureId] ?? null;
}

export function evaluateLongForm(fixtureId, artifact, sourceSnapshot) {
  const contract = longFormReference(fixtureId);
  if (!contract || typeof artifact?.text !== 'string') return { pass: false, issues: ['REFERENCE_MISSING'] };
  const issues = [];
  const reference = contract.artifact;
  const words = count(artifact.text);
  const [min, max] = LONG_FORM_LEVELS[contract.level];
  if (words < min || words > max) issues.push('WORD_RANGE');
  if (artifact.finishReason !== 'stop') issues.push('TRUNCATED');
  if (artifact.id !== reference.id || artifact.version !== reference.version || sourceSnapshot !== contract.sourceSnapshot ||
      artifact.hash !== sha256(artifact.text) || artifact.hash !== reference.hash) issues.push('INTEGRITY_BINDING');
  const segments = reference.scenes.map((scene, index) => {
    const declared = artifact.scenes?.[index];
    const { event } = scene;
    const coherent = index === 0 || scene.entry === reference.scenes[index - 1].exit;
    const evidence = sha256(artifact.text.slice(event.start, event.end)) === event.hash;
    const complete = isDeepStrictEqual(declared, scene) && coherent && evidence &&
      sha256(artifact.text.slice(scene.start, scene.end)) === scene.hash;
    if (!complete) issues.push('SCENE_UNVERIFIED:' + scene.id);
    return { id: scene.id, position: scene.position, artifact: { id: artifact.id, version: artifact.version, hash: artifact.hash },
      sourceSnapshot, pov: scene.pov, entry: scene.entry, exit: scene.exit, emotionalBeat: scene.emotionalBeat,
      evidence: complete ? event : null, complete, literaryScores: null, literaryAssessment: 'PENDING_HUMAN_CALIBRATION' };
  });
  if (artifact.scenes?.length !== reference.scenes.length) issues.push('SCENE_COUNT');
  const normalizedParagraphs = artifact.text.split(/\n\n+/u).map((segment) => segment.replace(/\s+/gu, ' ').trim());
  return { pass: !issues.length, issues, words, level: contract.level, segments,
    diagnostics: { duplicateParagraphs: normalizedParagraphs.length - new Set(normalizedParagraphs).size },
    semanticVerification: 'NOT_EVALUATED', literaryScores: null };
}

export const LF4_EXTENSION = freezeRecord({
  level: 'LF-4', status: 'EXTENSION_CONTRACT', chapterRefs: ['id', 'version', 'hash', 'sourceSnapshot'],
  continuityRefs: ['previousChapterRef', 'verifiedExitState', 'verifiedEntryState'],
  evaluation: ['BEGINNING', 'MIDDLE', 'END', 'DISTRIBUTED'], inferenceAuthorized: false
});
