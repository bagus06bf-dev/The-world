import assert from 'node:assert/strict';

const string = { type: 'string' };
const choice = (...values) => ({ type: 'string', enum: values });
const array = items => ({ type: 'array', items });
const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const verdicts = ['PASS', 'BLOCK'];
const draftRef = 'draft';
const beatRef = 'plan.beat.';
const canonAuthorities = ['LOCKED_CANON', 'APPROVED_NARRATIVE'];
const requiredEvidence = {
  BAB_UTUH: { draft: 2 }, RENCANA: { draft: 1, plan: 1 }, KANON: { draft: 1, canon: 1 }
};
const required = Object.keys(requiredEvidence);
const topics = [...required, 'KESINAMBUNGAN', 'POV', 'FLKR'];
const additionalTopicEvidence = { draft: 1 };
const sourceNames = { draft: 'draf', plan: 'rencana', canon: 'kanon' };
const minimumExplanationWords = 5;
const minimumQuoteWords = 3;
const maximumQuoteCharacters = 300;
const blockReasonCount = 1;
const evidenceRule = 'Salin setiap kutipan persis dari sumber yang dirujuk, sedikitnya ' + minimumQuoteWords +
  ' kata dan paling banyak ' + maximumQuoteCharacters + ' karakter. Hitung kata sebagai rangkaian huruf atau angka. ' +
  'Setiap kutipan harus langsung mendukung penjelasan. Pilih bagian sumber yang utuh dan relevan, tanpa menambahkan kata hanya untuk memenuhi batas. ' +
  'Jangan sertakan kutipan tambahan jika tidak membantu menjelaskan klaim. Jangan ulang kutipan dalam satu alasan atau antaralasan, termasuk variasi kapitalisasi dan tanda baca.';
const reasonRule = 'Untuk setiap alasan, pilih satu topik dari ' + topics.join(', ') + ' dan tulis penjelasan spesifik dengan sedikitnya ' +
  minimumExplanationWords + ' kata. Jangan ulang topik atau penjelasan, termasuk variasi kapitalisasi dan tanda baca.';
const passRule = 'PASS memerlukan sedikitnya ' + required.length + ' alasan berbeda, masing-masing untuk ' + required.join(', ') +
  '. Bukti minimum per topik adalah ' + Object.entries(requiredEvidence).map(([topic, kinds]) => topic + ' (' +
    Object.entries(kinds).map(([kind, number]) => number + ' kutipan ' + sourceNames[kind]).join(', ') + ')').join(', ') +
  '. Setiap alasan tambahan memerlukan ' + additionalTopicEvidence.draft + ' kutipan draf.';
const blockRule = 'Jika ada masalah utama atau bukti untuk PASS kurang, berikan BLOCK dengan tepat ' + blockReasonCount +
  ' alasan spesifik dan sedikitnya satu kutipan yang sah dari draf, rencana, atau kanon.';

export const reviewerSchema = object({
  verdict: choice(...verdicts),
  reasons: array(object({
    topic: choice(...topics), explanation: string,
    evidence: array(object({ sourceRef: string, quote: { ...string, description: evidenceRule } }))
  }))
});

export const reviewerInstructions = [
  'Periksa finalDraft terhadap directorPlan dan kanon rekaan. Pastikan bab utuh, 3.000–5.000 kata, mengikuti rencana, dan tidak menambah fakta kanon tanpa dasar.',
  'Isi JSON dengan verdict dan reasons. Setiap alasan berisi topic, explanation, dan evidence. Setiap bukti berisi sourceRef dan quote.',
  'Gunakan sourceRef ' + draftRef + ' untuk draf. Gunakan ' + beatRef + '1, ' + beatRef + '2, dan seterusnya untuk langkah rencana. ' +
    'Untuk kanon, gunakan ID di context.evidence dengan otoritas ' + canonAuthorities.join(' atau ') + '.',
  reasonRule, passRule, blockRule, evidenceRule
].join(' ');

