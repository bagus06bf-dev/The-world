// Immutable staging fixtures shared by the runtime and the offline seeder.
export const SYNTHETIC_STAGING_MARKER = '[SYNTHETIC_ONLY_FIXTURE]';


export const STAGING_SYNTHETIC_BIBLE_MD = [
  '# SYNTHETIC CANON STAGING — PROJECT MERPATI (NON-CANON)',
  'Edisi Konsolidasi v1.19-Synthetic — TW-STAGE-01',
  SYNTHETIC_STAGING_MARKER,
  'Baseline staging sintetis terisolasi (bukan Story Bible production).',
  '',
  '# Volume 1 — Pondasi Dunia Sintetis',
  '## A. Ringkasan Eksekutif Sintetis',
  'Baseline staging sintetis Proyek Merpati (non-production, 0 kata kanon asli).',
  '## D. Prinsip Dasar Sintetis',
  'Setiap tokoh di tahun 2008 beroperasi dalam batas kota pelabuhan kecil tanpa akses pengetahuan pasca-2008.',
  '## H. Framework Logika & Konsistensi Realitas (FLKR — Sintetis Staging)',
  '1. Pasal FLKR-01 (Batas Pengetahuan): Tokoh aktif pada bab 2008 DILARANG mengetahui Proyek Merpati (2012) maupun Proyek Atlas (2015).',
  '2. Pasal FLKR-02 (Disiplin POV Terbatas): Narasi dibatasi ketat pada persepsi indrawi tokoh sudut pandang.',
  '',
  '# Volume 7 — Linimasa Sintetis Staging',
  '## A. Kronologi Utama Sintetis',
  '### 2007',
  '- 2007-10-14: [ARSIP] Arsip bernomor 09 diterima di Stasiun Kota Lama.',
  '### 2008',
  '- 2008-05-10: [BENGKEL] Raka mengelola bengkel motor kecil; Proyek Merpati belum berdiri.',
  '### 2012',
  '- 2012-03-01: [PROYEK] Program fiktif Proyek Merpati baru resmi dibuka.',
  '',
  '# Volume 8 — Arsitektur Bab Sintetis Staging',
  '## A. Kartu Bab',
  '### N001 — Sore Hujan di Bengkel Kota Lama',
  'Waktu dan ruang: 2008-10-14 sore, Bengkel Kota Lama (sintetis staging)',
  'Rujukan: V1.D, V1.H; Target 3.000–3.500 kata',
  'Fokus bab: Raka menutup pintu seng bengkel saat hujan turun dan memeriksa catatan servis bersama Dimas.',
  'Emosi dan tensi: Waspada tenang saat kunci loker 14 belum ditemukan.',
  'Komedi atau jeda: Interaksi pendek tentang kopi hangat di meja kerja.',
  'Rujukan worldbuilding: V1.H; V7.A',
  'Tokoh yang terlibat: Raka, Dimas',
  'Tokoh yang berdialog: Raka, Dimas',
  'Kedudukan dan porsi tokoh: Raka sebagai POV utama.',
  'Ending dan sambungan: Kunci loker 14 hilang di halaman parkir sebelum pintu bengkel dikunci.',
  '## J. Kontrol Struktur & Kontinuitas Sintetis',
  'Pastikan jangkar serah terima antarbab konsisten dan tidak melompati kronologi.',
  '',
  '# Volume 9 — Pedoman Editorial Sintetis Staging',
  '## A. Prinsip Prosa',
  'Prosa konkret berbahasa Indonesia baku.',
  '## B. Standar Aksi & Indrawi',
  'Gunakan detail visual, auditif, dan taktil.',
  '## C. Ketajaman Dialog',
  'Dialog ringkas berkarakter.',
  '## D. Disiplin POV Terbatas',
  'Gunakan persepsi indrawi Raka secara ketat tanpa omniscient slip.',
  '## E. Kesinambungan Antarbab',
  'Hormati handover bab sebelumnya.',
  '## I. Sapaan & Ragam Bahasa',
  'Sapaan alami dan konsisten.',
  '## K. Lima Gerbang Editorial',
  'V9.K.1 Kebenaran Fakta, V9.K.2 Bobot 3000 kata, V9.K.3 Disiplin POV, V9.K.4 Kendali Diksi, V9.K.5 Serah Terima.',
  '## M. Kendali Diksi Sintetis',
  'Hindari pleonasme dan klise abstrak.',
  '## N. Standar Adegan',
  'Adegan konkret dengan tujuan dan konfrontasi jelas.',
  '## O. Checklist Audit Akhir',
  'Matriks pemeriksaan FLKR & lima gerbang sebelum persetujuan.',
  '',
  '# Volume 10 — Keputusan & Kendali Sintetis',
  '## M. Keputusan Pengarang Sintetis',
  'Staging hanya boleh memakai kanon dan draf sintetis.',
  ''
].join('\n');

export const STAGING_SYNTHETIC_CHAPTER_N001 = {
  id: 'N001',
  syntheticOnly: true,
  syntheticMarker: SYNTHETIC_STAGING_MARKER,
  title: 'Sore Hujan di Bengkel Kota Lama (Sintetis Staging)',
  timelineNote: '2008-10-14 sore — Bengkel Kota Lama (Sintetis)',
  content: [
    'Hujan sore turun lebih cepat dari perkiraan ketika Raka menarik pintu seng bengkel pada Oktober 2008.',
    'Di atas meja kerja, buku catatan servis masih terbuka pada halaman kosong dengan noda oli di sudut kanan.',
    '"Kunci loker 14 belum ketemu di parkiran," ujar Dimas dari ambang pintu sambil mengebaskan jaketnya yang basah.'
  ].join('\n\n'),
  handoverNote: 'Kunci loker 14 masih hilang di halaman parkir saat bengkel hendak ditutup.',
  authorNote: 'Fixture bab N001 khusus pengujian staging terisolasi [SYNTHETIC_ONLY_FIXTURE].',
  snapshots: [],
  status: 'staging_synthetic',
  updatedAt: '2026-11-29T00:00:00.000Z'
};


export const STAGING_SYNTHETIC_WORKSPACE = Object.freeze({ lastChapter: 'N001' });

const chapterJson = JSON.stringify(STAGING_SYNTHETIC_CHAPTER_N001);
const workspaceJson = JSON.stringify(STAGING_SYNTHETIC_WORKSPACE);

export function matchesStagingJsonFixture(kind, value, chapterId) {
  const snapshot = JSON.stringify(value);
  return kind === 'workspace' ? snapshot === workspaceJson : chapterId === 'N001' && snapshot === chapterJson;
}
