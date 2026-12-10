# TW-AGT-IMPL-002 · Requirement and Acceptance Traceability

## Otoritas yang tersedia

Checkout baseline dan riwayat dokumen repositori memuat TW-AGT-001, TW-AGT-002, laporan dan manifest v1.32, serta closure Phase 5C-R3. Registry baseline memuat AC-01–AC-14 dan permission matrix. Bobot rubric, threshold, FQG-01–12 dan 12 demonstrasi untuk rilis ini tersedia dari Master Implementation Order. Dokumen sumber penuh TW-AGT-003–008, prompt resminya dan definisi tiap ID acceptance dalam kelompok tersebut tidak ditemukan. Status sumber adalah **SPECIFICATION_SOURCE_INCOMPLETE**.

Teks dalam `prompts/` berstatus `PROVISIONAL_IMPLEMENTATION`. Arti otonomi A0–A3, Style DNA delapan dimensi, EC-01–12, AUC-01–14, MCC-01–15, taksonomi lengkap CT-01–06, subthreshold per agent dan ketentuan diskualifikasi resmi menunggu sumber otoritatif. FLKR V1.H dan inventaris 95 kategori juga belum tersedia. Implementasi memakai aturan eksplisit dari Master Order, registrasi fixture sintetis baseline, dan izin AC baseline. Label runtime dalam tabel mencakup perilaku pada kolom bukti.

## Requirement Traceability Matrix

