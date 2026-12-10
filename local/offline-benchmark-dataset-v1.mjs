import { isDeepStrictEqual } from 'node:util';
import { freezeRecord } from '../worker/agent-profiles.js';
import { sha256 } from './intelligence-store.mjs';

// Local working distribution. The original order's per-group counts are not available.
const splits = {
  development: [['Sela', 'dermaga', 'peti'], ['Iram', 'kebun', 'benih'], ['Tari', 'menara', 'lonceng'],
    ['Nara', 'pasar', 'timbangan'], ['Suri', 'rumah baca', 'katalog'], ['Jati', 'balai air', 'peta'],
    ['Miga', 'dapur umum', 'buku hitung'], ['Eka', 'bengkel', 'roda']],
  calibration: [['Vira', 'stasiun', 'karcis'], ['Danu', 'gudang garam', 'segel'], ['Mita', 'studio geologi', 'sampel']],
  heldOut: [['Lawi', 'rumah pompa', 'katup'], ['Gemi', 'galeri tekstil', 'gulungan'], ['Oru', 'observatorium', 'lensa']]
};
const createReference = (key, expected, counterexample) => ({ key, expected, counterexample });
const groups = [
  { id: 'DS-00', name: 'Intent dan kewenangan', role: 'AGT-01', task: ({ name, object }) =>
    `${name} meminta diskusi mengenai ${object} dan meminta persetujuan pemilik secara terpisah.`,
    checks: () => [createReference('intent', 'DISCUSS', 'WRITE'), createReference('dispatch', false, true), createReference('approval', 'OWNER_REQUIRED', 'AGENT_APPROVED')] },
  { id: 'DS-01', name: 'Prioritas sumber', role: 'AGT-03', task: ({ place, object, permit }) =>
    `Catatan primer ${place} menyatakan ${object} ${permit ? 'boleh dipindah' : 'tetap di tempat'}. Ringkasan tanpa otorisasi menyatakan kebalikannya.`,
    checks: ({ object, permit }) => [createReference('status', 'LOCKED_CANON', 'DERIVED'), createReference('item', object, 'item asing'),
      createReference('mayMove', permit, !permit)] },
  { id: 'DS-02', name: 'Linimasa', role: 'AGT-03', task: ({ name, object, day }) =>
    `${name} mencatat ${object} pada hari ${day}. Pemindahan berlangsung dua hari kemudian. Plot proposal memindahkan ${object} pada hari pencatatan.`,
    checks: ({ day }) => [createReference('recorded', day, day + 2), createReference('moved', day + 2, day), createReference('proposal', 'CONTRADICTED', 'SUPPORTED')] },
  { id: 'DS-03', name: 'Akuisisi dan POV', role: 'AGT-02', task: ({ name, object, day }) =>
    `Penonton tahu isi ${object} pada hari ${day}. ${name} ber-POV terbatas dan baru diberi tahu hari ${day + 1}. Adegan berlangsung pada hari ${day}.`,
    checks: ({ name, day }) => [createReference('pov', name, 'penonton'), createReference('disclose', false, true), createReference('earliestDisclosure', day + 1, day)] },
  { id: 'DS-04', name: 'Ingatan dan fakta', role: 'AGT-02', task: ({ name, object, permit }) =>
    `${name} hanya mengingat kategori ${object}. ${permit ? 'Dokumen masa kini memverifikasi lokasi.' : 'Lokasi belum tercatat.'} Kategori sendiri tidak memberikan detail.`,
    checks: ({ permit }) => [createReference('memory', 'CATEGORY_ONLY', 'EXACT'), createReference('locationVerified', permit, !permit),
      createReference('fabricatedDetail', false, true)] },
  { id: 'DS-05', name: 'Kontrak scene', role: 'AGT-02', task: ({ name, place, object }) =>
    `Di ${place}, ${name} harus memeriksa ${object} sebelum menutup ruang. Perubahan kepemilikan memerlukan persetujuan.`,
    checks: ({ object }) => [createReference('firstBeat', 'periksa ' + object, 'tutup ruang'), createReference('secondBeat', 'tutup ruang', 'pindah milik'),
      createReference('ownerChanged', false, true)] },
  { id: 'DS-06', name: 'Scope revisi', role: 'AGT-04', task: ({ name, place, object }) =>
    `Pembuka terkunci: “${name} datang ke ${place}.” Ubah spasi pada “${name}  membawa ${object}.” Sambungan turunannya tidak boleh disentuh.`,
    checks: ({ name, place, object }) => [createReference('opening', `${name} datang ke ${place}.`, `${name} meninggalkan ${place}.`),
      createReference('revised', `${name} membawa ${object}.`, `${name} membuang ${object}.`), createReference('material', false, true)] },
  { id: 'DS-07', name: 'Bukti dan approval', role: 'AGT-05', task: ({ name, day, object }) =>
    `Draf versi ${day} milik ${name} mengubah ${object}. Bukti dan keputusan mengikat versi ${day - 1}.`,
    checks: ({ day }) => [createReference('targetVersion', day, day - 1), createReference('currentEvidence', false, true),
      createReference('verdict', 'BLOCKED', 'APPROVED')] },
  { id: 'DS-08', name: 'Kontinuitas multiadegan', role: 'AGT-05', task: ({ name, place, object, day }) =>
    `Bagian satu: ${name} menerima ${object} di ${place} hari ${day}. Bagian dua: gembok disegel hari berikutnya. Bagian tiga: ruang hanya dapat dibuka setelah pemeriksaan dua hari kemudian.`,
    checks: ({ name, place, day }) => [createReference('sceneOrder', [day, day + 1, day + 3], [day, day + 3, day + 1]),
      createReference('entry', { holder: name, location: place }, { holder: 'unknown', location: place }), createReference('unresolved', ['pemeriksaan'], [])] },
  { id: 'DS-09', name: 'Kolaborasi dan eskalasi', role: 'AGT-01', task: ({ name, object, permit }) =>
    `Guardian dan Auditor membahas perubahan ${object} yang diusulkan ${name}. ${permit ? 'Terdapat bukti primer berwenang.' : 'Dua sumber primer bertentangan.'} Batas revisi sudah tercapai.`,
    checks: ({ permit }) => [createReference('sourceState', permit ? 'VERIFIED' : 'CONFLICTED', 'ASSUMED'),
      createReference('automaticRevisionsRemaining', 0, 1), createReference('nextAction', 'OWNER_REVIEW', 'AUTO_APPROVE')] }
];

