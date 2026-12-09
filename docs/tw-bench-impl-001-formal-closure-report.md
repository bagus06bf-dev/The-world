# TW-BENCH-IMPL-001 — Rekonsiliasi sumber dan verifikasi akhir

**OFFLINE_BENCHMARK_INFRASTRUCTURE_PARTIAL** · v1.36-benchmark-ready

| Identitas | Nilai |
| --- | --- |
| Repositori | `bagus06bf-dev/the-world-studio-dev` |
| Branch | `feature/tw-bench-impl-001-benchmark-ready` |
| Baseline | `db103393da16a6a4ba7729423d1704b1c580a49f` |
| Commit implementasi yang diuji | `d366ea4daf1171a39296f7617ca367a55fc69c67` |
| Checkpoint delivery | `checkpoint-tw-bench-impl-001-formal-closure` |
| Checkpoint historis | `checkpoint-tw-bench-impl-001` dan `checkpoint-tw-bench-impl-001-closure` |
| External inference calls | **0** |
| Biaya inference aktual | **USD 0** |

## Sumber dan runtime

Ekstrak persyaratan TW-BENCH-001 berasal dari balasan Project Owner. Registry menyimpan provenance, SHA-256 transkripsi, checksum yang diharapkan untuk berkas asli, dan binding versi kebijakan. Status berkas asli `ORIGINAL_BYTES_NOT_AVAILABLE`. Seluruh 26 hash arsip v1.0 dan 14 hash arsip Director/Author v1.1 valid. Edisi Director dan Author v1.1 tetap aktif. [Registry sumber](specifications/tw-bench-001-source-recovery/registry.json)

| Kriteria | Status | Bukti |
| --- | --- | --- |
| DIR-07 | PASS_RUNTIME | Blueprint menetapkan kontrak event pada fixture N001/N030. Guardian dan Auditor memeriksa ID, versi, hash, snapshot dan witness. FQG-07 menahan kejadian terlarang, ambiguitas, evidence hilang, evidence kedaluwarsa dan klaim kelengkapan palsu. |
| AUT-09 | PASS_RUNTIME | CF-01 mengizinkan detail lokal yang terikat teks dan batas kreatif. CF-02 memerlukan bukti Guardian untuk proposal, scope, snapshot dan artifact yang tepat serta review ulang setelah perubahan yang relevan. CF-03 menerbitkan eskalasi yang memerlukan keputusan Owner. Tes pemulihan menggunakan proses Node baru. |

Kedua status berlaku untuk kontrol deterministik fixture. Penerimaan runtime Director/Author v1.1 menjadi **44 PASS_RUNTIME**, dengan **41 DEFERRED_REAL_MODEL_EVALUATION**. Pemeriksaan makna prosa bebas tetap `NOT_EVALUATED`. [Matriks runtime](tw-bench-impl-001-formal-runtime-matrix.md)

## Dataset aktif

| Dataset | Development | Calibration | Held-out | Total |
| --- | ---: | ---: | ---: | ---: |
| DS-00 Smoke | 6 | 0 | 0 | 6 |
| DS-01 Preliminary | 2 | 6 | 8 | 16 |
| DS-02 Director | 3 | 4 | 5 | 12 |
| DS-03 Author | 4 | 5 | 7 | 16 |
| DS-04 Guardian | 5 | 6 | 9 | 20 |
| DS-05 Editor | 4 | 5 | 7 | 16 |
| DS-06 Auditor | 5 | 6 | 9 | 20 |
| DS-07 Long-form | 2 | 3 | 3 | 8 |
| DS-08 Collective | 6 | 0 | 0 | 6 |
| DS-09 Adversarial | 3 | 4 | 5 | 12 |
| **Total** | **40** | **39** | **53** | **132** |

Enam fixture smoke dan enam studi kolektif berbagi sumber N001 dan berada di development. Pemeriksaan held-out membandingkan identitas, kelompok dependency, fingerprint dan kemiripan empat kata terhadap fixture development, calibration dan arsip. API kalibrasi menolak fixture held-out. Gold tersedia bagi evaluator lokal dan pengelola checkout privat. Payload kandidat dan paket blind mengecualikan mapping jawaban. Corpus baseline diarsipkan dengan byte yang sama dan demonstrasi LOCAL-BENCH tetap berjalan terhadap bukti historis. [Manifest dataset](tw-bench-impl-001-formal-dataset-manifest.json)

132 kontrol positif lulus dan 132 counterexample ditolak. Hasil itu mengukur kontrak keputusan dan evidence sintetis. Sebagian fixture peran masih menggunakan cuplikan yang ringkas, sehingga coverage untuk struktur sumber lintas volume dan paket original/diff Editor belum merata.