| Requirement | Sumber | Implementasi | Bukti | Status |
| --- | --- | --- | --- | --- |
| A · Lima profil dan izin yang digunakan runtime | AGT-001 dan Master Order §6 | `worker/agent-profiles.js`, `local/specialized-agents.mjs`, `local/collaboration-runtime.mjs` | E2E-01, E2E-09, E2E-12, pemilihan model, tes baseline gateway | PASS_RUNTIME |
| A1 · Director memilih workflow, menyusun blueprint, dependensi dan release recommendation | Master Order §6 A1 | `makeBlueprint`, `taskSequence`, `requestRevision`, `RELEASE` | E2E-01/03/05/06, Chromium | PASS_RUNTIME |
| A1 · Otonomi A0–A3 dan penalaran strategis model | AGT-003 | Status provisional dan jalur eskalasi pemilik | Teks resmi dan evaluasi model belum tersedia | BLOCKED_MISSING_SPECIFICATION |
| A2 · Generasi melalui gateway, POV, konteks Volume 1, FLKR, draft versioning, scene dan continuation | AGT-002 dan Master Order §6 A2 | `composeDraft`, `compileContext`, `MANUSCRIPT_DRAFT`, `SCENE_MANIFEST` | E2E-01/02/03, tes generation route, truncated draft, CE-04–09 | PASS_RUNTIME |
| A2 · Style DNA, seluruh batas CF resmi dan kualitas bab 3.000–5.000 kata | AGT-004 | Peran provisional, target eksplisit, output sintetis diberi label abbreviated | Style DNA dan definisi batas resmi belum tersedia. Kualitas literer memerlukan model nyata. | BLOCKED_MISSING_SPECIFICATION |
| A3 · Otoritas fakta, bukti, POV, FLKR, temuan dan revalidasi | AGT-002 dan Master Order §6 A3 | `assessClaims`, `persistClaims`, `finding_verification`, `EVIDENCE_PACKAGE` | E2E-02/03/04/05/08, CE-03/07/08/09/19 | PASS_RUNTIME |
| A3 · Katalog FLKR resmi, penalaran lintas volume dan seluruh mode audit | AGT-005 dan canon resmi | Compiler dan task contract mendukung fixture dengan bukti terstruktur | Katalog resmi dan definisi mode lengkap belum tersedia | BLOCKED_MISSING_SPECIFICATION |
| A4 · Patch terikat hash, batas region, revalidasi material dan laporan perubahan | Master Order §6 A4 | `editorialReview`, `applyEditorialPatch`, `REVISION_PATCH` | E2E-04/08, stale patch dan protected region | PASS_RUNTIME |
| A4 · EC, taksonomi lengkap perubahan dan penyuntingan literer per tingkat | AGT-006 | Profil dan prompt provisional. Jalur fixture menjalankan patch terbatas. | EC dan definisi CT lengkap belum tersedia. Kualitas editorial model belum diuji. | BLOCKED_MISSING_SPECIFICATION |
| A5 · Pass 1 blind, persist sebelum Pass 2, verifikasi temuan dan coverage | Master Order §6 A5 | `AUDIT_BLIND`, `AUDIT_VERIFY`, dua jenis report immutable | E2E-01/04/09/10, Chromium | PASS_RUNTIME |
| A5 · AUC dan kalibrasi evaluasi sastra independen | AGT-007 | Require fixture gate hard checks. Hasil sastra nyata tidak diberi skor. | Teks AUC belum tersedia | BLOCKED_MISSING_SPECIFICATION |
| B · Kompilasi prompt berversi dan pemisahan data | Master Order §7, AC baseline | `prompts/`, `compileAgentInstructions`, gateway dan compiler | E2E-01/09, CE pipeline dan regression prompt injection baseline | PASS_RUNTIME |
| C · Pesan, scope, dependency graph, task dan artifact registry | Master Order §8 | `local/collaboration-runtime.mjs`, SQLite migration | E2E-01/03/06/09/11/12, circular dependencies dan project isolation | PASS_RUNTIME |
| C · MCC lengkap dan ID rinci MAC-01–60 | AGT-008 | Kelas pesan dan aturan explicit Master Order | Sumber MCC dan definisi per-ID belum ditemukan | BLOCKED_MISSING_SPECIFICATION |
| D · Tiga mode, transisi, revalidasi, konflik dan kontrol pengguna | Master Order §9 | `taskSequence`, CAS, transisi di persistence, `control` | E2E-01/04/05, tes mode, transisi yang ditolak, restart HTTP dan Chromium | PASS_RUNTIME |
| E · Persistensi, migrasi, snapshot dan promoted state | Master Order §10 | SQLite WAL, foreign key, lineage, `narrative_state` | E2E-01/06/08/12, Node HTTP restart, tes narasi terpin | PASS_RUNTIME |
| F · Checkpoint dan recovery tanpa replay dispatch | Master Order §11 | `verifyCheckpoint`, `preDispatch`, `control RESUME` | E2E-06/07, shutdown setelah write, sebelum commit dan setelah commit, metadata tidak lengkap dan artifact rusak | PASS_RUNTIME |
| G · Counter dua putaran, dedup temuan dan verifikasi versi | Master Order §12 | `requestRevision`, `finding_verification`, CAS | E2E-03/04/05/08/11 | PASS_RUNTIME |
| H · Eligibility, gateway, biaya, Emergency Stop dan privasi | Master Order §13, R3 | `routeModel`, adapter demo dan Central AI Security Gateway, `attempt` | E2E-01/02/07/12, model stale/tidak layak, Emergency Stop, tes R3 | PASS_RUNTIME |
| H · Qualification model nyata | TW-BENCH-001 | `local/intelligence-benchmarks.mjs`, kontrak blind review | Fixture dan kontrak tersedia. Evaluasi model tidak diotorisasi. | DEFERRED_REAL_MODEL_EVALUATION |
| I · Weighted rubric, thresholds, FQG-01–12 dan hard gate | Master Order §14 | `finalQualityGate`, `QUALITY_GATE_REPORT` | E2E-01/10, incomplete draft, Chromium | PASS_RUNTIME |
| J · Inbox, pemilik, stale review dan transactional promotion | Master Order §15 | `decide`, token otorisasi server, `owner_decision` dan `narrative_state` | E2E-06/08/11/12, fake HTTP approval, state sintetis terpin | PASS_RUNTIME |
| K · Writing Studio dan akses riwayat | Master Order §16 | Context Inspector, API detail/riwayat/kontrol, panel artifact dan review | Chromium desktop dan Android, restart HTTP | PASS_RUNTIME |
| L · Readiness dan validasi registry | AGT-002 dan Master Order §17 | Registry, Context Inspector dan read-only source inventory | CE-01/02/18/19, baseline HTTP readiness, checksum canon | PASS_RUNTIME |
| L · Import canon asli atau semantic retrieval eksternal | Master Order §17 | Status aktual `INCOMPLETE`, semantic `DEFERRED` | Import asli dan external embedding di luar otorisasi | NOT_APPLICABLE_WITH_JUSTIFICATION |
| M · Runtime skenario yang bisa dirujuk | Master Order §18/20 | Matriks berikut | CE baseline, 12 E2E, kontrak, Chromium dan fault injection | PASS_RUNTIME |
| M · Qualification sastra dan penalaran model | Master Order §18/19 | Benchmark fixtures, blind comparison dan schemas | Belum menjalankan model nyata | DEFERRED_REAL_MODEL_EVALUATION |

## Acceptance Test Matrix

