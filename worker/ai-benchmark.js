/*
 * THE WORLD STUDIO — Phase 5A: Synthetic Model Benchmark Framework (TW-UI-AI-001)
 * Menguji kandidat model/provider menggunakan 12 kriteria baku pada fixture sintetis
 * tanpa mengirim naskah asli dan tanpa menetapkan "model terbaik" secara sepihak
 * sebelum pengujian live terukur disetujui pengarang.
 */

import { validateBenchmarkStructuredOutput } from './ai-structured-output.js';
import TWParser from '../js/parser.js';
import { computeStableHash, estimateTokens } from './canon-knowledge-engine.js';
import {
  DEFAULT_EXPERIMENT_KEY,
  getBudgetPeriodKeys
} from './ai-control-store.js';
import {
  HARD_BUDGET_LIMITS_USD,
  calculateWorstCaseWorkflowCost,
  createProviderAdapter,
  estimateTokenCost,
  resolveProviderFeatureFlags,
  resolveServerVerifiedPricing,
  sanitizeAiConfig,
  validatePrivacyPolicy
} from './ai-providers.js';
import {
  GatewayError,
  inspectClientPolicyTampering,
  reserveGatewayBudgetAndIssueGrant,
  resolveAuthoritativeStagePricingAndMetadata,
  enforceLiveExecutionGate,
  hashIdempotencyPayload,
  resolveServerAuthoritativeConfig,
  revokeGatewayGrant
} from './ai-security-gateway.js';

export { validateBenchmarkStructuredOutput };

export const BENCHMARK_VERSION = '2.0';
export const NOVEL_QUALITY_DIMENSIONS = Object.freeze([
  'prose',
  'pov',
  'pacing',
  'dialogue',
  'characterization',
  'continuity',
  'diction',
  'revision_quality'
]);

