# TW-BENCH-ELG-002 — Verifikasi ledger deployment

**Keputusan 1 Desember 2026** — `openai/gpt-5.6-luna` pada tag `azure` tetap **Q0 · METADATA_UNVERIFIED**. Verifikasi baca-saja menunjukkan Worker proyek belum memiliki binding `AI_CONTROL_DB`. Pengikatan gateway telah lulus tes lokal. Bukti OpenRouter tingkat akun dan bukti ledger aktual masih terbuka. [Laporan sebelumnya](report.md)

## Bukti baru

| Pemeriksaan | Hasil |
| --- | --- |
| Identitas deployment | GET Cloudflare pada pengaturan Worker `the-world-studio` mengembalikan binding `AUTH_DB` yang identik dengan ID D1 pada konfigurasi repo. |
| Binding ledger | Pengaturan Worker yang cocok tidak memuat binding D1 `AI_CONTROL_DB`. Pemeriksaan ini memastikan kondisi Worker tersebut. Keberadaan database yang belum terhubung dan saldo ledger tetap tidak diketahui. |
| Privasi akun dan workspace OpenRouter | Pemeriksaan ulang lampiran dan runtime tidak menemukan bukti owner atau secret yang dibutuhkan untuk ELG-03 dan ELG-04. |
| Saldo, penggunaan kredit, dan limit API key | GET OpenRouter terautentikasi belum dapat dijalankan karena akses baca tidak tersedia. ELG-11 tetap `UNKNOWN` untuk saldo dan headroom. |
| Akuntansi aktual | Worker yang diperiksa tidak terhubung ke ledger. Akuntansi melalui receipt sintetis lulus. ELG-14 tetap `UNKNOWN` untuk bukti aktual. |

Hasil GET disaring di konektor agar hanya menampilkan pencocokan identitas proyek dan keberadaan binding ledger. Tidak ada SQL, mutasi Cloudflare, deployment, atau pembacaan nilai secret. [Bukti terstruktur](ledger-verification.json) · [Konfigurasi proyek](../../wrangler.jsonc)

## Verifikasi ulang dan keputusan

Sembilan tes lulus dalam pemeriksaan ulang, terdiri dari enam tes gateway dan tiga tes rehearsal. ELG-12 tetap `PASS_RUNTIME`. Matriks sebelumnya tetap berlaku untuk kriteria lain dan sepuluh kandidat lain tetap berada di luar pemeriksaan ulang. Checksum checkpoint, SHA-256 canon, dan diff check lulus. Seluruh 21 live flags pada konfigurasi repo tetap `false`. [Matriks lengkap ELG-01–14](report.md)

Evaluasi Q1 masih memerlukan bukti privasi akun dan workspace dari Project Owner, ringkasan baca-saja kredit dan limit key, serta bukti ledger yang mencakup headroom dan rekonsiliasi. Proposal smoke menunggu Q1. Inferensi eksternal **0** dan biaya inferensi aktual **USD 0**.

Checkpoint sebelumnya `checkpoint-tw-bench-elg-002` menunjuk ke `c01a3c95aaf03463831d1b197936d438bcdec2e9` dan dipertahankan. Checkpoint tambahan `checkpoint-tw-bench-elg-002-ledger-verification` menyimpan temuan ini. Baseline tetap `v1.36-benchmark-ready`.
