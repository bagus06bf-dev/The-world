# TW-BENCH-ELG-002 — Rekonsiliasi bukti Project Owner

**Keputusan 1 Desember 2026** — `openai/gpt-5.6-luna` pada tag `azure` tetap **Q0 · METADATA_UNVERIFIED**. Bukti Project Owner mendukung konfigurasi historis. OpenRouter masih mencantumkan rute persis sebagai ZDR tanpa Safety Retention. Verifikasi privasi efektif pada key dan workspace, headroom anggaran, serta ledger aktual masih terbuka.

## Bukti yang direkonsiliasi

Project Owner menyampaikan ringkasan screenshot 28 November. Ringkasan mencatat Account Privacy ZDR only dengan Safety Retention ditolak, workspace The World Studio dengan semua kategori ZDR aktif, free training dan provisional providers nonaktif, serta dua guardrail berlaku pada satu key. Allowlist workspace berisi `amazon-bedrock`, `azure`, `google-vertex`, `deepinfra`, dan `mistral`. Tidak ada pembatasan model pada workspace. Daily Budget USD 1 aktif. Activity mencatat USD 0 dan 0 request untuk satu bulan terakhir pada waktu screenshot. File gambar asli belum ditemukan dalam lampiran atau arsip lokal. Bukti diarsipkan sebagai ringkasan historis yang disampaikan Project Owner.

Dua GET publik pada 1 Desember 2026 pukul 16.41.31 WIB cocok untuk satu tag `azure`, revisi `openai/gpt-5.6-luna-20260709`, dan `safety_retention: false`. OpenRouter mengembalikan HTTP 200 pada kedua GET. Microsoft mendokumentasikan perubahan Modified Abuse Monitoring untuk model yang tersedia sejak 1 November 2026 dan pemberitahuan minimal 30 hari sebelum perubahan untuk model terkait. Penelusuran sumber publik belum menemukan konfirmasi bahwa pemberitahuan tersebut mencabut ZDR untuk revisi dan tag yang diperiksa. [Daftar endpoint model](https://openrouter.ai/api/v1/models/openai/gpt-5.6-luna/endpoints) · [Daftar ZDR OpenRouter](https://openrouter.ai/api/v1/endpoints/zdr) · [Kebijakan Microsoft](https://learn.microsoft.com/en-us/legal/cognitive-services/openai/data-privacy)

## Blocker yang tersisa

| Kriteria | Bukti yang masih diperlukan |
| --- | --- |
| ELG-03 dan ELG-04 — Privasi efektif | Bukti terkini yang mengikat key runtime pada workspace dan pengaturan ZDR serta penolakan Safety Retention untuk Google dan provider lain. Bukti historis melewati batas freshness maksimum 24 jam untuk attestation gateway. Summary juga belum mencakup logging input/output, response cache, `data_collection: deny`, BYOK, dan private endpoint yang diperiksa gateway. |
| ELG-11 — Kelayakan anggaran aktual | GET terautentikasi `/api/v1/key` dan `/api/v1/credits` atau bukti yang setara untuk akses key, limit, penggunaan dan sisa kredit. Runtime dan arsip yang diperiksa belum menyediakan akses baca terotorisasi. Bukti USD 1 per hari dan Activity historis belum mengukur limit key atau saldo. |
| ELG-11 dan ELG-14 — Ledger dan akuntansi aktual | Bukti headroom dan pengaitan penggunaan dengan ledger aktual proyek. Verifikasi baca-saja sebelumnya mengonfirmasi Worker yang cocok dengan proyek tidak memiliki binding `AI_CONTROL_DB`. Tes settlement dan rekonsiliasi sintetis yang sudah lulus tetap berlaku. |

[Pemeriksaan privasi exact endpoint](../../worker/openrouter-exact-endpoint.js) · [Batas freshness gateway](../../worker/ai-security-gateway.js) · [Dokumentasi GET key](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-api-key) · [Dokumentasi GET kredit](https://openrouter.ai/docs/api/api-reference/credits/get-credits) · [Verifikasi ledger deployment](ledger-verification.md)

Baseline `v1.36-benchmark-ready` dan kebijakan privasi tetap berlaku. Tidak ada pengujian gateway yang diulang, perubahan runtime, inferensi, mutasi Cloudflare, atau deployment. Biaya inferensi aktual **USD 0**. [Bukti terstruktur](owner-evidence-reconciliation-20261201.json) · [Matriks sebelumnya](report.md)
