// One locked OpenRouter route per role, scoped to the synthetic N030 trial.
export const CHAPTER_TRIAL = 'TW-N030-FIVE-MODELS-01';
export const CHAPTER_MAX_USD = 0.99;
export const OPENROUTER = 'https://openrouter.ai';
export const CHAPTER_ENDPOINT = OPENROUTER + '/api/v1/chat/completions';
export const CHAPTER_HEADERS = Object.freeze({ 'Content-Type': 'application/json', 'X-OpenRouter-Cache': 'false' });

const string = { type: 'string' };
const nullable = { type: ['string', 'null'] };
const array = items => ({ type: 'array', items });
const object = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const choice = (...values) => ({ type: 'string', enum: values });
const card = ['card-n030#n030', 'outline#n030'];
const continuity = ['archive-n029#N029', 'archive-n029#scene-2'];
const canon = ['bible#v1', 'bible#flkr', 'bible#new-shift', 'bible#lina'];
const style = ['style#pov', 'diction#diction'];

export const CHAPTER_MODELS = Object.freeze([
  { id: 'AGT-01', code: 'PLAN', kind: 'CHAPTER_BLUEPRINT', policyProvider: 'deepinfra', provider: 'DeepInfra',
    model: 'moonshotai/kimi-k3.1-pro', revision: 'moonshotai/kimi-k3.1-pro-20261023', tag: 'deepinfra/bf16',
    input: 10000, output: 3072, reasoning: 'none', rates: [2, 10, 0], expected: [1000, 500, 0],
    evidence: [...card, ...continuity, 'bible#v1'], dependencies: [],
    schema: object({ pov: choice('lina'), beats: array(string), evidence: array(string) }),
    task: 'Susun 3–8 langkah bab dengan awal, perkembangan dan akhir. Sebut ID kartu bab, sumber kanon dan sambungan bab sebelumnya.' },
  { id: 'AGT-02', code: 'AUTHOR', kind: 'MANUSCRIPT_DRAFT', policyProvider: 'google-vertex', provider: 'Google',
    model: 'anthropic/claude-opus-5.5', revision: 'anthropic/claude-opus-5.5-20260921', tag: 'google-vertex/global',
    input: 14000, output: 32768, reasoning: 'low', rates: [4, 20, 8], expected: [1800, 10000, 2500],
    evidence: [...card, ...continuity, ...canon, ...style], dependencies: ['AGT-01'],
    schema: object({ text: string }),
    task: 'Tulis satu bab utuh dalam bahasa Indonesia, target 3.200 kata, harus 3.000–5.000. Ikuti rencana dan sumber. Pertahankan orang ketiga terbatas pada Lina, lanjutkan N029, dan tuntaskan konflik bab. Berhenti setelah adegan penutup.' },
  { id: 'AGT-03', code: 'GUARDIAN', kind: 'CANON_FINDINGS_REPORT', policyProvider: 'deepinfra', provider: 'DeepInfra',
    model: 'qwen/qwen3.8-27b', revision: 'qwen/qwen3.8-27b-20260814', tag: 'deepinfra/fp8',
    input: 58000, output: 3072, reasoning: 'none', rates: [0.2, 2.5, 0], expected: [11500, 900, 0],
    evidence: ['card-n030#n030', ...continuity, ...canon], dependencies: ['AGT-02'],
    schema: object({ verdict: choice('PASS', 'REVISE', 'BLOCK'),
      checks: array(object({ caseId: string, status: choice('COCOK', 'BERTENTANGAN', 'BELUM_TERCATAT'),
        evidenceRef: nullable, evidenceQuote: nullable, message: string })),
      findings: array(object({ evidenceRef: string, evidenceQuote: string, excerpt: string, correction: string })) }),
    task: 'Bandingkan ketiga kasus dalam canonCases dengan kanon aktif. Gunakan COCOK, BERTENTANGAN, atau BELUM_TERCATAT. Untuk dua status pertama gunakan ID dan kutipan persis dari sumber. Untuk BELUM_TERCATAT tulis “bukti belum cukup” dengan kedua kolom bukti null. Lalu audit draf dengan fakta, POV, waktu dan FLKR. Untuk setiap koreksi, pilih sumber LOCKED_CANON atau APPROVED_NARRATIVE dan salin kutipan persis dari teks sumber. Salin potongan draf yang hanya muncul sekali ke excerpt. Panjang excerpt dan correction masing-masing 1–250 karakter dan isinya harus berbeda. Gunakan REVISE hanya untuk koreksi lokal yang memenuhi syarat tersebut. Gunakan BLOCK bila perubahan besar diperlukan. Pisahkan temuan draf dari kasus kontrol.' },
  { id: 'AGT-04', code: 'EDITOR', kind: 'EDITORIAL_REPORT', policyProvider: 'deepinfra', provider: 'DeepInfra',
    model: 'deepseek/deepseek-v4.1-flash', revision: 'deepseek/deepseek-v4.1-flash-20260910', tag: 'deepinfra/fp8/flex',
    input: 62000, output: 4096, reasoning: 'none', rates: [0.16, 0.48, 0], expected: [12000, 600, 0],
    evidence: [], dependencies: ['AGT-02', 'AGT-03'],
    schema: object({ summary: string, reviewedCases: array(string), changes: array(object({ before: string, after: string })) }),
    task: 'Gunakan laporan Guardian. Salin semua ID kasus yang ditinjau. Terapkan hanya koreksi draf persis yang didukung findings dalam urutan yang sama. Pertahankan fakta yang cocok dan jangan masukkan fakta yang belum tercatat. Bila findings kosong, berikan changes kosong.' },
  { id: 'AGT-05', code: 'AUDIT_BLIND', kind: 'INDEPENDENT_ASSESSMENT', policyProvider: 'deepinfra', provider: 'DeepInfra',
    model: 'z-ai/glm-5.3', revision: 'z-ai/glm-5.3-20260816', tag: 'deepinfra/fp4/flex',
    input: 58000, output: 8192, reasoning: 'low', rates: [0.72, 3.2, 0], expected: [11500, 1000, 1800],
    evidence: ['card-n030#n030', ...continuity, ...canon, ...style], dependencies: ['AGT-04'],
    schema: object({ verdict: choice('PASS', 'BLOCK'), reasons: array(string) }),
    task: 'Periksa draf akhir secara independen terhadap sumber. Periksa kelengkapan pembuka, perkembangan dan penutup, kesinambungan, POV, kanon dan FLKR. Tahan jika ada konflik atau bab belum utuh.' }
].map(stage => Object.freeze(stage)));