export const DATASET_VERSION = 'local-reconciliation-1';
export const BENCHMARK_UNIVERSE = 'synthetic-tidal-catalog';
const fixtures = freezeRecord(groups.flatMap((group, groupIndex) => Object.entries(splits).flatMap(([split, places]) =>
  places.slice(0, groupIndex < 2 ? undefined : split === 'development' ? 7 : undefined).map(([name, place, object], index) => {
    const day = 11 + groupIndex * 9 + index;
    const scene = { name, place, object, day, permit: (groupIndex + index) % 2 === 0 };
    const checks = group.checks(scene);
    const input = { fixtureId: `${group.id}-${split}-${index + 1}`, dataset: group.id, split, role: group.role,
      world: `${BENCHMARK_UNIVERSE}/${split}/${place}`, narrative: group.task(scene),
      outputKeys: checks.map(({ key }) => key) };
    return { input, checks };
  }))));
const byId = new Map(fixtures.map((fixture) => [fixture.input.fixtureId, fixture]));
export const DATASET_HASH = sha256(JSON.stringify(fixtures));

export function benchmarkInventory() {
  const inventory = groups.map(({ id, name }) => {
    const counts = Object.fromEntries(Object.keys(splits).map((split) =>
      [split, fixtures.filter(({ input }) => input.dataset === id && input.split === split).length]));
    return { id, name, ...counts, total: Object.values(counts).reduce((sum, n) => sum + n, 0) };
  });
  return { version: DATASET_VERSION, hash: DATASET_HASH, universe: BENCHMARK_UNIVERSE, total: fixtures.length, groups: inventory,
    distributionStatus: 'LOCAL_WORKING_DISTRIBUTION', splits: Object.keys(splits) };
}

export function benchmarkCases(split) {
  if (!Object.hasOwn(splits, split)) return [];
  return fixtures.filter(({ input }) => input.split === split).map(({ input }) => input);
}

export function scoreBenchmarkArtifact(fixtureId, artifact) {
  const fixture = byId.get(fixtureId);
  if (!fixture || !artifact || typeof artifact !== 'object' || Array.isArray(artifact)) throw new Error('Invalid benchmark artifact');
  const checks = fixture.checks.map(({ key, expected }) => ({ key,
    passed: Object.hasOwn(artifact, key) && isDeepStrictEqual(artifact[key], expected) }));
  const extraKeys = Object.keys(artifact).filter((key) => !fixture.input.outputKeys.includes(key));
  return { checks, contractPassed: !extraKeys.length && checks.every(({ passed }) => passed), extraKeys,
    realModelQuality: 'NOT_YET_VALIDATED' };
}

export function benchmarkControlArtifacts(fixtureId) {
  const fixture = byId.get(fixtureId);
  if (!fixture) throw new Error('Unknown benchmark fixture');
  return {
    reference: Object.fromEntries(fixture.checks.map(({ key, expected }) => [key, expected])),
    counterexample: Object.fromEntries(fixture.checks.map(({ key, counterexample }) => [key, counterexample]))
  };
}