const normalized = value => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const wordCount = value => normalized(value).split(' ').filter(Boolean).length;

export function validateChapterReview(output, { finalDraft, directorPlan, canon }) {
  assert.ok(verdicts.includes(output?.verdict), 'Reviewer harus memberi putusan PASS atau BLOCK.');
  const { verdict, reasons } = output;
  assert.ok(Array.isArray(reasons), 'Reviewer harus mengembalikan daftar alasan.');
  if (verdict === 'PASS') {
    assert.ok(reasons.length >= required.length, 'Reviewer PASS memerlukan sedikitnya ' + required.length + ' alasan.');
  } else {
    assert.equal(reasons.length, blockReasonCount, 'Reviewer BLOCK harus memuat tepat ' + blockReasonCount + ' masalah.');
  }

  const sources = new Map([
    [draftRef, { text: finalDraft, kind: 'draft' }],
    ...directorPlan.beats.map((text, i) => [beatRef + (i + 1), { text, kind: 'plan' }]),
    ...canon.filter(item => canonAuthorities.includes(item.authority))
      .map(({ id, text }) => [id, { text, kind: 'canon' }])
  ]);
  const seenTopics = new Set();
  const seenExplanations = new Set();
  const seenQuotes = new Set();
  for (const [index, entry] of reasons.entries()) {
    const label = 'Alasan Reviewer ' + (index + 1) + ': ';
    const { topic, explanation, evidence } = entry ?? {};
    assert.ok(topics.includes(topic), label + 'topik tidak dikenal.');
    assert.ok(!seenTopics.has(topic), label + 'topik diulang.');
    assert.ok(typeof explanation === 'string' && wordCount(explanation) >= minimumExplanationWords,
      label + 'penjelasan harus berisi sedikitnya ' + minimumExplanationWords + ' kata.');
    assert.ok(!seenExplanations.has(normalized(explanation)), label + 'penjelasan diulang.');
    assert.ok(Array.isArray(evidence) && evidence.length > 0, label + 'tidak menyertakan bukti.');
    seenTopics.add(topic);
    seenExplanations.add(normalized(explanation));

    const kinds = [];
    for (const [quoteIndex, item] of evidence.entries()) {
      const { sourceRef, quote } = item ?? {};
      const quoteLabel = label + 'kutipan ' + (quoteIndex + 1) + ' (' + String(sourceRef) + ')';
      const source = sources.get(sourceRef);
      assert.ok(source, label + 'rujukan tidak ada dalam draf, rencana, atau kanon.');
      assert.ok(typeof quote === 'string', quoteLabel + ' harus berupa teks.');
      const words = wordCount(quote);
      assert.ok(words >= minimumQuoteWords, quoteLabel + ' hanya ' + words + ' kata. Minimum ' + minimumQuoteWords + ' kata.');
      assert.ok(quote.length <= maximumQuoteCharacters, quoteLabel + ' melebihi ' + maximumQuoteCharacters + ' karakter.');
      assert.ok(source.text.includes(quote), label + 'kutipan tidak ditemukan persis pada rujukan ' + sourceRef + '.');
      const normalizedQuote = normalized(quote);
      assert.ok(!seenQuotes.has(normalizedQuote), label + 'kutipan diulang.');
      seenQuotes.add(normalizedQuote);
      kinds.push(source.kind);
    }
    if (verdict === 'PASS') {
      for (const [kind, minimum] of Object.entries(requiredEvidence[topic] ?? additionalTopicEvidence)) {
        assert.ok(kinds.filter(actual => actual === kind).length >= minimum,
          label + 'perlu sedikitnya ' + minimum + ' kutipan dari ' + sourceNames[kind] + '.');
      }
    }
  }
  if (verdict === 'PASS') {
    for (const topic of required) assert.ok(seenTopics.has(topic), 'Reviewer PASS belum memberi alasan untuk ' + topic + '.');
  }
  return verdict === 'BLOCK' ? reasons[0].explanation : null;
}