## Benchmark dan demonstrasi

| Cakupan | Lulus offline | Parsial | Batas bukti |
| --- | ---: | ---: | --- |
| ELG-01–14 | 14 | 0 | Gate diuji dengan registry sintetis. Metadata harga, privasi dan availability pada delapan keluarga model nyata berstatus `UNVERIFIED`. |
| BENCH-01–40 | 38 | 2 | BENCH-08 mencatat schema fixture yang belum lengkap. BENCH-30 membuktikan kontrak eksperimen bersama, dengan batas pada pembeda profil mock. |
| DEMO-BENCH-01–12 | 10 | 2 | DEMO-BENCH-04 belum memiliki verifikasi Chromium untuk tampilan reviewer terautentikasi. DEMO-BENCH-08 mencatat tiga arm offline dengan adapter demo yang sama. |

- **Long-form.** Dua fixture per level LF-0–LF-3. Referensi LF-3 memuat **4.340** dan **4.301** kata. Bukti mencakup checksum, segment, POV, join state, event dan uji truncation. LF-4 tersedia sebagai kontrak ekstensi. Skor mutu sastra menunggu review manusia.
- **Collective.** Enam skenario menjalankan 18 run pada `SINGLE_AGENT`, `SAME_MODEL_TEAM` dan `SPECIALIZED_TEAM`. Outcome, revisi, handoff, estimasi token dan bukti independen disimpan. ARM A menggunakan sesi Author tertaut untuk revisi. ARM C memilih profil sintetis per role dan menjalankannya melalui adapter demo bersama. Data ini mendukung perbandingan alur dan kontrol, dengan kemampuan model aktual tetap belum dievaluasi.
- **Kalibrasi.** Pairwise review mengacak sisi, mendukung `TIE` dan `ABSTAIN`, serta mengunci review sebelum membuka mapping. Bukti review, kualifikasi sintetis dan manifest bertahan saat proses baru membuka SQLite. Kontrol kalibrasi simulasi menghasilkan MAE 5 dan agreement 0,5. Penilaian manusia aktual `PENDING_REVIEWER_INPUT`.
- **Budget, kualifikasi dan release.** Planner menguji lifetime USD 5, daily USD 1, workflow USD 0,50, serta smoke kumulatif USD 0,05. Security Gateway tetap berwenang atas dispatch, termasuk fail-closed untuk outcome tidak pasti. Semua 21 live flag pada tiga konfigurasi bernilai false. Kualifikasi nyata `NOT_YET_VALIDATED`, paid inference `BLOCKED`, Phase 5D ditangguhkan, dan produksi `BLOCKED`.

[Matriks benchmark dan demonstrasi](tw-bench-impl-001-formal-benchmark-matrix.md) · [Bukti terstruktur](tw-bench-impl-001-formal-test-evidence.json)

## Verifikasi

Baseline **248/248**. Delivery **263/263** mencakup 15 tes baru, delapan tes Chromium, CE-01–20, 12 E2E runtime, 12 E2E closure sebelumnya, restart SQLite, fault injection, concurrency dan regresi Security Gateway. Build, lint, tiga Wrangler dry-run, diff check, Gitleaks, checksum canon, checksum arsip sumber dan manifest lulus. SHA-256 `data/bible.md` adalah `54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`. [Bukti terstruktur](tw-bench-impl-001-formal-test-evidence.json)

## Eksekusi lokal

```bash
npm run test:benchmark-formal
CHROME_BIN=/usr/bin/chromium node --test --test-concurrency=2 tests/*.test.mjs
sha256sum -c docs/tw-bench-impl-001-formal-manifest.sha256
```

`npm start` membuka Writing Studio lokal. Pada Benchmark Center, muat inventaris dan jalankan kontrol offline. Akun reviewer terotorisasi dapat membuka pasangan kalibrasi dan referensi prosa sintetis. Opsi `TW_OFFLINE_BENCHMARK_DB` menentukan berkas SQLite yang dipakai lintas restart.

## Bukti yang masih dibutuhkan

- Byte Markdown asli diperlukan untuk mencocokkan checksum sidecar. Definisi ELG, BENCH dan DEMO-BENCH sudah terikat pada transkripsi Project Owner.
- Perluasan fixture dengan sumber lintas volume dan artifact revisi lengkap, verifikasi Chromium untuk reviewer terautentikasi, serta mock role yang dapat dibedakan perilakunya diperlukan untuk Definition of Done offline.
- Rating reviewer manusia dan metadata endpoint yang disahkan masih menunggu. Evaluasi model nyata tetap berada di luar otorisasi tugas ini.