| Inventory | Cakupan yang dapat dirujuk | Status |
| --- | --- | --- |
| CE-01–CE-20 | Definisi dan pengujian tersedia di baseline. Seluruh suite dipertahankan. | PASS_RUNTIME |
| Director · 35 dalam inventory perencanaan | Jumlah final, ID dan pembagian tidak dapat diverifikasi. Bukti blueprint, delegasi, revisi dan release tersedia secara requirement-level. | BLOCKED_MISSING_SPECIFICATION |
| AUT-01–24 | Kelompok runtime diberikan. Definisi tiap ID belum ditemukan. Bukti sesuai requirement mencakup routing generasi, batas POV, kelengkapan, versi, dan keamanan. | BLOCKED_MISSING_SPECIFICATION |
| CG-01–28 | Kelompok runtime diberikan. Definisi tiap ID belum ditemukan. Bukti sesuai requirement mencakup evidence, temporal, POV, temuan, revalidasi dan eskalasi. | BLOCKED_MISSING_SPECIFICATION |
| ED-01–28 | Kelompok runtime diberikan. Definisi tiap ID belum ditemukan. Bukti sesuai requirement mencakup region, patch, hash, stale rejection dan revalidasi material. | BLOCKED_MISSING_SPECIFICATION |
| AUD-01–30 | Kelompok runtime diberikan. Definisi tiap ID belum ditemukan. Bukti sesuai requirement mencakup audit blind, coverage, rubric, gate dan review. | BLOCKED_MISSING_SPECIFICATION |
| MAC-01–12, MAC-13–24, MAC-25–40, MAC-41–50 | Empat kelompok requirement eksplisit dipetakan ke pengujian pesan, orchestrator, persistensi, recovery, concurrency, eligibility dan FQG. Definisi tiap ID belum ditemukan. | BLOCKED_MISSING_SPECIFICATION |
| AUT-25–50, CG-29–50, ED-29–50, AUD-31–50, MAC-51–60 | Rentang evaluasi model nyata dari Master Order. Fixture dan kontrak benchmark disiapkan. | DEFERRED_REAL_MODEL_EVALUATION |

Total **315** dan pembagian **200 runtime / 115 model** merupakan inventory perencanaan. Rincian eksplisit di luar Director memuat 180 runtime dan 100 model. Pembagian Director dan total final memerlukan TW-AGT-003 resmi. Jumlah execution tests dilaporkan terpisah dalam [laporan implementasi](tw-agt-impl-002-agent-intelligence-report.md).

| Demonstrasi Master Order §20 | Bukti | Status |
| --- | --- | --- |
| 01 · Full production N001 | Blueprint, dua pass Auditor, 12 FQG, `AWAITING_HUMAN_APPROVAL`, USD 0 | PASS_RUNTIME |
| 02 · Mandatory source hilang | CVG memblokir sebelum reservasi/dispatch simulasi | PASS_RUNTIME |
| 03 · Canon contradiction | Nilai lampu listrik ditolak dan diganti nilai manual. Guardian mengikat resolusi pada versi baru. | PASS_RUNTIME |
| 04 · Material editorial regression | Pergantian POV memicu `REVALIDATE`. Pass 2 menerima riwayat regresi. | PASS_RUNTIME |
| 05 · Revision limit | Restart mempertahankan counter. Dua revisi selesai dan `HUMAN_DECISION_REQUIRED` tercatat. | PASS_RUNTIME |
| 06 · Persistent restart | Proses HTTP dihentikan dan diganti. Restore blueprint, task attempt, snapshot, temuan, checkpoint dan owner record diuji. | PASS_RUNTIME |
| 07 · Uncertain dispatch | Proses berhenti setelah adapter simulasi. `OUTCOME_UNKNOWN` mempertahankan referensi ledger sintetis dan menahan retry. | PASS_RUNTIME |
| 08 · Stale approval | Pemilik aktual mesin uji mengirim referensi versi lama setelah versi baru. Runtime menolak dan registry keputusan tetap kosong. | PASS_RUNTIME |
| 09 · Blind audit isolation | Handoff pertama tidak menerima laporan. Pass 2 menemukan record pertama yang sudah commit. | PASS_RUNTIME |
| 10 · Quality vs hard gate | Skor fixture 99 disertai pelanggaran canon kritis tetap `BLOCKED`. | PASS_RUNTIME |
| 11 · Concurrent update | Dua proses meminta revisi pada versi sama. Hanya satu kenaikan counter tersimpan. | PASS_RUNTIME |
| 12 · Simulation isolation | Sumber di luar fixture, actor palsu dan proyek lain ditolak. Promosi terbatas pada namespace sintetis. | PASS_RUNTIME |
