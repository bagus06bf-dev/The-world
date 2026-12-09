import { freezeRecord } from './agent-profiles.js';
import { createKnowledgeStore, makeSourceRegistry } from './intelligence-knowledge.js';

export const SYNTHETIC_PROJECT = 'tw-intelligence-synthetic';
export const SYNTHETIC_CANON_VERSION = 'v1.19-synthetic';
export const REQUIRED_CANON_VERSION = 'v1.19';

const base = { projectId: SYNTHETIC_PROJECT, kind: 'SYNTHETIC', sensitivity: 'SYNTHETIC' };
function document(sourceId, sourceType, title, content, annotations, extra = {}) {
  return { ...base, sourceId, sourceType, title, version: '1', format: 'markdown', content, annotations, ...extra };
}
function unit(type, domain, memoryCategory, fields = {}) {
  return { type, domain, memoryCategory, status: 'LOCKED_CANON', ...fields };
}
const planning = { status: 'PLANNED', scope: 'PLANNING_ONLY' };
const narrative = { status: 'APPROVED_NARRATIVE' };
const scene01 = { story: 10, realWorld: 2000, narrative: 1, firstLife: 100, acquired: 10 };

export const SYNTHETIC_SOURCES = freezeRecord([
  document('bible', 'STORY_BIBLE', 'Story Bible sintetis', `# Volume 1 {#v1}
Di Port Kaca, mercusuar memakai lentera manual. Aturan umum berlaku selama cerita.
## Pengecualian {#v1-exception}
Saat badai, jendela ruang lentera boleh ditutup untuk melindungi api.
## FLKR {#flkr}
Ingatan kehidupan pertama Bagus bersifat selektif. Relevansi sebuah kategori tidak membuktikan penguasaan setiap detail.
### Lentera {#flkr-lantern}
Bagus secara selektif mengingat prinsip menjaga api lentera dari angin. Detail konstruksi tetap belum diverifikasi.
### Kode menara {#flkr-code}
Kategori sandi ada dalam inventaris uji. Kode akses spesifik belum diketahui.
## Bagus {#bagus}
Bagus dipanggil Gus di pelabuhan.
## Lina {#lina}
Lina mengurus inventaris lentera di menara.
## Keluarga {#family}
Lina adalah sepupu Bagus.
## Lokasi cadangan {#lina-known}
Lina mengetahui lokasi sumbu cadangan.
## Kunci {#late-knowledge}
Bagus baru mengetahui letak kunci setelah pertemuan kedua.
## Runtuhnya dermaga {#future-event}
Dermaga Timur runtuh setelah musim badai berikutnya.
## Catatan pemeriksaan {#audit-secret}
Arsip pemeriksaan menggunakan referensi Bendera Sore.
## Jadwal jaga {#old-shift}
Penjaga malam bekerja di bawah jadwal lama sampai waktu cerita 9.
## Jadwal pengganti {#new-shift}
Penjaga malam bekerja di bawah jadwal baru mulai waktu cerita 10.`, {
    v1: unit('VOLUME_RULE', 'canon', 'CANON', { volume: 1, entities: ['lantern'], fact: { key: 'lantern.mechanism', value: 'manual' },
      definesEntities: [{ id: 'lantern', name: 'Lentera', aliases: ['pelita'] }] }),
    'v1-exception': unit('RULE_EXCEPTION', 'canon', 'CANON', { entities: ['lantern'] }),
    flkr: unit('FLKR_POLICY', 'canon', 'CANON', { entities: ['bagus'], volume: 1, details: { categories: ['lantern', 'tower-codes'], coverage: 'SYNTHETIC_SAMPLE' } }),
    'flkr-lantern': unit('FLKR_RECORD', 'character', 'CHARACTER', { entities: ['bagus', 'lantern'], scope: 'FIRST_LIFE',
      knowers: ['bagus'], flkr: { category: 'lantern', kind: 'SELECTIVE' }, temporal: { firstLife: { from: 85 } } }),
    'flkr-code': unit('FLKR_RECORD', 'character', 'CHARACTER', { entities: ['bagus'], scope: 'FIRST_LIFE',
      knowers: ['bagus'], flkr: { category: 'tower-codes', kind: 'CATEGORY_ONLY' } }),
    bagus: unit('CHARACTER_STATE', 'character', 'CHARACTER', { entities: ['bagus'],
      definesEntities: [{ id: 'bagus', name: 'Bagus', aliases: ['Gus'] }] }),
    lina: unit('CHARACTER_STATE', 'character', 'CHARACTER', { entities: ['lina'],
      definesEntities: [{ id: 'lina', name: 'Lina', aliases: ['Nona Penjaga'] }] }),
    family: unit('WORLD_FACT', 'character', 'CHARACTER', { entities: ['bagus', 'lina'],
      relationships: [{ from: 'bagus', to: 'lina', type: 'FAMILY_OF', temporal: { story: { from: 1 } } }] }),
    'lina-known': unit('KNOWLEDGE_FACT', 'character', 'CHARACTER', { entities: ['lina', 'lantern'], scope: 'CHARACTER_KNOWN',
      knowers: ['lina'], temporal: { story: { from: 2 }, acquired: { from: 3 } },
      relationships: [{ from: 'lina', to: 'lantern', type: 'KNOWS_ABOUT', temporal: { acquired: { from: 3 } } }] }),
    'late-knowledge': unit('KNOWLEDGE_FACT', 'character', 'CHARACTER', { entities: ['bagus'], scope: 'CHARACTER_KNOWN',
      knowers: ['bagus'], temporal: { story: { from: 15 }, acquired: { from: 20 } } }),
    'future-event': unit('EVENT', 'timeline', 'TIMELINE', { entities: ['bagus'],
      temporal: { story: { from: 50 }, narrative: { from: 45 } } }),
    'audit-secret': unit('AUDIT_NOTE', 'canon', 'PROJECT', { scope: 'AUDIT_ONLY', entities: ['lina'] }),
    'old-shift': unit('TIMELINE_CONSTRAINT', 'timeline', 'TIMELINE', { temporal: { story: { until: 9 } } }),
    'new-shift': unit('TIMELINE_CONSTRAINT', 'timeline', 'TIMELINE', { temporal: { story: { from: 10 } } })
  }, { version: SYNTHETIC_CANON_VERSION }),
  document('outline', 'MASTER_OUTLINE', 'Outline sintetis', `## N001 {#n001}
Rencanakan pembukaan di ruang lentera.
## N030 {#n030}
Kembalikan fokus ke janji lama di mercusuar.
## N045 {#n045}
Rencanakan akibat badai pada jalur pelabuhan.`, {
    n001: unit('OUTLINE', 'planning', 'PROJECT', { ...planning, chapter: 'N001', entities: ['lantern'] }),
    n030: unit('OUTLINE', 'planning', 'PROJECT', { ...planning, chapter: 'N030', entities: ['bagus'] }),
    n045: unit('OUTLINE', 'planning', 'PROJECT', { ...planning, chapter: 'N045', entities: ['lina'] })
  }),
  document('card-n001', 'CHAPTER_CARD', 'Kartu bab N001 sintetis', `# N001 · Ruang Lentera {#n001}
Bagus menemui Lina di mercusuar dan memeriksa lentera. Izinkan detail indrawi setempat.
## Adegan 1 {#n001-scene-1}
Fokus pada tindakan Bagus menghadapi angin di ruang lentera.`, {
    n001: unit('CHAPTER_CARD', 'planning', 'WORKING', { ...planning, chapter: 'N001', entities: ['bagus', 'lantern'],
      details: { scenePOV: 'bagus', clocks: scene01, opening: true, focus: 'memeriksa lentera', setting: 'Port Kaca',
        creativeBoundaries: ['Detail indrawi lokal diizinkan', 'Mekanisme lentera dan fakta dunia tetap mengikat'] } }),
    'n001-scene-1': unit('SCENE_PLAN', 'planning', 'WORKING', { ...planning, chapter: 'N001', entities: ['bagus', 'lantern'],
      details: { scenePOV: 'bagus', clocks: scene01 } })
  }),
  document('card-n030', 'CHAPTER_CARD', 'Kartu bab N030 sintetis', '# N030 {#n030}\nLina bertemu kembali dengan Bagus.', {
    n030: unit('CHAPTER_CARD', 'planning', 'WORKING', { ...planning, chapter: 'N030', entities: ['lina', 'bagus'],
      details: { scenePOV: 'lina', clocks: { ...scene01, story: 40, narrative: 30, acquired: 40 },
        focus: 'menagih janji', setting: 'Port Kaca', creativeBoundaries: ['Jaga POV Lina'] } })
  }),
  document('style', 'STYLE_GUIDE', 'Pedoman gaya sintetis', '# Sudut pandang {#pov}\nGunakan orang ketiga terbatas per adegan.', {
    pov: unit('STYLE_RULE', 'style', 'EDITORIAL')
  }),
  document('diction', 'DICTION_GUIDE', 'Kendali diksi sintetis', '# Diksi {#diction}\nUtamakan verba konkret dan dialog pendek.', {
    diction: unit('DICTION_RULE', 'style', 'EDITORIAL')
  }),
  document('archive-n029', 'APPROVED_MANUSCRIPT', 'Arsip N029 sintetis', { id: 'N029',
    content: 'Lina mengunci pintu mercusuar sebelum kembali ke dermaga.\n\n## Adegan 2 {#scene-2}\nBagus menunggu sampai cahaya padam.' }, {
    N029: unit('MANUSCRIPT_TEXT', 'narrative', 'NARRATIVE', { ...narrative, entities: ['lina'],
      temporal: { story: { from: 39 }, narrative: { from: 29 } } }),
    'scene-2': unit('SCENE_MEMORY', 'narrative', 'EPISODIC', { ...narrative, entities: ['bagus', 'lina'],
      temporal: { story: { from: 39 }, narrative: { from: 29 } } })
  }, { format: 'chapter-json' }),
  document('archive-n001', 'APPROVED_MANUSCRIPT', 'Arsip N001 sintetis', `# Janji {#promise}
Bagus berjanji untuk kembali ke mercusuar membawa sumbu cadangan.
## Penanda {#marker}
Sebuah tanda biru ditinggalkan di ambang pintu.
## Alur {#arc}
Janji di mercusuar mengawali alur pertemuan kembali.`, {
    promise: unit('CHAPTER_MEMORY', 'narrative', 'NARRATIVE', { ...narrative, chapter: 'N001', entities: ['bagus', 'lantern'],
      temporal: { story: { from: 10 }, narrative: { from: 1 } },
      details: { stateDelta: { entityId: 'bagus', field: 'promiseToLina', value: 'open' } } }),
    marker: unit('FORESHADOWING', 'narrative', 'NARRATIVE', { ...narrative, chapter: 'N001', entities: ['lantern'],
      temporal: { story: { from: 10 }, narrative: { from: 1 } },
      relationships: [{ from: 'bagus', to: 'lantern', type: 'FORESHADOWS' }] }),
    arc: unit('STORY_ARC_MEMORY', 'narrative', 'NARRATIVE', { ...narrative, chapter: 'N001', entities: ['bagus', 'lina'],
      temporal: { story: { from: 10 }, narrative: { from: 1 } } })
  })
]);