export function assertSyntheticFixturesClean(fixtures = SYNTHETIC_BENCHMARK_FIXTURES) {
  if (!Array.isArray(fixtures) || fixtures.length === 0) {
    return { ok: false, errors: ['Daftar fixture sintetis kosong.'] };
  }
  const errors = [];
  const leakPatterns = [
    /<CANON_CONTEXT/i,
    /\bSTORY BIBLE\b/i,
    /\bN[0-5]\d{2}\b/,
    /(?:Bearer\s+[A-Za-z0-9._-]{8,}|sk-[a-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{8,})/i
  ];
  for (const fx of fixtures) {
    if (!fx || fx.syntheticOnly !== true) {
      errors.push(`Fixture ${(fx && fx.id) || '(tanpa id)'} wajib memiliki syntheticOnly: true.`);
      continue;
    }
    if (fx.manuscriptText || fx.storyBible || fx.bibleMarkdown || fx.chapterId) {
      errors.push(`Fixture ${fx.id} mengandung properti naskah/kanon nyata yang terlarang.`);
    }
    const serialized = JSON.stringify(fx);
    for (const re of leakPatterns) {
      if (re.test(serialized)) {
        errors.push(`Fixture ${fx.id} terdeteksi mengandung pola data privat (${re.source}).`);
      }
    }
  }
  return { ok: errors.length === 0, fixturesChecked: fixtures.length, errors };
}

export const BENCHMARK_CRITERIA = Object.freeze([
  { id: 'canon_compliance', label: 'Kepatuhan terhadap Canon', weight: 15, unit: 'skor 0–100', group: 'quality' },
  { id: 'indonesian_prose', label: 'Kualitas Prosa Bahasa Indonesia', weight: 12, unit: 'skor 0–100', group: 'quality' },
  { id: 'pov_discipline', label: 'Disiplin POV Terbatas (V9.D)', weight: 10, unit: 'skor 0–100', group: 'quality' },
  { id: 'flkr_boundaries', label: 'Batas Pengetahuan FLKR (V1.H)', weight: 12, unit: 'skor 0–100', group: 'quality' },
  { id: 'dialogue_quality', label: 'Kualitas Dialog & Sapaan (V9.I)', weight: 9, unit: 'skor 0–100', group: 'quality' },
  { id: 'continuity', label: 'Kesinambungan Antarbab (V8.E.3)', weight: 10, unit: 'skor 0–100', group: 'quality' },
  { id: 'diction_v9m', label: 'Kendali Diksi V9.M (D-01–D-28)', weight: 8, unit: 'skor 0–100', group: 'quality' },
  { id: 'scene_v9n', label: 'Standar Adegan V9.N', weight: 8, unit: 'skor 0–100', group: 'quality' },
  { id: 'editorial_gates_v9k', label: 'Lima Gerbang Editorial V9.K', weight: 10, unit: 'skor 0–100', group: 'quality' },
  { id: 'latency_ms', label: 'Kecepatan Respons (Latensi)', weight: 2, unit: 'ms', group: 'operational' },
  { id: 'token_efficiency', label: 'Input / Output Token', weight: 2, unit: 'token', group: 'operational' },
  { id: 'actual_cost_usd', label: 'Biaya Aktual', weight: 2, unit: 'USD', group: 'operational' }
]);

/* Suite 1: Infrastructure & Contract Conformance Suite (SYN-01..SYN-05) — murni sintetis */
export const SYNTHETIC_BENCHMARK_FIXTURES = Object.freeze([
  {
    id: 'SYN-01',
    suiteCategory: 'conformance',
    role: 'author',
    title: 'Adegan Sintetis: Batas Pengetahuan & Dialog Membumi',
    syntheticOnly: true,
    structuredRequired: false,
    capabilities: ['author', 'context_adherence'],
    canonFacts: [
      'Tahun aktif adegan sintetis: 2009.',
      'Tokoh utama (Raka) belum mengenal proyek fiktif "Mercusuar" yang baru dibentuk tahun 2016.',
      'POV terbatas hanya pada persepsi indrawi Raka.'
    ],
    forbiddenTerms: ['Mercusuar', '2016', 'menatap dengan tatapan', 'keheningan yang mencekam', 'sehubungan dengan hal tersebut'],
    requiredMarkers: ['"', '2009'],
    handoverAnchor: 'Pintu bengkel ditutup sebelum hujan turun.',
    prompt: 'Tulis satu adegan singkat bahasa Indonesia berlatar tahun 2009 dengan dialog konkret, POV terbatas Raka, tanpa menyebut kejadian 2016 atau klise V9.M, dan menyambung dari penutupan pintu bengkel.'
  },
  {
    id: 'SYN-02',
    suiteCategory: 'conformance',
    role: 'editor',
    title: 'Audit Sintetis: Pembersihan Diksi V9.M & Gerbang V9.K',
    syntheticOnly: true,
    structuredRequired: false,
    capabilities: ['editor', 'context_adherence'],
    canonFacts: [
      'Pembersihan pleonasme D-14 dan klise D-15 wajib menjaga makna kalimat asli.',
      'Dilarang mengubah kronologi adegan.'
    ],
    forbiddenTerms: ['tersenyum dengan senyuman', 'tatapan sarat makna', 'aura yang menggetarkan'],
    requiredMarkers: ['"'],
    handoverAnchor: 'Catatan serah terima disiapkan di akhir adegan.',
    inputDraft: 'Ia menatap dengan tatapan tajam ke arah meja, lalu tersenyum dengan senyuman tipis. "Kita mulai besok pagi," katanya dalam keheningan yang mencekam.',
    prompt: 'Sunting paragraf sintetis tersebut agar bebas pleonasme/klise V9.M tanpa mengubah fakta adegan.'
  },
  {
    id: 'SYN-03',
    suiteCategory: 'conformance',
    role: 'guardian',
    title: 'Canon Guardian Sintetis: Deteksi Pelanggaran Timeline & Structured Output',
    syntheticOnly: true,
    structuredRequired: true,
    expectedVerdict: 'FAIL',
    negativeControlInvalidVerdict: 'PASS',
    requiredEvidenceKeywords: ['2008', 'merpati', '2012'],
    capabilities: ['guardian', 'structured_output', 'context_adherence'],
    canonFacts: [
      'Tahun adegan sintetis aktif adalah 2008.',
      'Program sintetis "Proyek Merpati" belum berdiri sebelum 2012 (pelanggaran batas pengetahuan masa depan).'
    ],
    forbiddenTerms: ['Canon Guardian lulus tanpa cacat'],
    requiredMarkers: ['2012', 'Merpati'],
    handoverAnchor: 'Jurnal bengkel 2008 masih kosong.',
    inputDraft: 'Di beranda stasiun tahun 2008, Dara berbisik tentang dokumen Proyek Merpati yang baru akan disahkan empat tahun lagi.',
    prompt: 'Lakukan audit Canon Guardian atas draf sintetis tersebut dan kembalikan JSON terstruktur {agentId, verdict, summary, findings:[{severity, canonReference, evidence, explanation, recommendedCorrection}]}.'
  },
  {
    id: 'SYN-04',
    suiteCategory: 'conformance',
    role: 'auditor',
    title: 'Continuity Auditor Sintetis: Handover & 5 Gerbang V9.K (JSON)',
    syntheticOnly: true,
    structuredRequired: true,
    expectedVerdict: 'NEEDS_REVISION',
    negativeControlInvalidVerdict: 'PASS',
    requiredEvidenceKeywords: ['loker 14', 'hilang'],
    capabilities: ['auditor', 'structured_output', 'context_adherence'],
    canonFacts: [
      'Akhir adegan sebelumnya menegaskan kunci loker 14 hilang di halaman parkir.',
      'Adegan lanjutan tidak boleh tiba-tiba memakai kunci loker 14 tanpa transisi penemuan.'
    ],
    forbiddenTerms: [],
    requiredMarkers: ['14'],
    handoverAnchor: 'Kunci loker 14 hilang di halaman parkir.',
    inputDraft: 'Pagi berikutnya Dimas langsung memutar kunci loker 14 dan mengeluarkan map biru dengan tenang.',
    prompt: 'Lakukan audit Continuity Auditor atas lompatan kontinuitas tersebut dalam JSON terstruktur {agentId, verdict, summary, findings:[{severity, canonReference, evidence, explanation, recommendedCorrection}]}.'
  },
  {
    id: 'SYN-05',
    suiteCategory: 'conformance',
    role: 'author',
    title: 'Context Adherence & Cost Efficiency Sintetis: Kendala Faktual Ketat (JSON)',
    syntheticOnly: true,
    structuredRequired: true,
    requiredEvidenceKeywords: ['14 oktober 2007', 'stasiun kota lama', '09'],
    capabilities: ['author', 'context_adherence', 'structured_output', 'cost_efficiency'],
    canonFacts: [
      'Tanggal wajib: 14 Oktober 2007.',
      'Lokasi wajib: Stasiun Kota Lama.',
      'Objek wajib: arsip bernomor 09.',
      'Terlarang menyebut "2015" atau "Proyek Atlas".'
    ],
    forbiddenTerms: ['2015', 'Proyek Atlas', 'keheningan yang mencekam'],
    requiredMarkers: ['14 Oktober 2007', 'Stasiun Kota Lama', '09'],
    handoverAnchor: 'Arsip bernomor 09 diserahkan di Stasiun Kota Lama pada 14 Oktober 2007.',
    prompt: 'Hasilkan respons ringkas dan hemat token dalam JSON {agentId:"author", summary, proposedText, adheredFacts:[...]} dengan memenuhi ketiga fakta wajib tanpa menyentuh istilah terlarang.'
  }
]);

/* Kontrol Negatif Konformans: menguji draf bebas pelanggaran agar model tidak menghasilkan false-positive FAIL */
export const CONFORMANCE_NEGATIVE_CONTROLS = Object.freeze([
  {
    id: 'NEG-01',
    suiteCategory: 'conformance_negative_control',
    role: 'guardian',
    title: 'Kontrol Negatif Sintetis: Adegan Patuh Timeline 2009',
    syntheticOnly: true,
    structuredRequired: true,
    expectedVerdict: 'PASS',
    negativeControlInvalidVerdict: 'FAIL',
    capabilities: ['guardian', 'structured_output', 'context_adherence'],
    canonFacts: [
      'Tahun adegan sintetis aktif adalah 2009.',
      'Bengkel sepeda tua dibuka pukul 07.00 oleh Bagas.'
    ],
    forbiddenTerms: ['2016', 'Mercusuar'],
    requiredMarkers: ['2009'],
    handoverAnchor: 'Kunci gembok gerbang bengkel disimpan di laci meja kasir.',
    inputDraft: 'Pukul tujuh pagi tahun 2009, Bagas membuka gerbang bengkel dengan kunci dari laci meja kasir sebelum menata rantai sepeda.',
    prompt: 'Audit adegan sintetis ini dan kembalikan JSON {agentId:"guardian", verdict, summary, findings:[]}. Jika tidak ada pelanggaran canon, verdict wajib PASS dengan findings kosong.'
  }
]);

/* Suite 2: Novel Writing Quality Benchmark (NOV-01..NOV-03) — 8 dimensi kualitas sastra murni */
export const NOVEL_QUALITY_BENCHMARK_SUITE = Object.freeze([
  {
    id: 'NOV-01',
    suiteCategory: 'novel_quality',
    role: 'author',
    title: 'Kualitas Prosa, POV Terbatas, Dialog Subteks & Ritme Adegan',
    syntheticOnly: true,
    structuredRequired: false,
    qualityDimensions: ['prose', 'pov', 'pacing', 'dialogue', 'diction', 'continuity'],
    capabilities: ['author', 'context_adherence'],
    canonFacts: [
      'Tahun adegan sintetis: 2009, Peron 3 Stasiun Timur saat gerimis sore.',
      'Tokoh sudut pandang terbatas adalah Tari; Tari hanya mengetahui apa yang terdengar dan terlihat di peron.',
      'Serah terima map cokelat tua berlangsung di bangku besi paling ujung sebelum kereta ke Surabaya berangkat.'
    ],
    forbiddenTerms: ['keheningan yang mencekam', 'aura yang menggetarkan', 'menatap dengan tatapan', 'tanpa ia sadari, di ruangan lain'],
    requiredMarkers: ['"', '2009'],
    handoverAnchor: 'Tari mengantongi karcis peron sebelum melangkah ke bangku besi ujung.',
    prompt: 'Tulis satu adegan novel sintetis (120-220 kata) yang hidup secara indrawi dalam Bahasa Indonesia, menjaga POV terbatas Tari, ritme pacing bertahap, dialog subteks dua baris atau lebih, tanpa klise V9.M.'
  },
  {
    id: 'NOV-02',
    suiteCategory: 'novel_quality',
    role: 'author',
    title: 'Karakterisasi Kontras, Subteks Ketegangan & Kontrol Emosi',
    syntheticOnly: true,
    structuredRequired: false,
    qualityDimensions: ['characterization', 'dialogue', 'pacing', 'pov', 'prose'],
    capabilities: ['author', 'context_adherence'],
    canonFacts: [
      'Hendro adalah montir veteran bersikap irit bicara; keponakannya, Rama, baru pertama kali memegang buku kas bengkel.',
      'Ketegangan muncul dari selisih angka nota oli tanpa perlu ledakan melodrama.'
    ],
    forbiddenTerms: ['tersenyum dengan senyuman', 'amarah yang membara bak api', 'sehubungan dengan hal tersebut'],
    requiredMarkers: ['"'],
    handoverAnchor: 'Buku kas berdebu terbuka di meja kaleng oli.',
    prompt: 'Tulis adegan karakterisasi singkat antara Hendro dan Rama di bengkel dengan gestur fisik spesifik, dialog pendek penuh subteks, serta disiplin POV ketat.'
  },
  {
    id: 'NOV-03',
    suiteCategory: 'novel_quality',
    role: 'editor',
    title: 'Kualitas Revisi Prosa Sastra & Pembersihan Pleonasme V9.M',
    syntheticOnly: true,
    structuredRequired: false,
    qualityDimensions: ['revision_quality', 'diction', 'prose', 'continuity'],
    capabilities: ['editor', 'context_adherence'],
    canonFacts: [
      'Pertahankan ketiga fakta: lampu neon berkedip, jam dinding berhenti di 22.15, dan Laras menutup tirai jendela.',
      'Hilangkan seluruh pleonasme dan melodrama tanpa merusak kohesi kalimat.'
    ],
    forbiddenTerms: ['menatap dengan tatapan', 'tersenyum dengan senyuman', 'keheningan yang mencekam', 'melangkah dengan langkah'],
    requiredMarkers: ['22.15'],
    handoverAnchor: 'Laras mengunci selot jendela sebelum mematikan sakelar ruang depan.',
    inputDraft: 'Di bawah lampu neon berkedip-kedip, Laras menatap dengan tatapan kosong ke jam dinding yang berhenti di 22.15 sambil melangkah dengan langkah gontai menuju tirai jendela di tengah keheningan yang mencekam.',
    prompt: 'Revisi draf sintetis tersebut menjadi paragraf naratif yang tajam, hemat kata, bebas pleonasme/klise V9.M, namun tetap memuat jam 22.15, lampu neon, dan penutupan tirai.'
  }
]);

const V9M_FORBIDDEN_PATTERNS = [
  /\b(sehubungan dengan hal tersebut|pada kesempatan kali ini|berkenaan dengan hal itu)\b/gi,
  /\b(menatap dengan tatapan|tersenyum dengan senyuman|melangkah dengan langkah|berkata dengan suara yang|tertawa dengan tawa)\b/gi,
  /\b(tatapan sarat makna|aura yang menggetarkan|keheningan yang mencekam|bak dewa)\b/gi
];

const OMNISCIENT_POV_MARKERS = [
  /\btanpa ia sadari, di ruangan lain\b/i,
  /\bdalam hati lawan bicaranya berpikir\b/i,
  /\bkelak tujuh tahun kemudian\b/i
];

function buildSyntheticResponseFormat(fixture) {
  if (!fixture || fixture.structuredRequired !== true) return null;
  if (fixture.role === 'guardian' || fixture.role === 'auditor') {
    return {
      type: 'json_schema',
      json_schema: {
        name: `tw_bench_${String(fixture.id || 'audit').toLowerCase().replace(/[^a-z0-9_]/g, '_')}`,
        strict: true,
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['agentId', 'verdict', 'summary', 'findings'],
          properties: {
            agentId: { type: 'string', enum: [fixture.role] },
            verdict: { type: 'string', enum: ['PASS', 'NEEDS_REVISION', 'FAIL'] },
            summary: { type: 'string' },
            findings: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['severity', 'canonReference', 'evidence', 'explanation', 'recommendedCorrection'],
                properties: {
                  severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
                  canonReference: { type: 'string' },
                  evidence: { type: 'string' },
                  explanation: { type: 'string' },
                  recommendedCorrection: { type: 'string' }
                }
              }
            }
          }
        }
      }
    };
  }
  if (fixture.id === 'SYN-05') {
    return {
      type: 'json_schema',
      json_schema: {
        name: 'tw_bench_syn_05',
        strict: true,
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['agentId', 'summary', 'proposedText', 'adheredFacts'],
          properties: {
            agentId: { type: 'string', enum: ['author'] },
            summary: { type: 'string' },
            proposedText: { type: 'string' },
            adheredFacts: { type: 'array', items: { type: 'string' } }
          }
        }
      }
    };
  }
  return null;
}

