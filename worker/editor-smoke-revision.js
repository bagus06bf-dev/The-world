import { validateBenchmarkStructuredOutput } from './ai-structured-output.js';

export const MIRA_EDITOR_SMOKE_FIXTURE_ID = 'Q2-EDITOR-MIRA-01';

export const MIRA_EDITOR_SMOKE_FIXTURE = Object.freeze({
  id: MIRA_EDITOR_SMOKE_FIXTURE_ID,
  role: 'editor',
  syntheticOnly: true,
  structuredRequired: true,
  canonFacts: Object.freeze(['Di laci ada satu kunci.']),
  requiredMarkers: Object.freeze(['satu kunci']),
  inputDraft: 'Mira membuka laci meja. Di dalamnya ada tiga kunci. Ia menutup laci.',
  approvedEdit: Object.freeze({ before: 'tiga', after: 'satu' })
});

export function buildEditorSmokePrompt(fixture) {
  return [
    `Fixture ${fixture.id}: ${fixture.canonFacts.join(' ')}`,
    `Draf: ${fixture.inputDraft}`,
    `Bagian yang boleh diubah: ${JSON.stringify(fixture.approvedEdit.before)}`,
    'Ubah hanya bagian yang ditandai agar sesuai dengan fakta acuan. Salin teks di luar bagian itu persis.',
    'Jangan tambahkan kejadian, tindakan, deskripsi, atau kesimpulan.',
    'Kembalikan JSON dengan agentId, summary, dan proposedText berisi seluruh draf yang sudah dikoreksi.'
  ].join('\n');
}

export function evaluateEditorSmokeProposal(fixture, outputText) {
  const { valid, errors, parsed } = validateBenchmarkStructuredOutput(fixture, outputText);
  const { before, after } = fixture.approvedEdit;
  const draft = fixture.inputDraft;
  const start = draft.indexOf(before);
  // The approved span must identify one place in the original draft.
  const expected = before && before !== after && start >= 0 && draft.lastIndexOf(before) === start
    ? draft.slice(0, start) + after + draft.slice(start + before.length)
    : null;
  const proposal = valid && expected !== null && parsed.proposedText === expected
    ? { fixtureId: fixture.id, proposedText: expected }
    : null;
  return { valid, errors, proposal };
}
