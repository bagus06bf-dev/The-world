import assert from 'node:assert/strict';
import test from 'node:test';
import { MIRA_EDITOR_SMOKE_FIXTURE as fixture, buildEditorSmokePrompt, evaluateEditorSmokeProposal } from '../worker/ai-smoke.js';

test('Editor permits only the approved correction to the key count in Mira’s scene', () => {
  const corrected = 'Mira membuka laci meja. Di dalamnya ada satu kunci. Ia menutup laci.';
  const prompt = buildEditorSmokePrompt(fixture);
  assert.ok(prompt.includes(fixture.inputDraft));
  assert.ok(prompt.includes(fixture.canonFacts[0]));
  assert.match(prompt, /Bagian yang boleh diubah: "tiga"\n/);
  assert.match(prompt, /Salin teks di luar bagian itu persis/);
  assert.ok(!prompt.includes(corrected));

  const evaluate = proposedText => evaluateEditorSmokeProposal(fixture, JSON.stringify({
    agentId: 'editor', summary: 'Jumlah kunci dikoreksi.', proposedText
  }));
  assert.deepEqual(evaluate(corrected).proposal, { fixtureId: fixture.id, proposedText: corrected });

  for (const candidate of [
    fixture.inputDraft,
    'Mira membuka laci meja. Di dalamnya ada dua kunci. Ia menutup laci.',
    'Mira menarik laci meja. Di dalamnya ada satu kunci. Ia menutup laci.',
    'Mira membuka laci meja. Di dalamnya ada satu kunci. Ia menyimpan kunci itu lalu menutup laci.',
    corrected + ' Ia beranjak pergi.'
  ]) {
    const result = evaluate(candidate);
    assert.equal(result.valid, true, 'Candidate is valid JSON for the Editor');
    assert.equal(result.proposal, null, candidate);
  }
});