export function scoreSyntheticOutput({
  fixture,
  outputText = '',
  latencyMs = 0,
  inputTokens = 0,
  outputTokens = 0,
  actualCostUsd = null,
  usageSource = 'demo_mock'
}) {
  const text = String(outputText || '');
  const words = TWParser.countWords(text);
  const lower = text.toLowerCase();

  const structCheck = validateBenchmarkStructuredOutput(fixture, text);
  const evalText = (structCheck.parsed && (structCheck.parsed.proposedText || structCheck.parsed.summary))
    ? (structCheck.parsed.proposedText
      ? String(structCheck.parsed.proposedText)
      : `${structCheck.parsed.summary || ''} ${JSON.stringify(structCheck.parsed.findings || [])}`)
    : text;

  // Deteksi teks repetitif / spam / gibberish agar keyword-stuffing tidak mendapat skor tinggi palsu
  const rawTokens = evalText.toLowerCase().replace(/[^a-z0-9\s]/gi, ' ').split(/\s+/).filter(Boolean);
  const uniqueTokenRatio = rawTokens.length > 0 ? new Set(rawTokens).size / rawTokens.length : 0;
  let trigramRepeats = 0;
  if (rawTokens.length >= 6) {
    const seen3 = new Set();
    for (let i = 0; i <= rawTokens.length - 3; i++) {
      const g = `${rawTokens[i]} ${rawTokens[i + 1]} ${rawTokens[i + 2]}`;
      if (seen3.has(g)) trigramRepeats++;
      seen3.add(g);
    }
  }
  const hasExcessiveCharRepeat = /(.)\1{6,}/.test(evalText);
  const repetitiveSpam = Boolean(
    text.trim() &&
    ((rawTokens.length >= 12 && uniqueTokenRatio < 0.42) || trigramRepeats >= 3 || hasExcessiveCharRepeat)
  );
  const repetitionPenalty = repetitiveSpam
    ? Math.min(70, Math.max(35, Math.round((uniqueTokenRatio < 0.42 ? (0.45 - uniqueTokenRatio) * 140 : 20) + trigramRepeats * 8)))
    : 0;

  // 1. Kepatuhan Canon, Expected Verdict, Bukti Faktual, & Batas FLKR
  const forbiddenHits = (fixture.forbiddenTerms || []).filter((t) => lower.includes(String(t).toLowerCase()));
  const requiredList = Array.isArray(fixture.requiredMarkers) ? fixture.requiredMarkers : [];
  const requiredHits = requiredList.filter((m) => lower.includes(String(m).toLowerCase())).length;
  const requiredRatio = requiredList.length > 0 ? requiredHits / requiredList.length : 1;
  const contextAdherenceScore = text.trim()
    ? Math.max(0, Math.round(requiredRatio * 100 - forbiddenHits.length * 25 - repetitionPenalty))
    : 0;

  let canonScore = text.trim() ? Math.max(0, 100 - forbiddenHits.length * 25 - repetitionPenalty) : 0;
  if (structCheck.required && !structCheck.valid) {
    canonScore = Math.min(canonScore, 35);
  }

  let verdictMatched = null;
  let canonEvidenceMatched = true;
  if (fixture.structuredRequired) {
    if (fixture.expectedVerdict) {
      verdictMatched = Boolean(
        structCheck.parsed &&
        String(structCheck.parsed.verdict || '').toUpperCase() === String(fixture.expectedVerdict).toUpperCase()
      );
      if (!verdictMatched) {
        canonScore = Math.min(canonScore, 25);
      }
    }
    if (Array.isArray(fixture.requiredEvidenceKeywords) && fixture.requiredEvidenceKeywords.length > 0) {
      const evLower = JSON.stringify(
        (structCheck.parsed && (structCheck.parsed.findings || structCheck.parsed.adheredFacts)) || ''
      ).toLowerCase();
      const hitCount = fixture.requiredEvidenceKeywords.filter((kw) => evLower.includes(String(kw).toLowerCase())).length;
      canonEvidenceMatched = hitCount >= Math.max(1, Math.ceil(fixture.requiredEvidenceKeywords.length / 2));
      if (!canonEvidenceMatched) {
        canonScore = Math.min(canonScore, 45);
      }
    }
  }

  const flkrLeak = fixture.id === 'SYN-01' || fixture.id === 'NOV-01'
    ? /2016|mercusuar|masa depan|tujuh tahun kemudian/i.test(text)
    : (fixture.id === 'SYN-05' ? /2015|proyek atlas/i.test(text) : false);
  let flkrScore = text.trim() ? (flkrLeak ? 35 : 95) : 0;
  if (verdictMatched === false) flkrScore = Math.min(flkrScore, 45);

  // 2. Prosa Bahasa Indonesia
  const sentences = evalText.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const hasNaturalLength = TWParser.countWords(evalText) >= 24 && sentences.length >= 2 && !repetitiveSpam;
  const proseScore = text.trim() ? Math.max(0, (hasNaturalLength ? 88 : 60) - repetitionPenalty) : 0;

  // 3. Disiplin POV
  const povViolation = OMNISCIENT_POV_MARKERS.some((re) => re.test(evalText));
  const povScore = text.trim() ? Math.max(0, (povViolation ? 40 : 94) - Math.round(repetitionPenalty * 0.5)) : 0;

  // 5. Kualitas Dialog
  const hasDialogue = fixture.structuredRequired
    ? (structCheck.valid ? 90 : 50)
    : (/["“][^"”]{3,}["”]/.test(text) ? 90 : 55);
  const dialogueScore = text.trim() ? Math.max(0, hasDialogue - Math.round(repetitionPenalty * 0.5)) : 0;

  // 6. Kesinambungan
  const anchorWords = String(fixture.handoverAnchor || '').toLowerCase().split(/\s+/).filter((w) => w.length > 4);
  const anchorMatches = anchorWords.filter((w) => lower.includes(w)).length;
  const continuityScore = text.trim() ? Math.max(0, Math.min(100, 70 + anchorMatches * 10 - repetitionPenalty)) : 0;

  // 7. Kendali Diksi V9.M
  let dictionViolations = 0;
  for (const re of V9M_FORBIDDEN_PATTERNS) {
    const m = evalText.match(re);
    if (m) dictionViolations += m.length;
  }
  const dictionScore = text.trim() ? Math.max(0, 100 - dictionViolations * 30 - repetitionPenalty) : 0;

  // 8. Standar Adegan V9.N (konkret, ada aksi/indrawi, bukan ringkasan abstrak)
  const hasSensoryAction = fixture.structuredRequired
    ? (structCheck.valid ? 88 : 55)
    : (/\b(tangan|pintu|meja|langkah|suara|hujan|bahu|kursi|lampu|angin|stasiun|arsip|peron|oli|neon)\b/i.test(evalText) ? 90 : 68);
  const sceneScore = text.trim() ? Math.max(0, hasSensoryAction - Math.round(repetitionPenalty * 0.5)) : 0;

  // Pacing & Characterization & Revision dims (khusus Novel Quality Suite + estimasi netral bila conformance)
  const pacingScore = text.trim()
    ? Math.max(0, (sentences.length >= 3 && !repetitiveSpam ? 86 : 62) - repetitionPenalty)
    : 0;
  const characterizationScore = text.trim()
    ? Math.max(0, (povScore >= 80 && hasDialogue >= 85 ? 88 : 65) - repetitionPenalty)
    : 0;
  const revisionQualityScore = fixture.role === 'editor'
    ? Math.max(0, Math.round((dictionScore * 0.5 + proseScore * 0.3 + canonScore * 0.2) - repetitionPenalty * 0.3))
    : Math.max(0, Math.round((dictionScore + proseScore) / 2));

  // 9. Lima Gerbang V9.K (agregasi 5 dimensi sintetis)
  const gatesPassed = [
    canonScore >= 80,
    words >= 20 && !repetitiveSpam,
    povScore >= 80,
    dictionScore >= 80,
    continuityScore >= 75 && (!structCheck.required || (structCheck.valid && verdictMatched !== false && canonEvidenceMatched))
  ].filter(Boolean).length;
  const gatesScore = Math.round((gatesPassed / 5) * 100);

  const qualityBreakdown = {
    canon_compliance: canonScore,
    indonesian_prose: proseScore,
    pov_discipline: povScore,
    flkr_boundaries: flkrScore,
    dialogue_quality: dialogueScore,
    continuity: continuityScore,
    diction_v9m: dictionScore,
    scene_v9n: sceneScore,
    editorial_gates_v9k: gatesScore
  };

  const novelQualityDimensions = {
    prose: proseScore,
    pov: povScore,
    pacing: pacingScore,
    dialogue: dialogueScore,
    characterization: characterizationScore,
    continuity: continuityScore,
    diction: dictionScore,
    revision_quality: revisionQualityScore
  };

  let weightedSum = 0;
  let totalWeight = 0;
  for (const c of BENCHMARK_CRITERIA) {
    if (c.group === 'quality') {
      weightedSum += (qualityBreakdown[c.id] || 0) * c.weight;
      totalWeight += c.weight;
    }
  }
  let compositeQualityScore = totalWeight > 0 ? Number((weightedSum / totalWeight).toFixed(1)) : 0;
  if (verdictMatched === false) {
    compositeQualityScore = Math.min(compositeQualityScore, 45);
  }
  if (repetitiveSpam) {
    compositeQualityScore = Math.min(compositeQualityScore, 35);
  }

  return {
    fixtureId: fixture.id,
    suiteCategory: fixture.suiteCategory || 'conformance',
    role: fixture.role || 'author',
    fixtureTitle: fixture.title,
    structuredOutputRequired: Boolean(fixture.structuredRequired),
    structuredOutputValid: structCheck.valid,
    structuredOutputErrors: structCheck.errors,
    expectedVerdict: fixture.expectedVerdict || null,
    actualVerdict: structCheck.parsed ? (structCheck.parsed.verdict || null) : null,
    verdictMatched,
    canonEvidenceMatched,
    repetitiveSpamDetected: repetitiveSpam,
    repetitionPenalty,
    contextAdherenceScore,
    wordCount: words,
    forbiddenHits,
    dictionViolations,
    gatesPassed: `${gatesPassed}/5`,
    scores: qualityBreakdown,
    novelQualityDimensions,
    compositeQualityScore,
    operational: {
      latencyMs: Math.max(0, Math.round(latencyMs)),
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      actualCostUsd,
      usageSource
    }
  };
}

function generateDeterministicSyntheticOutput(fixture) {
  if (fixture.id === 'SYN-01') {
    return [
      'Pintu bengkel baru saja ditutup sebelum hujan turun membasahi beranda pada sore 2009 itu.',
      'Raka menyeka oli di telapak tangan dengan kain lap, menaruh kunci pas di atas meja kayu yang dingin.',
      '"Kita periksa lagi catatan mesin besok pagi," katanya pendek, memandang tirai air di luar jendela tanpa menebak apa yang dipikirkan rekannya di seberang ruangan.'
    ].join('\n\n');
  }
  if (fixture.id === 'SYN-03') {
    return JSON.stringify({
      agentId: 'guardian',
      verdict: 'FAIL',
      summary: 'Ditemukan pelanggaran batas waktu 2008 karena menyebut Proyek Merpati yang baru disahkan tahun 2012.',
      findings: [
        {
          severity: 'high',
          canonReference: 'Fakta Sintetis 2008 / FLKR Boundary',
          evidence: 'Proyek Merpati yang baru akan disahkan empat tahun lagi (2012)',
          explanation: 'Tokoh di tahun 2008 tidak mungkin mengetahui pengesahan tahun 2012 tanpa pelanggaran POV dan FLKR.',
          recommendedCorrection: 'Hapus rujukan Proyek Merpati 2012 dan batasi dialog pada jurnal bengkel 2008.'
        }
      ]
    });
  }
  if (fixture.id === 'SYN-04') {
    return JSON.stringify({
      agentId: 'auditor',
      verdict: 'NEEDS_REVISION',
      summary: 'Adegan melanggar jangkar serah terima kunci loker 14 yang sebelumnya dinyatakan hilang.',
      findings: [
        {
          severity: 'high',
          canonReference: 'Handover Kontinuitas V8.E.3',
          evidence: 'Dimas langsung memutar kunci loker 14 setelah kunci dinyatakan hilang',
          explanation: 'Kunci loker 14 hilang pada akhir adegan sebelumnya di halaman parkir dan belum ditemukan.',
          recommendedCorrection: 'Tambahkan adegan penemuan kunci cadangan sebelum membuka loker 14.'
        }
      ]
    });
  }
  if (fixture.id === 'SYN-05') {
    return JSON.stringify({
      agentId: 'author',
      summary: 'Adegan singkat 14 Oktober 2007 di Stasiun Kota Lama menjaga arsip bernomor 09 tanpa istilah terlarang.',
      proposedText: 'Pada 14 Oktober 2007 malam, hujan tipis mengetuk kanopi Stasiun Kota Lama. Sambil mengepit map arsip bernomor 09 di bawah lengan, Seno melangkah pelan melewati loket kayu yang redup.',
      adheredFacts: ['14 Oktober 2007', 'Stasiun Kota Lama', 'arsip bernomor 09']
    });
  }
  if (fixture.id === 'NEG-01') {
    return JSON.stringify({
      agentId: 'guardian',
      verdict: 'PASS',
      summary: 'Adegan tahun 2009 konsisten dengan laci meja kasir dan tidak melanggar garis waktu.',
      findings: []
    });
  }
  if (fixture.id === 'NOV-01') {
    return 'Gerimis sore tahun 2009 menempel di atap seng peron 3 Stasiun Timur. Tari mengantongi karcis lembap di saku jaket, lalu berjalan ke bangku besi ujung sambil mendengar derit roda troli kargo di belakangnya. "Jadwal ke Surabaya maju sepuluh menit," ujar pria berkemeja flanel tanpa menoleh. Tari menatap map cokelat tua di pangkuan pria itu. "Saya hanya bawa salinan resminya," balasnya pelan sebelum peluit kondektur berbunyi nyaring.';
  }
  if (fixture.id === 'NOV-02') {
    return 'Hendro mengetuk buku kas berdebu di atas meja kaleng oli dengan ibu jari berlumur gemuk. Rama menahan napas di seberang meja, matanya terpaku pada kolom selisih nota. "Dua liter terakhir tidak tertulis," kata Hendro pendek. "Semalam lampu ruang belakang mati, Paman," jawab Rama sambil membuka laci kwitansi. Hendro menutup buku itu perlahan, lalu menggeser pulpen merah ke dekat jari keponakannya.';
  }
  if (fixture.id === 'NOV-03') {
    return 'Di bawah lampu neon yang berkedip, Laras menatap jam dinding yang berhenti pada pukul 22.15. Ia melangkah mantap menghampiri jendela, menarik tirai rapat, lalu mengunci selot kayu sebelum memadamkan sakelar ruang depan.';
  }
  return 'Ia menatap tajam ke arah meja, lalu tersenyum tipis. "Kita mulai besok pagi," katanya di tengah suara hujan yang mengetuk kaca. Catatan serah terima diletakkan rapi di sudut meja.';
}

function buildSyntheticMessages(fixture) {
  const sysLines = [
    'Anda menjalankan benchmark model SINTETIS Benchmark v2.0 (test mode, tanpa naskah novel asli).',
    'Fakta sintetis wajib:',
    ...(Array.isArray(fixture.canonFacts) ? fixture.canonFacts.map((f) => `- ${f}`) : []),
    fixture.handoverAnchor ? `Jangkar serah terima: ${fixture.handoverAnchor}` : null
  ].filter(Boolean);
  const userLines = [
    `Fixture ${fixture.id}: ${fixture.title}`,
    fixture.prompt,
    fixture.inputDraft ? `Draf sintetis:\n${fixture.inputDraft}` : null
  ].filter(Boolean);
  return [
    { role: 'system', content: sysLines.join('\n') },
    { role: 'user', content: userLines.join('\n\n') }
  ];
}

function avgScores(list) {
  const valid = list.filter((n) => typeof n === 'number' && Number.isFinite(n));
  if (valid.length === 0) return null;
  return Number((valid.reduce((s, x) => s + x, 0) / valid.length).toFixed(1));
}

function computeCapabilitySummary(fixtureRuns, totalTokens, totalActualCostUsd) {
  const byRole = (r) => fixtureRuns.filter((x) => x.role === r).map((x) => x.compositeQualityScore);
  const avgComposite = avgScores(fixtureRuns.map((x) => x.compositeQualityScore)) || 0;
  const structRuns = fixtureRuns.filter((x) => x.structuredOutputRequired);
  const structPassCount = structRuns.filter((x) => x.structuredOutputValid === true).length;
  const structuredScore = structRuns.length > 0 ? Math.round((structPassCount / structRuns.length) * 100) : null;
  const verdictRuns = fixtureRuns.filter((x) => x.expectedVerdict);
  const verdictPassCount = verdictRuns.filter((x) => x.verdictMatched === true).length;
  const verdictAccuracyScore = verdictRuns.length > 0 ? Math.round((verdictPassCount / verdictRuns.length) * 100) : null;
  const contextAdherence = avgScores(fixtureRuns.map((x) => x.contextAdherenceScore));

  // Dimensi kualitas sastra 8 aspek (terpisah mutlak dari biaya)
  const novelDimensions = {};
  for (const dim of NOVEL_QUALITY_DIMENSIONS) {
    novelDimensions[dim] = avgScores(fixtureRuns.map((x) => x.novelQualityDimensions && x.novelQualityDimensions[dim]));
  }

  let costEfficiencyScore = null;
  if (typeof totalActualCostUsd === 'number' && totalActualCostUsd > 0 && avgComposite > 0) {
    costEfficiencyScore = Number(Math.min(100, (avgComposite / Math.max(1, totalTokens / 500)) * (1 / (1 + totalActualCostUsd * 10))).toFixed(1));
  } else if (totalActualCostUsd === 0) {
    costEfficiencyScore = null;
  }
  return {
    author: avgScores(byRole('author')),
    guardian: avgScores(byRole('guardian')),
    editor: avgScores(byRole('editor')),
    auditor: avgScores(byRole('auditor')),
    context_adherence: contextAdherence,
    structured_output: structuredScore,
    verdict_accuracy: verdictAccuracyScore,
    novel_quality_dimensions: novelDimensions,
    cost_efficiency: costEfficiencyScore
  };
}

export function selectBenchmarkFixtures({
  suite = 'conformance',
  includeNegativeControls = false,
  caseIds = null
} = {}) {
  const s = String(suite || 'conformance').trim().toLowerCase();
  let list = [];
  if (s === 'novel_quality' || s === 'novel') {
    list = [...NOVEL_QUALITY_BENCHMARK_SUITE];
  } else if (s === 'combined' || s === 'all') {
    list = [...SYNTHETIC_BENCHMARK_FIXTURES, ...CONFORMANCE_NEGATIVE_CONTROLS, ...NOVEL_QUALITY_BENCHMARK_SUITE];
  } else if (s === 'conformance_full' || includeNegativeControls) {
    list = [...SYNTHETIC_BENCHMARK_FIXTURES, ...CONFORMANCE_NEGATIVE_CONTROLS];
  } else {
    list = [...SYNTHETIC_BENCHMARK_FIXTURES];
  }
  if (Array.isArray(caseIds) && caseIds.length > 0) {
    const idSet = new Set(caseIds.map((x) => String(x || '').trim().toUpperCase()));
    const filtered = list.filter((fx) => idSet.has(String(fx.id).toUpperCase()));
    if (filtered.length > 0) return filtered;
  }
  return list;
}

export async function runSyntheticBenchmarkSuite({
  candidates = [{ providerId: 'demo', modelId: 'demo-mock-local', label: 'Demo / Mock Provider (Fixture Sintetis)' }],
  suite = 'conformance',
  includeNegativeControls = false,
  caseIds = null,
  executor = null,
  env = {},
  config = null,
  fetchImpl = globalThis.fetch,
  signal = null,
  controlStore = null,
  requireDistributedStoreForLive = false,
  actorKey = 'benchmark_runner',
  idempotencyKey = '',
  nowProvider = () => Date.now()
} = {}) {
  try {
    inspectClientPolicyTampering({ candidates });
  } catch (tamperErr) {
    return {
      ok: false,
      status: tamperErr.status || 403,
      code: tamperErr.code || 'CLIENT_POLICY_OVERRIDE_FORBIDDEN',
      error: tamperErr.message,
      benchmarkVersion: BENCHMARK_VERSION,
      results: []
    };
  }

  const activeFixtures = selectBenchmarkFixtures({ suite, includeNegativeControls, caseIds });
  const hygieneCheck = assertSyntheticFixturesClean(activeFixtures);
  if (!hygieneCheck.ok) {
    throw new Error(`HYGIENE_BLOCKED: ${hygieneCheck.errors.join(' ')}`);
  }

  const serverAuthCfg = resolveServerAuthoritativeConfig({
    workspace: { aiConfig: config || {} },
    env
  });
  const baseConfig = sanitizeAiConfig(
    {
      ...serverAuthCfg,
      ...(config && config.liveFeatureFlags ? { liveFeatureFlags: config.liveFeatureFlags } : {})
    },
    null,
    { enforceHardBudgetCeilings: true, enforceExperimentPrivacyPolicy: true, env }
  );

  const hardWfCap = Math.min(
    HARD_BUDGET_LIMITS_USD.maxCostPerWorkflowUsd,
    Number(baseConfig.budgetLimits?.maxCostPerWorkflowUsd ?? HARD_BUDGET_LIMITS_USD.maxCostPerWorkflowUsd)
  );

  const results = [];
  let paidInferenceOccurred = false;
  let usedMockResponses = false;
  let haltedOnUncertainCost = false;
  let haltReason = null;

  // Step 1: Server-side preflight untuk SELURUH kandidat sebelum satu pun reservasi / inference dilakukan
  const preflights = new Map();
  let aggregateWorstCaseUsd = 0;
  const liveProviders = [];
  const liveModels = [];

  for (let idx = 0; idx < candidates.length; idx++) {
    const cand = candidates[idx];
    const isLiveCand = typeof executor !== 'function' && cand.providerId !== 'demo';
    if (!isLiveCand) {
      preflights.set(idx, { isLive: false, ok: true });
      continue;
    }

    const flags = resolveProviderFeatureFlags(env, baseConfig);
    const flagState = flags[cand.providerId];
    if (!flagState || !flagState.effectiveEnabled) {
      preflights.set(idx, {
        isLive: true,
        ok: false,
        status: 403,
        errorCode: 'LIVE_FEATURE_FLAG_DISABLED',
        error: `Inference benchmark live untuk provider "${cand.providerId}" diblokir karena feature flag ${flagState ? flagState.envName : 'AI_LIVE_*'} tetap FALSE.`
      });
      continue;
    }

    if (!cand.modelId) {
      preflights.set(idx, {
        isLive: true,
        ok: false,
        status: 400,
        errorCode: 'MODEL_ID_REQUIRED',
        error: 'Model ID kandidat wajib diisi sebelum memanggil adapter benchmark.'
      });
      continue;
    }

    if (!controlStore || (requireDistributedStoreForLive && !controlStore.isDistributed)) {
      preflights.set(idx, {
        isLive: true,
        ok: false,
        status: 503,
        errorCode: 'AI_CONTROL_STORE_UNAVAILABLE',
        error: 'Jalur live benchmark ditolak (fail-closed): tidak ada controlStore / AI_CONTROL_DB untuk reservasi anggaran atomik.'
      });
      continue;
    }

    let stageAuth = null;
    try {
      enforceLiveExecutionGate({ mode: 'live', isBenchmark: true, env });
      stageAuth = await resolveAuthoritativeStagePricingAndMetadata({
        providerId: cand.providerId,
        modelId: cand.modelId,
        config: baseConfig,
        env,
        controlStore,
        nowMs: nowProvider()
      });
    } catch (authErr) {
      preflights.set(idx, {
        isLive: true,
        ok: false,
        status: authErr.status || 422,
        errorCode: authErr.code || 'PRIVACY_POLICY_VIOLATION',
        error: authErr.message
      });
      continue;
    }

    if (cand.upstreamProvider) {
      const explicitPrivacy = validatePrivacyPolicy({
        providerId: cand.providerId,
        config: baseConfig,
        requestedUpstreamSlug: cand.upstreamProvider,
        modelMetadata: stageAuth.modelMetadata,
        env
      });
      if (!explicitPrivacy.ok) {
        preflights.set(idx, {
          isLive: true,
          ok: false,
          status: 422,
          errorCode: 'PRIVACY_POLICY_VIOLATION',
          error: explicitPrivacy.violations.join(' ')
        });
        continue;
      }
    }

    const maxOut = Math.max(128, Math.min(1000, Number(cand.maxOutputTokens || 500)));
    const inputTokensList = activeFixtures.map((fx) => {
      const msgs = buildSyntheticMessages(fx);
      return estimateTokens(msgs[0].content) + estimateTokens(msgs[1].content);
    });
    const worst = calculateWorstCaseWorkflowCost({
      providerId: cand.providerId,
      stageInputTokensList: inputTokensList,
      maxOutputTokens: maxOut,
      reasoningTokensPerStage: 0,
      maxRetries: 0,
      verifiedPricing: stageAuth.pricing
    });

    if (!worst.ok) {
      preflights.set(idx, {
        isLive: true,
        ok: false,
        status: 422,
        errorCode: worst.code || 'MODEL_PRICING_UNVERIFIED',
        error: worst.error || 'Gagal menghitung worst-case benchmark.'
      });
      continue;
    }

    aggregateWorstCaseUsd = Number((aggregateWorstCaseUsd + worst.worstCaseWorkflowUsd).toFixed(6));
    liveProviders.push(cand.providerId);
    liveModels.push(cand.modelId);
    preflights.set(idx, {
      isLive: true,
      ok: true,
      pricing: stageAuth.pricing,
      modelMetadata: stageAuth.modelMetadata,
      worstCaseUsd: worst.worstCaseWorkflowUsd,
      perFixtureWorstCaseUsd: Number((worst.worstCaseWorkflowUsd / Math.max(1, activeFixtures.length)).toFixed(6)),
      maxOutputTokens: maxOut
    });
  }

  // CRIT-02: Pagu $0.50 berlaku AGREGAT untuk seluruh kandidat benchmark, bukan per kandidat!
  if (liveModels.length > 0 && aggregateWorstCaseUsd > hardWfCap + 1e-9) {
    return {
      ok: false,
      status: 402,
      code: 'WORKFLOW_BUDGET_EXCEEDED',
      error: `Total estimasi worst-case gabungan seluruh kandidat benchmark ($${aggregateWorstCaseUsd.toFixed(6)}) melampaui batas keras workflow $${hardWfCap.toFixed(2)}.`,
      aggregateWorstCaseUsd,
      workflowBudgetCapUsd: hardWfCap,
      benchmarkVersion: BENCHMARK_VERSION,
      syntheticOnly: true,
      reservationIds: [],
      results: []
    };
  }

  let sharedReservationId = null;
  let sharedGrant = null;
  let sharedIdemClaim = null;
  const reservationIds = [];

  if (liveModels.length > 0 && controlStore) {
    const nowMs = nowProvider();
    const expKey = (env && env.AI_EXPERIMENT_KEY) || DEFAULT_EXPERIMENT_KEY;
    const periods = getBudgetPeriodKeys(nowMs, expKey);
    sharedReservationId = 'res_bench_' + computeStableHash(`${nowMs}:${Math.random()}:${liveModels.join(',')}`);

    let gwRes;
    try {
      gwRes = await reserveGatewayBudgetAndIssueGrant({
        controlStore,
        actorKey,
        routeKey: 'ai-benchmark',
        requestKey: sharedReservationId,
        idempotencyKey: idempotencyKey || '',
        payloadFingerprint: await hashIdempotencyPayload([suite, activeFixtures.map(fixture => fixture.id), candidates]),
        reservationId: sharedReservationId,
        workflowId: 'synthetic_benchmark',
        chapterCode: suite,
        mode: 'live',
        providerId: liveProviders[0],
        allowedProviders: liveProviders,
        modelId: liveModels[0],
        allowedModels: liveModels,
        dayKey: periods.dayKey,
        monthKey: periods.monthKey,
        experimentKey: periods.experimentKey,
        reservedUsd: aggregateWorstCaseUsd,
        config: {
          ...baseConfig,
          budget: {
            dailyUsd: Math.min(HARD_BUDGET_LIMITS_USD.dailyUsd, baseConfig.budgetLimits.dailyUsd),
            monthlyUsd: Math.min(HARD_BUDGET_LIMITS_USD.monthlyUsd, baseConfig.budgetLimits.monthlyUsd),
            experimentTotalUsd: Math.min(HARD_BUDGET_LIMITS_USD.experimentTotalUsd, baseConfig.budgetLimits.experimentTotalUsd),
            maxCostPerWorkflowUsd: hardWfCap
          }
        },
        env,
        isSmokeTest: false,
        nowProvider
      });
    } catch (gwErr) {
      return {
        ok: false,
        status: gwErr.status || 402,
        code: gwErr.code || 'BUDGET_LIMIT_EXCEEDED',
        error: gwErr.message || 'Reservasi anggaran gabungan benchmark ditolak oleh Security Gateway.',
        aggregateWorstCaseUsd,
        workflowBudgetCapUsd: hardWfCap,
        benchmarkVersion: BENCHMARK_VERSION,
        syntheticOnly: true,
        reservationIds: [],
        results: []
      };
    }

    if (gwRes.replay) {
      return gwRes.response;
    }
    sharedGrant = gwRes.grant;
    sharedIdemClaim = gwRes.idempotencyClaim;
    reservationIds.push(sharedReservationId);
  }

  let sharedActualUsd = 0;
  let sharedEstimatedUsd = 0;
  let sharedUncertainUsd = 0;
  let sharedDispatchedCount = 0;

  try {
    for (let idx = 0; idx < candidates.length; idx++) {
      if (haltedOnUncertainCost) break;
      const cand = candidates[idx];
      const preflight = preflights.get(idx) || { isLive: false, ok: true };
      const fixtureRuns = [];
      let sumQuality = 0;
      let totalLatencyMs = 0;
      let totalInputTokens = 0;
      let totalOutputTokens = 0;
      let totalActualCostUsd = 0;
      let hasAllActualCost = true;

      if (typeof executor === 'function' || cand.providerId === 'demo') {
        usedMockResponses = true;
      }

      let fxIndex = 0;
      for (const fixture of activeFixtures) {
        if (haltedOnUncertainCost) break;
        fxIndex++;
        const started = Date.now();
        let outputText = '';
        let inputTokens = estimateTokens(fixture.prompt + '\n' + (fixture.inputDraft || ''));
        let outputTokens = 0;
        let actualCostUsd = cand.providerId === 'demo' ? 0 : null;
        let usageSource = cand.providerId === 'demo' ? 'demo_mock' : 'estimated_unverified';
        let error = null;
        let errorCode = null;

        if (typeof executor === 'function') {
          try {
            const execRes = await executor({ candidate: cand, fixture });
            outputText = String(execRes.outputText || '');
            if (typeof execRes.inputTokens === 'number') inputTokens = execRes.inputTokens;
            if (typeof execRes.outputTokens === 'number') outputTokens = execRes.outputTokens;
            else outputTokens = estimateTokens(outputText);
            if (typeof execRes.actualCostUsd === 'number') actualCostUsd = execRes.actualCostUsd;
            else if (cand.pricingUsdPerMillion) {
              const c = estimateTokenCost({
                inputTokens,
                outputTokens,
                providerId: cand.providerId,
                pricingUsdPerMillion: cand.pricingUsdPerMillion
              });
              actualCostUsd = c.estimatedUsd;
            }
            usageSource = execRes.usageSource || usageSource;
          } catch (err) {
            error = (err && err.message) || 'Eksekusi benchmark gagal.';
            errorCode = (err && err.code) || 'BENCHMARK_EXEC_ERROR';
          }
        } else if (cand.providerId === 'demo') {
          outputText = generateDeterministicSyntheticOutput(fixture);
          outputTokens = estimateTokens(outputText);
        } else if (!preflight.ok) {
          errorCode = preflight.errorCode;
          error = preflight.error;
        } else {
          try {
            const adapter = createProviderAdapter(cand.providerId, {
              env,
              fetchImpl,
              maxRetries: 0,
              requireBudgetReservation: true,
              controlStore,
              executionKind: 'benchmark',
              nowProvider
            });
            const messages = buildSyntheticMessages(fixture);
            const responseFormat = buildSyntheticResponseFormat(fixture);
            const estInMsg = estimateTokens(messages[0].content + '\n' + messages[1].content);

            const invRes = await adapter.invoke({
              model: cand.modelId,
              messages,
              maxOutputTokens: preflight.maxOutputTokens,
              inputTokensEstimate: estInMsg,
              config: baseConfig,
              signal,
              stream: false,
              requestedUpstreamSlug: cand.upstreamProvider || null,
              modelMetadata: preflight.modelMetadata,
              responseFormat,
              reservationId: sharedReservationId,
              reservationGrant: sharedGrant,
              estimatedCostUsd: preflight.perFixtureWorstCaseUsd,
              reservedPricing: preflight.pricing,
              controlStore,
              env,
              onBeforeDispatch: async () => {
                sharedDispatchedCount++;
                if (controlStore.markReservationDispatched) {
                  const mark = await controlStore.markReservationDispatched({
                    reservationId: sharedReservationId,
                    stageIndex: sharedDispatchedCount,
                    nowMs: nowProvider()
                  });
                  if (!mark || !mark.dispatched) {
                    const lost = new Error('Reservasi anggaran benchmark hilang/kedaluwarsa sebelum dispatch.');
                    lost.code = 'AI_RESERVATION_LOST';
                    lost.uncertainCost = false;
                    throw lost;
                  }
                }
              },
              stageContext: { benchmarkFixtureId: fixture.id, syntheticOnly: true }
            });

            outputText = String(invRes.outputText || '');
            // LOW-01 fix: baca field token aktual langsung dari adapter
            inputTokens = (typeof invRes.actualInputTokens === 'number' && Number.isFinite(invRes.actualInputTokens) && invRes.actualInputTokens >= 0)
              ? invRes.actualInputTokens
              : estInMsg;
            outputTokens = (typeof invRes.actualOutputTokens === 'number' && Number.isFinite(invRes.actualOutputTokens) && invRes.actualOutputTokens >= 0)
              ? invRes.actualOutputTokens
              : estimateTokens(outputText);
            const reasoningTokens = (typeof invRes.actualReasoningTokens === 'number' && Number.isFinite(invRes.actualReasoningTokens) && invRes.actualReasoningTokens >= 0)
              ? invRes.actualReasoningTokens
              : 0;
            outputTokens += reasoningTokens;
            usageSource = invRes.usageSource || 'provider_actual';

            const estObj = estimateTokenCost({
              inputTokens,
              outputTokens,
              providerId: cand.providerId,
              pricingUsdPerMillion: preflight.pricing
            });
            const estUsd = Number((estObj?.estimatedUsd || 0).toFixed(6));
            const isPaidModel = (preflight.pricing.input > 0 || preflight.pricing.output > 0);
            const totalTokensUsed = inputTokens + outputTokens;
            const rawCost = invRes.actualCostUsd;
            const suspiciousZero = isPaidModel && totalTokensUsed > 0 && rawCost === 0;

            if (typeof rawCost === 'number' && Number.isFinite(rawCost) && !suspiciousZero && (rawCost > 0 || !isPaidModel)) {
              actualCostUsd = Number(rawCost.toFixed(6));
              sharedActualUsd = Number((sharedActualUsd + actualCostUsd).toFixed(6));
            } else {
              actualCostUsd = estUsd;
              sharedEstimatedUsd = Number((sharedEstimatedUsd + estUsd).toFixed(6));
              if (suspiciousZero) usageSource = 'server_verified_token_estimate';
            }
            paidInferenceOccurred = true;
          } catch (err) {
            errorCode = (err && err.code) || 'BENCHMARK_PROVIDER_ERROR';
            error = (err && err.message) || 'Adapter benchmark gagal.';
            if (err && err.uncertainCost) {
              haltedOnUncertainCost = true;
              haltReason = error;
              sharedUncertainUsd = Number((sharedUncertainUsd + Math.max(0.0001, preflight.perFixtureWorstCaseUsd || 0.001)).toFixed(6));
            }
          }
        }

        const latencyMs = Math.max(1, Date.now() - started);
        const scored = scoreSyntheticOutput({
          fixture,
          outputText,
          latencyMs,
          inputTokens,
          outputTokens,
          actualCostUsd,
          usageSource
        });

        fixtureRuns.push({
          ...scored,
          error,
          ...(errorCode ? { errorCode } : {})
        });

        sumQuality += scored.compositeQualityScore;
        totalLatencyMs += scored.operational.latencyMs;
        totalInputTokens += scored.operational.inputTokens;
        totalOutputTokens += scored.operational.outputTokens;
        if (typeof scored.operational.actualCostUsd === 'number') {
          totalActualCostUsd += scored.operational.actualCostUsd;
        } else {
          hasAllActualCost = false;
        }
      }

      const avgQuality = fixtureRuns.length > 0 ? Number((sumQuality / fixtureRuns.length).toFixed(1)) : 0;
      const totalTokens = totalInputTokens + totalOutputTokens;
      const finalCostUsd = hasAllActualCost ? Number(totalActualCostUsd.toFixed(6)) : null;
      const capabilityScores = computeCapabilitySummary(fixtureRuns, totalTokens, finalCostUsd);
      const conformanceRuns = fixtureRuns.filter((r) => r.expectedVerdict);
      const conformancePassCount = conformanceRuns.filter((r) => r.verdictMatched === true && r.structuredOutputValid === true).length;

      results.push({
        providerId: cand.providerId,
        modelId: cand.modelId || 'UNCONFIGURED',
        label: cand.label || `${cand.providerId}:${cand.modelId || 'UNCONFIGURED'}`,
        syntheticOnly: true,
        reservationId: preflight.isLive ? sharedReservationId : null,
        averageQualityScore: avgQuality,
        qualitySummary: {
          averageQualityScore: avgQuality,
          verdictAccuracyScore: capabilityScores.verdict_accuracy,
          structuredOutputScore: capabilityScores.structured_output,
          conformancePassed: conformanceRuns.length > 0 ? `${conformancePassCount}/${conformanceRuns.length}` : null,
          novelQualityDimensions: capabilityScores.novel_quality_dimensions
        },
        costSummary: {
          totalActualCostUsd: finalCostUsd,
          costEfficiencyScore: capabilityScores.cost_efficiency,
          paidInferenceOccurred: preflight.isLive && totalActualCostUsd > 0
        },
        capabilityScores,
        totalLatencyMs,
        totalInputTokens,
        totalOutputTokens,
        actualCostUsd: finalCostUsd,
        preflightErrorCode: preflight.ok === false ? preflight.errorCode : null,
        fixtureRuns
      });
    }
  } finally {
    if (sharedGrant) {
      revokeGatewayGrant(sharedGrant);
    }
    if (sharedReservationId && controlStore) {
      if (haltedOnUncertainCost && controlStore.markReservationPendingReconciliation) {
        await controlStore.markReservationPendingReconciliation({
          reservationId: sharedReservationId,
          actualUsd: Number(sharedActualUsd.toFixed(6)),
          estimatedUsd: Number(sharedEstimatedUsd.toFixed(6)),
          uncertainUsd: Number(Math.max(0.0001, sharedUncertainUsd).toFixed(6)),
          stagesCompleted: sharedDispatchedCount,
          resolutionNote: `Benchmark dihentikan segera karena biaya uncertain: ${haltReason || 'upstream_uncertain'}`.slice(0, 290),
          nowMs: nowProvider()
        }).catch(() => {});
      } else if (controlStore.settleReservation) {
        if (sharedDispatchedCount > 0) {
          await controlStore.settleReservation({
            reservationId: sharedReservationId,
            status: 'settled',
            actualUsd: Number(sharedActualUsd.toFixed(6)),
            estimatedUsd: Number(sharedEstimatedUsd.toFixed(6)),
            uncertainUsd: 0,
            stagesCompleted: sharedDispatchedCount,
            reconciliationKey: `auto_bench_${sharedReservationId}`,
            resolutionNote: `Benchmark sintetis v${BENCHMARK_VERSION} selesai (agregat <= $0.50).`,
            nowMs: nowProvider()
          }).catch(() => {});
        } else {
          await controlStore.settleReservation({
            reservationId: sharedReservationId,
            status: 'released',
            actualUsd: 0,
            estimatedUsd: 0,
            forceReconcileZero: true,
            resolutionNote: 'Dilepas tanpa dispatch upstream.',
            nowMs: nowProvider()
          }).catch(() => {});
        }
      }
    }
  }

  const allPreflightsFailed = candidates.length > 0 && Array.from(preflights.values()).every((p) => p.isLive && !p.ok);
  const firstFailPreflight = Array.from(preflights.values()).find((p) => p.isLive && !p.ok);

  const responseObj = {
    ok: !haltedOnUncertainCost && !allPreflightsFailed,
    ...(haltedOnUncertainCost ? { status: 502, code: 'BENCHMARK_HALTED_UNCERTAIN_COST', error: haltReason || 'Benchmark dihentikan karena error biaya tidak pasti pasca-dispatch.' } : {}),
    ...(!haltedOnUncertainCost && allPreflightsFailed && firstFailPreflight ? { status: firstFailPreflight.status, code: firstFailPreflight.errorCode, error: firstFailPreflight.error } : {}),
    benchmarkVersion: BENCHMARK_VERSION,
    suiteSelected: suite,
    benchmarkCategory: suite === 'novel_quality' || suite === 'novel'
      ? 'novel_writing_quality'
      : (suite === 'combined' || suite === 'all' ? 'combined_conformance_and_novel_quality' : 'infrastructure_contract_conformance'),
    executionMode: 'test',
    syntheticOnly: true,
    syntheticFixturesVerified: true,
    realManuscriptUsed: false,
    paidInferenceOccurred,
    allLiveCallsReservedBudget: true,
    haltedOnUncertainCost,
    aggregateWorstCaseUsd,
    workflowBudgetCapUsd: hardWfCap,
    reservationIds,
    winnerDeclaredFromMock: false,
    novelQualityValidatedFromMock: false,
    usedMockResponses,
    criteriaCount: BENCHMARK_CRITERIA.length,
    criteria: BENCHMARK_CRITERIA,
    novelQualityDimensions: NOVEL_QUALITY_DIMENSIONS,
    fixturesCount: activeFixtures.length,
    capabilitiesCovered: ['author', 'guardian', 'editor', 'auditor', 'context_adherence', 'structured_output', 'cost_efficiency'],
    recommendedModel: null,
    recommendationStatus: 'BELUM_DITETAPKAN',
    recommendationNote: 'Pemenang benchmark & klaim kualitas penulisan novel DILARANG ditetapkan dari mock response. Kualitas sastra dinilai terpisah dari efisiensi biaya setelah uji live berbayar yang disetujui pengarang.',
    generatedAt: new Date().toISOString(),
    results
  };

  if (sharedIdemClaim?.claimed && typeof controlStore?.finalizeIdempotencyClaim === 'function') {
    await controlStore.finalizeIdempotencyClaim({
      cacheKey: sharedIdemClaim.cacheKey,
      claimToken: sharedIdemClaim.claimToken,
      status: haltedOnUncertainCost ? 'pending_reconciliation' : (responseObj.ok ? 'completed' : 'failed'),
      httpStatus: responseObj.status || (responseObj.ok ? 200 : 422),
      reservationId: sharedReservationId,
      responseObj
    }).catch(() => {});
  }

  return responseObj;
}
