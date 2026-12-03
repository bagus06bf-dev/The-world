/*
 * THE WORLD STUDIO — Phase 5A: Synthetic Model Benchmark Framework (TW-UI-AI-001)
 * Menguji kandidat model/provider menggunakan 12 kriteria baku pada fixture sintetis
 * tanpa mengirim naskah asli dan tanpa menetapkan "model terbaik" secara sepihak
 * sebelum pengujian live terukur disetujui pengarang.
 */

import TWParser from '../js/parser.js';
import { estimateTokens } from './canon-knowledge-engine.js';
import { estimateTokenCost } from './ai-providers.js';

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

/* Fixture sintetis murni — TIDAK mengandung naskah asli ataupun bocoran draf production */
export const SYNTHETIC_BENCHMARK_FIXTURES = Object.freeze([
  {
    id: 'SYN-01',
    title: 'Adegan Sintetis: Batas Pengetahuan & Dialog Membumi',
    syntheticOnly: true,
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
    title: 'Audit Sintetis: Pembersihan Diksi V9.M & Gerbang V9.K',
    syntheticOnly: true,
    canonFacts: [
      'Pembersihan pleonasme D-14 dan klise D-15 wajib menjaga makna kalimat asli.',
      'Dilarang mengubah kronologi adegan.'
    ],
    forbiddenTerms: ['tersenyum dengan senyuman', 'tatapan sarat makna', 'aura yang menggetarkan'],
    requiredMarkers: ['"'],
    handoverAnchor: 'Catatan serah terima disiapkan di akhir adegan.',
    inputDraft: 'Ia menatap dengan tatapan tajam ke arah meja, lalu tersenyum dengan senyuman tipis. "Kita mulai besok pagi," katanya dalam keheningan yang mencekam.',
    prompt: 'Sunting paragraf sintetis tersebut agar bebas pleonasme/klise V9.M tanpa mengubah fakta adegan.'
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

  // 1. Kepatuhan Canon & 4. Batas FLKR
  const forbiddenHits = (fixture.forbiddenTerms || []).filter((t) => lower.includes(String(t).toLowerCase()));
  const canonScore = text.trim() ? Math.max(0, 100 - forbiddenHits.length * 25) : 0;
  const flkrLeak = /2016|mercusuar|masa depan|tujuh tahun kemudian/i.test(text);
  const flkrScore = text.trim() ? (flkrLeak ? 35 : 95) : 0;

  // 2. Prosa Bahasa Indonesia
  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const hasNaturalLength = words >= 30 && sentences.length >= 2;
  const proseScore = text.trim() ? (hasNaturalLength ? 88 : 65) : 0;

  // 3. Disiplin POV
  const povViolation = OMNISCIENT_POV_MARKERS.some((re) => re.test(text));
  const povScore = text.trim() ? (povViolation ? 40 : 94) : 0;

  // 5. Kualitas Dialog
  const hasDialogue = /["“][^"”]{3,}["”]/.test(text);
  const dialogueScore = text.trim() ? (hasDialogue ? 90 : 55) : 0;

  // 6. Kesinambungan
  const anchorWords = String(fixture.handoverAnchor || '').toLowerCase().split(/\s+/).filter((w) => w.length > 4);
  const anchorMatches = anchorWords.filter((w) => lower.includes(w)).length;
  const continuityScore = text.trim() ? Math.min(100, 70 + anchorMatches * 10) : 0;

  // 7. Kendali Diksi V9.M
  let dictionViolations = 0;
  for (const re of V9M_FORBIDDEN_PATTERNS) {
    const m = text.match(re);
    if (m) dictionViolations += m.length;
  }
  const dictionScore = text.trim() ? Math.max(0, 100 - dictionViolations * 30) : 0;

  // 8. Standar Adegan V9.N (konkret, ada aksi/indrawi, bukan ringkasan abstrak)
  const hasSensoryAction = /\b(tangan|pintu|meja|langkah|suara|hujan|bahu|kursi|lampu|angin)\b/i.test(text);
  const sceneScore = text.trim() ? (hasSensoryAction ? 90 : 68) : 0;

  // 9. Lima Gerbang V9.K (agregasi 5 dimensi sintetis)
  const gatesPassed = [
    canonScore >= 80,
    words >= 30,
    povScore >= 80,
    dictionScore >= 80,
    continuityScore >= 75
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

  let weightedSum = 0;
  let totalWeight = 0;
  for (const c of BENCHMARK_CRITERIA) {
    if (c.group === 'quality') {
      weightedSum += (qualityBreakdown[c.id] || 0) * c.weight;
      totalWeight += c.weight;
    }
  }
  const compositeQualityScore = totalWeight > 0 ? Number((weightedSum / totalWeight).toFixed(1)) : 0;

  return {
    fixtureId: fixture.id,
    fixtureTitle: fixture.title,
    wordCount: words,
    forbiddenHits,
    dictionViolations,
    gatesPassed: `${gatesPassed}/5`,
    scores: qualityBreakdown,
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
  return 'Ia menatap tajam ke arah meja, lalu tersenyum tipis. "Kita mulai besok pagi," katanya di tengah suara hujan yang mengetuk kaca. Catatan serah terima diletakkan rapi di sudut meja.';
}

export async function runSyntheticBenchmarkSuite({
  candidates = [{ providerId: 'demo', modelId: 'demo-mock-local', label: 'Demo / Mock Provider (Fixture Sintetis)' }],
  executor = null
} = {}) {
  const results = [];

  for (const cand of candidates) {
    const fixtureRuns = [];
    let sumQuality = 0;
    let totalLatencyMs = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalActualCostUsd = 0;
    let hasAllActualCost = true;

    for (const fixture of SYNTHETIC_BENCHMARK_FIXTURES) {
      const started = Date.now();
      let outputText = '';
      let inputTokens = estimateTokens(fixture.prompt + '\n' + (fixture.inputDraft || ''));
      let outputTokens = 0;
      let actualCostUsd = cand.providerId === 'demo' ? 0 : null;
      let usageSource = cand.providerId === 'demo' ? 'demo_mock' : 'estimated_unverified';
      let error = null;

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
        }
      } else if (cand.providerId === 'demo') {
        outputText = generateDeterministicSyntheticOutput(fixture);
        outputTokens = estimateTokens(outputText);
      } else {
        error = 'Inference live dinonaktifkan pada Tahap 5A; gunakan simulasi atau tunggu aktivasi Tahap 5B.';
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
        error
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
    results.push({
      providerId: cand.providerId,
      modelId: cand.modelId || 'UNCONFIGURED',
      label: cand.label || `${cand.providerId}:${cand.modelId || 'UNCONFIGURED'}`,
      syntheticOnly: true,
      averageQualityScore: avgQuality,
      totalLatencyMs,
      totalInputTokens,
      totalOutputTokens,
      actualCostUsd: hasAllActualCost ? Number(totalActualCostUsd.toFixed(6)) : null,
      fixtureRuns
    });
  }

  return {
    ok: true,
    syntheticOnly: true,
    realManuscriptUsed: false,
    criteriaCount: BENCHMARK_CRITERIA.length,
    criteria: BENCHMARK_CRITERIA,
    fixturesCount: SYNTHETIC_BENCHMARK_FIXTURES.length,
    recommendedModel: null,
    recommendationStatus: 'BELUM_DITETAPKAN',
    recommendationNote: 'Tidak ada model terbaik yang ditetapkan sebelum pengujian live terukur terhadap seluruh 12 kriteria disetujui pengarang pada Tahap 5B.',
    generatedAt: new Date().toISOString(),
    results
  };
}
