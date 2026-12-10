# TW-BENCH-ELG-001 — Penutupan eligibility terarah

| Identitas | Hasil |
| --- | --- |
| Baseline | `v1.36-benchmark-ready` |
| Source commit | `3c7842c19e76f36c067acf0ce9864d427a24dd09` |
| Source checkpoint | `checkpoint-tw-bench-cal-scr-001` |
| Checkpoint lokal | `checkpoint-tw-bench-elg-001` |
| Eligibility | **0/11 ke Q1**. Semua **Q0 · METADATA_UNVERIFIED**. |
| Inferensi eksternal | **0 panggilan · USD 0** |

## Hasil refresh dan bukti akun

Lima belas HTTPS GET mencakup katalog dan tiga daftar model endpoint, pencocokan ZDR publik, dokumentasi resmi, serta dua pemeriksaan akun tanpa kredensial. Penilaian dibatasi pada 11 endpoint yang ditandai pada checkpoint sumber. Bukti menyimpan waktu UTC, status HTTP, dan SHA-256 respons. [Snapshot dan receipt GET](screening-snapshot.json)

| Model | Tag dalam scope | Hasil publik |
| --- | --- | --- |
| `openai/gpt-5.6-luna` | `azure` | ZDR publik, Safety Retention false, prompt **922.000**, completion **128.000**. |
| `deepseek/deepseek-v3.2` | `venice` | ZDR publik, Safety Retention false, completion **32.768**. Batas prompt belum dipublikasikan. |
| `deepseek/deepseek-v4.1-flash-1017` | `cloudflare`, `river`, `primeintellect`, `digitalocean`, `ionstream`, `primalabs`, `modal`, `near-ai`, `reka` | Sembilan endpoint punya ZDR publik dan Safety Retention false. Completion tertera per endpoint. Kesembilan batas prompt belum dipublikasikan. |

Sebelas identitas endpoint, revisi, kapasitas yang dipublikasikan, status, dukungan structured output, dan struktur tarif endpoint sama dengan checkpoint sumber. Evaluasi setelah refresh membedakan tier privasi endpoint dari penerapan efektif akun. ELG-03/04 sekarang UNKNOWN untuk penerapan efektif walaupun seluruh baris publik masih cocok secara persis dan segar. ELG-05 lulus pada metadata publik. [Matriks 14 gate sebelum dan sesudah](eligibility-matrix.md) · [ZDR OpenRouter](https://openrouter.ai/docs/guides/features/zdr)

Bukti Project Owner untuk konfigurasi efektif akun/workspace belum tersedia saat laporan diselesaikan. GET `/api/v1/key` dan `/api/v1/credits` tanpa kredensial menghasilkan **401**. Kepemilikan key, pengecualian Safety Retention pada kedua grup, akses endpoint, workspace guardrail, logging/cache, pembatasan key, kredit, dan sisa ledger proyek tetap belum diverifikasi. [Metadata key](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-api-key) · [Metadata kredit](https://openrouter.ai/docs/api/api-reference/credits/get-remaining-credits)

## Penutupan lokal dan blocker yang tersisa

| Blocker | Bukti lokal | Status untuk Q1 |
| --- | --- | --- |
| Exact route | Modul rehearsal mempertahankan full slug pada `only` dan `order`, model persis, fallback false, parameter wajib, ZDR, data collection deny, `max_price` terverifikasi, batas output eksplisit, serta response cache off. Tag duplikat, prefix terlalu luas, fallback model, digest salah, metadata kedaluwarsa dan endpoint tanpa persetujuan ditolak sebelum reservasi atau transport mock. | **Pending.** Envelope rehearsal hanya memuat routing dan batas, dengan `dispatchAuthorized: false`. Jalur live baseline belum diubah atau dipasangkan ke envelope ini. |
| Kapasitas dan tarif | Pemeriksaan tarif publik memakai data per endpoint. Rehearsal dengan metadata publik dan attestation sintetis menghasilkan satu pass pada Azure; sepuluh endpoint lain tertahan karena `max_prompt_tokens` tidak tersedia. Verifikasi output dan konteks umum tercatat per endpoint. | **Pending** untuk batas prompt sepuluh endpoint dan pembuktian pengikatan harga endpoint ke reservasi gateway aktual. |
| Ledger dan biaya | Gateway melakukan reservasi sebelum mock, menahan biaya ketika receipt tidak pasti, menolak retry pada klaim pending, menolak penurunan biaya terkonfirmasi, dan menyelesaikan receipt sintetis. | **Pending.** Headroom aktual dan akuntansi biaya pada key proyek belum diverifikasi. |
| Privasi efektif | Registry publik mencantumkan literal `safety_retention: false` untuk semua endpoint. Pengujian menolak field yang hilang, tier Safety Retention, dan bukti workspace yang tidak lengkap. | **Pending.** Tier publik dan fixture uji belum membuktikan konfigurasi aktual pemilik. |

Tidak ada estimasi smoke untuk kandidat **lolos Q1** karena jumlahnya nol. Untuk perencanaan, Azure menghasilkan **USD 0,013274** sebagai estimasi konservatif dari tarif publik untuk 12.000 token prompt, batas output 350, dan allowance reasoning 1.024. Estimasi ini menghitung tier tertinggi serta cadangan cache dan reasoning sesuai data yang dipublikasikan. Pagu tetap lifetime **USD 5**, daily **USD 1**, workflow **USD 0,50**, dan smoke kumulatif **USD 0,05**. Semua syarat Q1 dan persetujuan terpisah diperlukan sebelum controlled live smoke. [Matriks dan kalkulasi rehearsal](screening-snapshot.json)

## Verifikasi

**18/18 tes lulus**, terdiri dari tiga pengujian baru dan 15 regresi gateway mock. Rehearsal diisolasi pada reserve, transport mock, dan receipt sintetis. Seluruh panggilan OpenRouter eksternal memakai GET. Canon, dataset, system prompt, rubrik, LCR, hard gate dan baseline dipertahankan. Checksum canon tetap `54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`. Seluruh 21 live flag tetap false.

```bash
node --test --test-reporter=tap tests/tw-bench-exact-eligibility.test.mjs tests/phase5c-r2-security-regression.test.mjs
sha256sum -c docs/tw-bench-elg-001/SHA256SUMS
```
