# TW-BENCH-IMPL-001 — Penutupan offline final

**OFFLINE_BENCHMARK_INFRASTRUCTURE_COMPLETE** · `v1.36-benchmark-ready`

| Identitas | Nilai |
| --- | --- |
| Repositori | `bagus06bf-dev/the-world-studio-dev` |
| Branch | `feature/tw-bench-impl-001-benchmark-ready` |
| Baseline penutupan formal | `d7c1fbc907dd234ddb4a595473969bd1571385fa` |
| Commit implementasi yang diuji | `ca8f65a26f34a9c726364f426a8a7eb0378b7408` |
| Referensi delivery | `refs/tags/checkpoint-tw-bench-impl-001-targeted-closure` |
| Riwayat review | Draft PR #1–#5 dipertahankan |
| External inference | **0 panggilan · USD 0** |

## Sumber resmi

Berkas yang dikirim Project Owner diarsipkan dengan byte asli. SHA-256 `45e482ab302574f877d00eea379a325e49b9fd4836b5aad9e189b7f9a1d113c9` cocok dengan sidecar dan registry. Provenance tetap `PROJECT_OWNER_SUPPLIED_RECOVERED_EXCERPT`, dengan transkripsi dan registry sebelumnya tersimpan sebagai riwayat. Arsip dan approval v1.0/v1.1 dipertahankan. Cakupan dokumen asli adalah ekstrak persyaratan yang relevan. [Registry sumber](specifications/tw-bench-001-source-recovery/registry.json)

## Kriteria yang ditutup

| ID | Hasil | Bukti |
| --- | --- | --- |
| BENCH-08 | PASS_RUNTIME | Schema peran memvalidasi seluruh 132 fixture. Guardian mengikat sumber lintas volume, otoritas, relasi bukti dan waktu. Editor memeriksa naskah asli, scope dan rekonstruksi patch. Auditor menerima versi asli dan revisi serta kontrak penilaian independen, dengan laporan terdahulu di sisi evaluator. Uji negatif menolak field absen, versi usang, ref asing, diff palsu dan kontrak cacat. |
| DEMO-BENCH-04 | PASS_RUNTIME | Chromium desktop dan Android menjalankan alur OAuth lokal dengan identity provider fixture, state/nonce, allowlist dan cookie sesi. Reviewer membuka naskah dan rubrik, memasukkan skor simulasi, menerima bobot yang dihitung server, lalu melihat record yang sama setelah proses baru dibuka. Akses tanpa sesi, held-out, reveal sebelum lock dan kiriman versi lama ditolak. |
| BENCH-30 | PASS_RUNTIME | Kontrak per arm mengikat tujuan, snapshot, constraints, target, ruang lingkup akses, batas dua revisi dan budget USD 0. Penggantian konfigurasi yang tidak setara ditolak. |
| DEMO-BENCH-08 | PASS_RUNTIME | Enam skenario menghasilkan 18 workflow terisolasi. Adapter demo mengeluarkan receipt profil dan perilaku per panggilan. Bukti mencakup lineage, revisi, evaluasi independen, estimasi token dan pengeluaran nol. Salah pemetaan peran ditolak. |

Matriks akhir mencatat **40/40 BENCH**, **12/12 DEMO-BENCH**, **14/14 ELG**, dan **44 PASS_RUNTIME Director/Author v1.1**. **41** kriteria evaluasi model nyata Director/Author tetap ditangguhkan. [Matriks acceptance](tw-bench-impl-001-targeted-acceptance-matrix.md)

## Dataset dan perbandingan

Dataset aktif `source-reconciliation-2` berisi 132 fixture pada split **40 development / 39 calibration / 53 held-out**. Kuota DS-00–DS-09 berturut-turut **6, 16, 12, 16, 20, 16, 20, 8, 6, 12**. Seluruh fixture N001 tetap dalam keluarga development. Schema memverifikasi snapshot, otoritas, anchor, hash, tipe keluaran, scope dan bukti spesifik peran. Ground truth, koreksi referensi dan laporan sebelum lock tetap berada di sisi evaluator. **132** kontrol positif lulus dan **132** counterexample ditolak. Dataset formal sebelumnya tersedia byte-identik di modul arsip, dan record SQLite memakai dataset hash untuk memisahkan versi. [Manifest dataset](tw-bench-impl-001-targeted-dataset-manifest.json)

Pada kontrol bersih, arm single-agent mencapai verdict sintetis PASS dengan satu panggilan mock, sementara kedua tim memakai lima. Pada skenario regresi Editor, tim model sama memperbaiki kesalahan POV melalui satu revisi yang kemudian diverifikasi, sementara profil Editor spesialis menghasilkan tindakan yang mempertahankan POV sejak awal. Tiga arm tetap gagal ketika cacat melebihi batas revisi atau bukti peristiwa tidak lengkap. Perilaku ini ditetapkan dalam fixture dan menguji pengukuran benchmark. [Bukti 18 run](tw-bench-impl-001-targeted-test-evidence.json)

## Verifikasi dan batas

- Baseline **263/263** dan delivery **268/268**, termasuk **10 pengujian Chromium**. Lima tes tambahan mencakup schema negatif, perbandingan arm, dan reviewer desktop/Android.
- Restart penyimpanan, concurrency, regresi Security Gateway, build, lint, tiga Wrangler dry-run, Gitleaks, diff check, manifest, arsip sumber dan checksum canon lulus.
- SHA-256 `data/bible.md` tetap `54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`. Seluruh live flag tetap false.
- Kalibrasi manusia `PENDING_REVIEWER_INPUT`. Metadata endpoint aktual `UNVERIFIED`. Kualifikasi model dan kecerdasan kolektif aktual `NOT_YET_VALIDATED`. Paid inference `BLOCKED`. Staging dan produksi tetap diblokir.

## Ulangi verifikasi lokal

```bash
CHROME_BIN=/usr/bin/chromium npm run test:benchmark-targeted
CHROME_BIN=/usr/bin/chromium node --test --test-concurrency=2 tests/*.test.mjs
sha256sum -c docs/tw-bench-impl-001-targeted-manifest.sha256
(cd docs/specifications/tw-bench-001-source-recovery && sha256sum -c original-file.sha256)
```