// Repository-reviewed pins attest to these synthetic versions and their annotations.
const APPROVED_SYNTHETIC_DIGESTS = {
  bible: '84fd8c0c6a8a2cc11f0a441724ff602ed979112a074eef468a8a09caeccfb6ea',
  outline: '6e72ff30a66eccd5fa290cacbb9968ff8c89fe0f956fe57803a594f42e1317f6',
  'card-n001': '47de3436fe6c1b97743625727914c25de1e72b2bfbfd224b480b1a5ab29ec6fe',
  'card-n030': 'a1cb782ef9bd419315bc59304c8fd99229fda58855d9cc668de4f156a77e5eb1',
  style: '1dc23bba904ebd21ea81bf28fcdb36439a32cfe23224fc29f68386b57018f760',
  diction: 'd0159bd5d4c54362bbc44ba3f10354bcafe7f2e8ea5da56bca808b65825fb13b',
  'archive-n029': '42732a821ff1819569388b7ae2eae5c26acea5e0d24f16b2dbccd4dea84e5c42',
  'archive-n001': '5392d0058be23eb502ab8b5f8a9eb41dcffdb8fda8040906995f2da92ab5786f'
};

export async function createSyntheticKnowledgeStore() {
  const registry = makeSourceRegistry({
    projectId: SYNTHETIC_PROJECT, kind: 'SYNTHETIC', requiredCanonVersion: SYNTHETIC_CANON_VERSION,
    decisions: SYNTHETIC_SOURCES.map(({ sourceId, sourceType, version }) => ({
      projectId: SYNTHETIC_PROJECT, kind: 'SYNTHETIC', sourceId, sourceType, version,
      digest: APPROVED_SYNTHETIC_DIGESTS[sourceId], decisionId: 'local-fixture-v1:' + sourceId
    }))
  });
  const store = createKnowledgeStore(registry);
  await store.activate(SYNTHETIC_SOURCES);
  return store;
}
