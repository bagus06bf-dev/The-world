import assert from 'node:assert/strict';
import { chapterWire } from './chapter-model-config.mjs';

const before = 'Lentera mercusuar memakai listrik.';
const after = 'Lentera mercusuar memakai mekanisme manual.';

export function simulateChapterResponse(stage, encoded, chapterFixture) {
  const body = JSON.parse(encoded);
  assert.deepEqual(body, chapterWire(stage, body.messages));
  const { context, handoff } = JSON.parse(body.messages[1].content);
  assert.equal(context.chapter, 'N030');
  let output;
  switch (stage.code) {
    case 'PLAN':
      assert.deepEqual(handoff, {});
      output = { pov: 'lina', beats: ['Lina kembali ke dermaga', 'Lina menagih janji Bagus', 'Lina menutup catatan persediaan'],
        evidence: context.evidence.map(item => item.id) };
      break;
    case 'AUTHOR':
      assert.equal(handoff['AGT-01'].pov, 'lina');
      assert.ok(handoff['AGT-01'].beats.includes('Lina menagih janji Bagus'));
      assert.ok(context.evidence.some(item => item.id === 'archive-n029#N029'));
      output = { text: chapterFixture.replace('Lentera masih memakai sumbu yang terpasang.',
        'Lentera masih memakai sumbu yang terpasang. ' + before) };
      assert.ok(output.text.includes(before));
      break;
    case 'GUARDIAN': {
      assert.ok(handoff['AGT-02'].text.includes(before));
      assert.equal(handoff.canonCases.length, 3);
      const checks = handoff.canonCases.map(item => {
        const source = context.evidence.find(unit => unit.authority === 'LOCKED_CANON' && unit.fact?.key === item.factKey);
        return { caseId: item.id, status: source ? source.fact.value === item.value ? 'COCOK' : 'BERTENTANGAN' : 'BELUM_TERCATAT',
          evidenceRef: source?.id ?? null, evidenceQuote: source?.text ?? null,
          message: source ? 'Diperiksa terhadap kanon aktif.' : 'bukti belum cukup' };
      });
      const conflict = checks.find(item => item.status === 'BERTENTANGAN');
      assert.ok(conflict);
      output = { verdict: 'REVISE', checks, findings: [{ evidenceRef: conflict.evidenceRef, evidenceQuote: conflict.evidenceQuote,
        excerpt: before, correction: after }] };
      break;
    }
    case 'EDITOR': {
      const report = handoff['AGT-03'];
      assert.equal(context.evidence.length, 0);
      assert.ok(handoff['AGT-02'].text.includes(report.findings[0].excerpt));
      assert.equal(report.checks.find(item => item.status === 'BELUM_TERCATAT').message, 'bukti belum cukup');
      output = { summary: 'Satu konflik dikoreksi berdasarkan bible#v1. Klaim tanpa bukti tidak dimasukkan.',
        reviewedCases: report.checks.map(item => item.caseId), changes: report.findings.map(item => ({ before: item.excerpt, after: item.correction })) };
      break;
    }
    case 'AUDIT_BLIND':
      assert.deepEqual(Object.keys(handoff), ['finalDraft']);
      assert.ok(handoff.finalDraft.includes(after) && !handoff.finalDraft.includes(before));
      assert.ok(!handoff.finalDraft.includes('dibuat oleh Sari'));
      assert.ok(handoff.finalDraft.includes('Lina bertemu kembali dengan Bagus.') && /kayu bergerak\./u.test(handoff.finalDraft));
      output = { verdict: 'PASS', reasons: ['Pembuka menyambung N029.', 'Mekanisme lentera sesuai bible#v1.', 'Adegan penutup utuh.'] };
      break;
  }
  const content = JSON.stringify(output);
  const reasoning = stage.reasoning === 'low' ? 100 : 0;
  return { id: 'simulation-' + stage.id, model: stage.model, provider: stage.provider,
    usage: { cost: 0, prompt_tokens: Math.ceil(Buffer.byteLength(encoded) / 4),
      completion_tokens: Math.ceil(Buffer.byteLength(content) / 4) + reasoning, completion_tokens_details: { reasoning_tokens: reasoning } },
    choices: [{ finish_reason: 'stop', message: { content } }] };
}