export function chapterWire(stage, messages) {
  const [prompt, completion] = stage.rates;
  return { model: stage.model, max_tokens: stage.output, stream: false, reasoning: { effort: stage.reasoning }, messages,
    provider: { only: [stage.tag], order: [stage.tag], allow_fallbacks: false, require_parameters: true,
      zdr: true, data_collection: 'deny', max_price: { prompt, completion, request: 0 } },
    response_format: { type: 'json_schema', json_schema: { name: stage.id.toLowerCase().replace('-', '_'), strict: true, schema: stage.schema } } };
}

export function chapterStageCost(stage, input = stage.input, output = stage.output, includeCacheWrite = true) {
  const [prompt, completion, write] = stage.rates;
  return (input * (prompt + (includeCacheWrite ? write : 0)) + output * completion) / 1e6;
}

export const CHAPTER_RESERVE_USD = Math.ceil(CHAPTER_MODELS.reduce((total, stage) => total + chapterStageCost(stage), 0) * 1e6) / 1e6;
export const CHAPTER_ESTIMATED_USD = Math.round(CHAPTER_MODELS.reduce((total, stage) => {
  const [input, visible, reasoning] = stage.expected;
  return total + chapterStageCost(stage, input, visible + reasoning, false);
}, 0) * 10000) / 10000;
