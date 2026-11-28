import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const TWWriterEngine = require('../js/writer-engine.js');

test('createHistoryStack supports undo, redo, branching, and duplicate suppression', () => {
  const hist = TWWriterEngine.createHistoryStack('Paragraf satu.', 20);
  assert.equal(hist.canUndo(), false);
  assert.equal(hist.canRedo(), false);

  assert.equal(hist.push('Paragraf satu.'), false);
  assert.equal(hist.push('Paragraf satu.\nParagraf dua.'), true);
  assert.equal(hist.push('Paragraf satu.\nParagraf dua.\nParagraf tiga.'), true);

  assert.equal(hist.canUndo(), true);
  assert.equal(hist.undo(), 'Paragraf satu.\nParagraf dua.');
  assert.equal(hist.canRedo(), true);
  assert.equal(hist.undo(), 'Paragraf satu.');
  assert.equal(hist.canUndo(), false);

  assert.equal(hist.redo(), 'Paragraf satu.\nParagraf dua.');
  hist.push('Cabang revisi baru.');
  assert.equal(hist.canRedo(), false);
  assert.equal(hist.current(), 'Cabang revisi baru.');
});

test('computeLineDiff accurately detects added, removed, and unchanged lines with word delta', () => {
  const before = 'Angin laut menyapu dermaga.\nDia menatap dengan tatapan dingin.\nLampu pelabuhan berkedip.';
  const after = 'Angin laut menyapu dermaga.\nIa menatap lurus ke ujung dermaga.\nLampu pelabuhan berkedip.\nSuara mesin kapal memecah sunyi.';

  const diff = TWWriterEngine.computeLineDiff(before, after);
  assert.equal(diff.hasChanges, true);
  assert.equal(diff.unchangedLines, 2);
  assert.equal(diff.removedLines, 1);
  assert.equal(diff.addedLines, 2);
  assert.equal(diff.deltaWords, diff.afterWords - diff.beforeWords);
  assert.ok(diff.chunks.some((c) => c.type === 'del' && c.text.includes('menatap dengan tatapan')));
  assert.ok(diff.chunks.some((c) => c.type === 'add' && c.text.includes('Suara mesin kapal')));

  const same = TWWriterEngine.computeLineDiff(before, before);
  assert.equal(same.hasChanges, false);
  assert.equal(same.addedLines, 0);
  assert.equal(same.removedLines, 0);
});

test('addRevisionEntry maintains newest-first bounded history and computes word count', () => {
  let list = [];
  list = TWWriterEngine.addRevisionEntry(list, { label: 'Versi 1', kind: 'auto', content: 'Satu dua tiga.' }, 5);
  list = TWWriterEngine.addRevisionEntry(list, { label: 'Snapshot 2', kind: 'snapshot', content: 'Satu dua tiga empat lima.' }, 5);
  assert.equal(list.length, 2);
  assert.equal(list[0].label, 'Snapshot 2');
  assert.equal(list[0].words, 5);
  assert.equal(list[1].words, 3);
});

test('hasRecoverableDraft detects newer unsaved local drafts and ignores stale or identical ones', () => {
  const persisted = { content: 'Draf tersimpan', updatedAt: '2026-11-28T02:00:00.000Z' };
  const newer = { content: 'Draf tersimpan dengan kalimat tambahan', savedAt: '2026-11-28T02:05:00.000Z' };
  const older = { content: 'Draf lama', savedAt: '2026-11-28T01:55:00.000Z' };
  const identical = { content: 'Draf tersimpan', savedAt: '2026-11-28T02:05:00.000Z' };

  assert.equal(TWWriterEngine.hasRecoverableDraft(persisted, newer), true);
  assert.equal(TWWriterEngine.hasRecoverableDraft(persisted, older), false);
  assert.equal(TWWriterEngine.hasRecoverableDraft(persisted, identical), false);
});

test('formatChapterExportMarkdown preserves agreed chapter markdown export format', () => {
  const md = TWWriterEngine.formatChapterExportMarkdown(
    'N001',
    { title: 'Kehidupan yang Pernah Dijalani', timelineNote: '2 Juli 2026', content: 'Paragraf pembuka.' },
    { title: 'Fallback' }
  );
  assert.equal(md, '# N001 — Kehidupan yang Pernah Dijalani\n\n_2 Juli 2026_\n\nParagraf pembuka.\n');
});
