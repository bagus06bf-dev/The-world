# TW-BENCH-ELG-002 — First Endpoint Readiness

**Keputusan 1 Desember 2026** — `openai/gpt-5.6-luna` pada tag `azure` tetap **Q0 · METADATA_UNVERIFIED**. Pengikatan ke Security Gateway dan adapter smoke lulus pengujian lokal. Bukti privat akun, workspace, key, dan ledger aktual masih diperlukan untuk menilai Q1. Biaya inferensi aktual **USD 0**.

| Identitas | Nilai |
| --- | --- |
| Baseline | `v1.36-benchmark-ready` |
| Source commit | `4ae9e4fabb31f53d87a65d51c6e0f39b8ceee511` |
| Source checkpoint | `checkpoint-tw-bench-elg-001-refresh-20261201` |
| Branch | `feature/tw-bench-impl-001-benchmark-ready` |
| Checkpoint lokal | `checkpoint-tw-bench-elg-002` |
| Revisi publik | `openai/gpt-5.6-luna-20260709` |
| Identitas endpoint | Azure · `openai/gpt-5.6-luna-20260709` |

## Bukti endpoint

Tiga GET metadata OpenRouter menghasilkan HTTP 200 sekitar 15.54 WIB. Filter dibatasi pada pasangan model/tag tersebut. Tag dan pencocokan prefiks `azure` mengarah ke satu endpoint pada daftar model. Baris ZDR yang cocok secara persis memuat `safety_retention: false`. Status publik operasional, dengan uptime publik 100% pada jendela 5 menit, 30 menit, dan 1 hari. Kapasitas publik 1.050.000 konteks, 922.000 prompt, dan 128.000 completion. Endpoint memublikasikan dukungan `response_format` dan `structured_outputs`. Sepuluh kandidat lain tetap menggunakan bukti checkpoint sumber. [Snapshot dan SHA-256 respons GET](readiness-evidence.json)

| Tarif terpublikasi | Dasar | Tier mulai 272.000 prompt token |
| --- | ---: | ---: |
| Input per sejuta token | USD 0,20 | USD 0,40 |
| Output per sejuta token | USD 1,20 | USD 1,80 |
| Cache read per sejuta token | USD 0,02 | USD 0,04 |
| Cache write per sejuta token | USD 0,25 | USD 0,50 |

Tarif publik juga mencantumkan pencarian web USD 0,01 per permintaan. Envelope hanya mengirim teks sintetis dan skema JSON. Tarif model pada respons publik konsisten dengan checkpoint sumber. Tidak ada biaya aktual yang direkonsiliasi dengan OpenRouter pada tahap ini.

## Matriks eligibility

`PASS_RUNTIME` menunjukkan pemeriksaan jalur kode dengan bukti lokal. `PASS` untuk metadata publik dibatasi pada kondisi yang dipublikasikan penyedia. `UNKNOWN` menandai bukti yang masih diperlukan.

| ID | Sebelum | Sesudah | Bukti dan batas verifikasi |
| --- | --- | --- | --- |
| ELG-01 | PASS | PASS | ID model dan revisi katalog cocok dengan identitas endpoint. |
| ELG-02 | PASS | PASS | Pencocokan tag dan prefiks hanya menghasilkan satu endpoint, dengan tag persis `azure`. |
| ELG-03 | UNKNOWN | UNKNOWN | ZDR endpoint publik terkonfirmasi. Kebijakan efektif akun, workspace, dan key belum terverifikasi. |
| ELG-04 | UNKNOWN | UNKNOWN | Baris publik menetapkan `safety_retention: false`. Bukti pengecualian efektif di akun untuk Google dan provider lain masih diperlukan. |
| ELG-05 | PASS | PASS | GET publik terbaru dan pencocokan revisi dengan katalog ZDR. Tes menolak bukti kedaluwarsa. Bukti privasi akun dinilai pada ELG-03 dan ELG-04. |
| ELG-06 | PASS | PASS | Tarif dan tier publik cocok. Gateway mengikat pagu harga serta menolak drift tarif atau reservasi yang berubah. |
| ELG-07 | PASS | PASS | Window dan batas prompt publik mencukupi untuk envelope sintetis. |
| ELG-08 | PASS | PASS | Batas completion publik mencukupi. Adapter meneruskan batas eksplisit 350 token dan menolak perubahan batas yang disetujui. |
| ELG-09 | PASS | PASS | Dukungan JSON Schema tercantum. Adapter menerima kontrak nonstreaming dengan `strict: true`. |
| ELG-10 | PASS | PASS | Status dan uptime publik teramati melalui GET. |
| ELG-11 | UNKNOWN | UNKNOWN | Reservasi dan headroom sintetis diuji. Kredit, pemakaian kredit, limit key, saldo yang tersisa, dan headroom ledger proyek aktual belum terverifikasi. |
| ELG-12 | UNKNOWN | PASS_RUNTIME | Runner dan adapter live yang sama mengikat grant ke akun/key, model, satu endpoint, batas output dan reservasi. Transport diuji dengan mock. Jalur eksternal masih terkunci. |
| ELG-13 | PASS | PASS | Runner hanya membangun input dari fixture `SYN-03`. Bukti yang dikirim klien dan penggantian prompt ditolak. |
| ELG-14 | UNKNOWN | UNKNOWN | Settlement dan pending reconciliation menggunakan receipt sintetis. Kemampuan akuntansi provider dan ledger proyek aktual belum terverifikasi. |

