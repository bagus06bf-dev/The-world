# TW-BENCH-ELG-001 — Pembaruan bukti 1 Desember 2026

**0/11 mencapai Q1.** Kesebelas endpoint tetap `Q0 · METADATA_UNVERIFIED`. Penilaian mencakup 11 endpoint dari source checkpoint `checkpoint-tw-bench-cal-scr-001` pada `3c7842c19e76f36c067acf0ce9864d427a24dd09`. Checkpoint penutupan awal `checkpoint-tw-bench-elg-001` dipertahankan. [Matriks sebelum dan sesudah](eligibility-matrix.md)

## Perubahan sejak checkpoint awal

- Lima GET ke katalog, daftar ZDR, dan tiga daftar endpoint mengembalikan HTTP 200. Metadata endpoint serta receipt UTC dan SHA-256 tersimpan dalam snapshot. Penilaian hanya memproses 11 pasangan model/tag dalam scope. [Receipt GET](screening-snapshot.json)
- Seluruh 11 pasangan model, revisi, dan tag persis kembali cocok dengan baris ZDR publik yang memiliki `safety_retention: false`. Tarif input, output, serta struktur biaya tambahan yang dipublikasikan tetap sama. Sepuluh endpoint masih memiliki `max_prompt_tokens: null`.
- `near-ai` berubah dari PASS menjadi UNKNOWN pada ELG-10 karena sinyal uptime 5 dan 30 menit tidak tersedia. `river` menambahkan parameter `top_k`. Dukungan JSON schema yang dibutuhkan tetap tercantum untuk keduanya.

## Blocker

| Ruang lingkup | Bukti | Status |
| --- | --- | --- |
| Privasi akun dan workspace | Bukti baru dari Project Owner dan key terotorisasi belum tersedia di workspace. Tier ZDR publik terkonfirmasi untuk seluruh endpoint. | Kebijakan efektif ZDR-only, pengecualian Safety Retention, dan ikatan key ke workspace belum terverifikasi. |
| Routing | Tiga tes rehearsal lulus ulang. Exact model, full slug, single-endpoint allowlist, fallback false, parameter wajib, ZDR, data collection deny, `max_price`, dan batas output diperiksa dengan transport mock. Kasus negatif tertolak sebelum dispatch. | Envelope masih berada di jalur rehearsal. Binding ke gateway live tetap pending. |
| Ledger dan key | Reservasi dan rekonsiliasi dengan receipt sintetis lulus ulang. GET akun tanpa autentikasi pada checkpoint awal menghasilkan 401. | Sisa kredit, batas key, headroom ledger proyek, dan akuntansi biaya aktual belum terverifikasi. |
| Kapasitas | Azure memublikasikan batas prompt 922.000 dan completion 128.000. Window dan completion tercatat untuk kesebelas endpoint. | Batas prompt eksplisit masih diperlukan untuk sepuluh endpoint lain. |

`openai/gpt-5.6-luna` pada `azure` kembali lulus rehearsal dengan persetujuan dan attestation akun sintetis. Estimasi perencanaan berdasarkan tarif publik tetap **USD 0,013274** untuk satu envelope. Estimasi controlled smoke bagi kandidat Q1 belum ada. Pagu USD **5 lifetime**, **1 daily**, **0,50 workflow**, dan **0,05 cumulative smoke** tetap berlaku. [Snapshot kalkulasi dan batas](screening-snapshot.json)

## Verifikasi dan checkpoint

Tiga tes terarah lulus pada putaran ini. Lima belas tes regresi gateway lulus pada checkpoint awal dan dicatat sebagai bukti historis. Seluruh modul aplikasi dan baseline `v1.36-benchmark-ready` tetap identik, termasuk canon, dataset, system prompt, rubrik resmi, LCR-001–044, hard gate, serta 21 live flags yang semuanya false.

Checkpoint lokal tambahan `checkpoint-tw-bench-elg-001-refresh-20261201` memuat bukti refresh. **0 inferensi eksternal · 0 POST inferensi · USD 0.** Controlled live smoke menunggu penutupan blocker dan pengesahan terpisah Project Owner.