Definisi dan status sebelumnya dapat dilacak ke sumber yang dipulihkan dan snapshot checkpoint asal. [Definisi sumber](../specifications/tw-bench-001-source-recovery/TW-BENCH-IMPL-001_Source_Recovery.md) · [Snapshot sebelum perubahan](../tw-bench-elg-001/refresh-20261201/screening-snapshot.json)

## Pengikatan gateway dan pengujian

Jalur cloud smoke untuk target ini memerlukan sesi pemilik dengan email, konfirmasi biaya, seluruh feature gate yang sudah ada, serta bukti Q1 sisi server yang mengikat key ke workspace dan keputusan smoke khusus dari pemilik. Keputusan tersebut terpisah dari referensi persetujuan rehearsal. Runner membandingkan identitas, ZDR, kapasitas dan tarif dengan metadata aktual sebelum reservasi. Gateway mengikat envelope ke grant atomik sekali pakai berdasarkan keputusan pemilik. Adapter memeriksa freshness lagi sebelum menyerahkan request dan memakai batas 350 token, satu tag di `only` dan `order`, `allow_fallbacks: false`, `require_parameters: true`, `zdr: true`, `data_collection: deny`, cache nonaktif, serta `max_price` dari tarif endpoint. Exact path tidak mencoba ulang dispatch. Receipt yang hilang, berbeda identitas, atau belum dapat diverifikasi masuk jalur pending reconciliation. [Runner smoke](../../worker/ai-smoke.js) · [Gateway](../../worker/ai-security-gateway.js) · [Adapter](../../worker/ai-providers.js)

Transport mock menerima satu request lokal setelah ledger mengonfirmasi reservasi USD **0,013274** untuk fixture, dengan jatah konservatif 12.000 input, 350 output dan cadangan 1.024 token reasoning dalam perhitungan biaya. Receipt USD 0,003 merupakan data sintetis. Nominal reservasi lokal ini digunakan untuk verifikasi pengikatan. Proposal controlled smoke menunggu Q1. Pagu tetap USD 5 lifetime, USD 1 daily, USD 0,50 workflow, dan USD 0,05 cumulative smoke.

| Verifikasi | Hasil |
| --- | --- |
| Integrasi exact gateway baru | 6/6 |
| Rehearsal exact eligibility sebelumnya | 3/3 |
| Regresi provider, security gateway dan staging Phase 5A–5C-R3 | 52/52 |
| Build dan lint | Lulus |
| Git diff check dan checksum manifest | Lulus |
| Gitleaks | 0 temuan |
| SHA-256 canon `data/bible.md` | `54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092` |
| Live flags runtime pada tiga konfigurasi | 21/21 `false` |
| GET terautentikasi akun dan rekonsiliasi aktual | NOT_EXECUTED · bukti atau akses baca yang terotorisasi belum tersedia |

Hasil negatif mencakup akun/actor yang keliru, klaim Q1 atau persetujuan terpisah yang hilang, injeksi bukti lewat body, fallback, variasi tag yang ambigu, metadata kedaluwarsa dan berubah, pagu reservasi yang salah, headroom habis, kegagalan konfirmasi dispatch, serta receipt yang perlu direkonsiliasi. Pengujian positif menggunakan salinan flag dan kredensial fixture secara in-process dengan `fetchImpl` lokal. Konfigurasi aplikasi, canon, dataset, LCR, prompt, rubrik, dan hard gate tetap identik dengan sumber. [Tes integrasi](../../tests/tw-bench-exact-gateway.test.mjs) · [Tes rehearsal](../../tests/tw-bench-exact-eligibility.test.mjs)

## Bukti yang masih diperlukan

1. Attestation Project Owner yang mengikat akun dan workspace pada key yang akan digunakan, termasuk strict ZDR, pengecualian Safety Retention untuk Google dan provider lain, logging input/output nonaktif, response cache nonaktif, `data_collection: deny`, serta BYOK dan private endpoint nonaktif.
2. Bukti baca-saja akun melalui akses yang terotorisasi ke `GET /api/v1/key` dan `GET /api/v1/credits`, atau ekspor terverifikasi atas informasi yang setara. Pemeriksaan ini tidak mendapatkan secret runtime maupun akses baca ledger proyek aktual. Checkpoint sebelumnya mencatat HTTP 401 untuk GET tanpa autentikasi. Kredit, penggunaan, limit key, dan saldo yang tersisa tetap tidak diketahui. [Bukti historis](../tw-bench-elg-001/screening-snapshot.json)
3. Ledger aktual yang menunjukkan headroom pada seluruh batas dan prosedur pengaitan receipt. Hasil mock mendukung pemeriksaan lokal. Q1, bukti receipt aktual, dan keputusan smoke akan dicatat sebagai tahapan terpisah.

**Tidak ada POST inferensi eksternal, pemakaian provider berbayar atau gratis, deployment, atau mutasi produksi. Biaya USD 0. Controlled live smoke menunggu Q1 dan keputusan eksplisit Project Owner.**
