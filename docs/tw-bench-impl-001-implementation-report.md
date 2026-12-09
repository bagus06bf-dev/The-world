# TW-BENCH-IMPL-001 · Official Specification Integration Addendum

**Sumber pengganti aktif di `v1.36-benchmark-ready`.** Integrasi sumber dan kontrak benchmark lokal terverifikasi. Cakupan runtime Director dan Author v1.1 masih parsial.

| Identitas | Nilai |
| --- | --- |
| Baseline v1.35 | `cc34c9ae0e40261040090495c481dfea1206d88d` |
| Branch lokal | `feature/tw-bench-impl-001-benchmark-ready` |
| Commit implementasi yang diuji | `b387703fb3f74d1990b1e44216cb8a534eb5abc6` |
| Delivery lokal | `checkpoint-tw-bench-impl-001^{commit}` |
| Scope perubahan | Registry, compiler, kontrak benchmark dan qualification, metadata release, bukti |

## Integritas dan provenance

SHA-256 ZIP cocok dengan `dd243be95443d98761247649e7224fbbb11a29906e031b061b00f18a723356e6`. Seluruh **14/14 checksum internal** dan **13/13 entri manifest** terverifikasi. Seluruh 27 file dalam arsip v1.0 yang disertakan identik byte-per-byte dengan salinan historis di repository. SHA-256 arsip v1.0 `1bb355e6bed55a63e67919cc8b3d6e2aaee9fe03f92bfbb12d6477195d985c23`. Salinan v1.0, canon, konfigurasi Cloudflare, dan Security Gateway tidak berubah. [Paket v1.1](specifications/director-author-official-replacement-v1.1/MASTER_INDEX.md) · [Checksum sumber](specifications/director-author-official-replacement-v1.1/SHA256SUMS.txt)

Director TW-AGT-003 dan Author TW-AGT-004 kini memakai **`APPROVED_OFFICIAL_REPLACEMENT`, v1.1**, dengan provenance **`RECONSTRUCTED_EDITION`** dan pengesahan 30 November 2026. Kelengkapan sumber keseluruhan tetap **`SPECIFICATION_SOURCE_INCOMPLETE`**. Sumber lengkap v1.0 dan teks asli blok percakapan v1.1 tidak tersedia untuk diverifikasi sebagai ekspor verbatim. Status prompt v1.0 tetap tercatat di registry arsip. Guardian, Editor, Auditor, dan Collaboration Policy tetap memakai sumber dan status sebelumnya. [Approval registry](specifications/director-author-official-replacement-v1.1/APPROVAL_REGISTRY.md) · [Provenance](specifications/director-author-official-replacement-v1.1/PROVENANCE.md)

Perbandingan prompt dengan spesifikasi yang disahkan dalam paket mencakup **11 bagian bersama untuk Director** dan **15 untuk Author**. Isi normatif sama. Prompt memindahkan identitas peran ke bagian otoritas, menyertakan tujuan akhir, dan merujuk spesifikasi melalui identitas versi. Spesifikasi menyimpan lampiran normatif. Pemeriksaan ini menemukan kesesuaian substansi dalam paket yang tersedia.

## Runtime dan TW-BENCH-001

- Compiler memilih prompt terpin berdasarkan versi dan hash manifest. Task menyimpan hash prompt terkompilasi dan workflow mengikat policy. Bukti sintetis dan artifact tetap berada pada kanal data, dengan permission matrix dan Security Gateway sebagai kontrol runtime.
- Policy v1.35 `9a66ab9fe5664627305fc0e82e5147732a5822188ccdf687e242e5526a773ec1` berganti ke `7d6b642c401be594ae766bbf3362ddb23756e270ce00c042d7e841cf2c1b4de6`. Proses v1.36 menolak resume checkpoint v1.35 melalui `SNAPSHOT_OR_POLICY_CHANGED` sebelum dispatch. Hasil inspeksi workflow lama tetap identik, dengan artifact dan attempt yang sudah tersimpan.
- TW-BENCH-001 dan Qualification Registry menggunakan 10 dimensi resmi per peran untuk Director dan Author. Tiap rubric berjumlah 100%. Ambang keseluruhan masing-masing 85, dengan target excellent 90 untuk Director. Subthreshold dan tiga larangan zero-tolerance per peran mengikat hasil. Bukti usang, skor di bawah subthreshold, hard failure, hash evaluasi yang salah dan provenance sintetis pada jalur produksi ditolak. Kontrak evaluasi offline tidak memberikan izin dispatch.
- Rubric Guardian, Editor, Auditor, Collective dan Master Manuscript Quality Rubric tetap dipertahankan. Enam fixture TW-BENCH-001 dan tes benchmark yang ada tetap tersedia. Catatan handoff menyebut 40 skenario benchmark terencana. Paket dan checkout ini tidak memberikan definisi per-ID untuk inventaris 40 tersebut, sehingga laporan tidak mengatribusikan hasil tes kepadanya.
- Prompt Author v1.1 dihitung dalam budget. Konteks yang tidak muat pada jendela minimum 16.384 token diblokir oleh CVG-11. Simulasi berjalan dengan profil mock yang sudah menyediakan 32.768 token. Persyaratan konteks dan output reserve dipertahankan.

## Acceptance

| Kelompok baru | `PASS_RUNTIME` | `NOT_IMPLEMENTED` | `DEFERRED_REAL_MODEL_EVALUATION` |
| --- | ---: | ---: | ---: |
| Director | 13 | 7 | 15 |
| Author | 16 | 8 | 26 |
| Total | **29** | **15** | **41** |

Semua 44 kriteria runtime dipetakan satu per satu. Gap Director mencakup schema intent, graph multi-intent, validasi blueprint dan event terlarang, kebijakan otonomi/risiko, kontrak eskalasi, dan alokasi sumber daya. Gap Author mencakup enforcement zona kreatif, batas kata chapter produksi, validasi continuation dan scene manifest, scope dan protected regions revisi, revisi stale, dan self-review. Bukti yang hanya mencakup sebagian perilaku dicatat per baris. [Matriks acceptance](tw-bench-impl-001-acceptance-traceability.md)

210 label sebelumnya, termasuk tiga pengecualian penyimpanan privat, serta CE-01–CE-20 dipertahankan. Inventaris agent/context yang terpetakan terdiri dari 315 label. Dari 200 label runtime, 182 lulus, 15 masih terbuka, dan tiga memiliki pengecualian. Seluruh 115 evaluasi model nyata tetap ditangguhkan. [Matriks v1.35](tw-agt-impl-004-acceptance-traceability.md)

## Verifikasi lokal

**215/215** tes baseline lulus sebelum perubahan. Regresi final **224/224**, termasuk seluruh 215 tes inherited, sembilan tes integrasi baru, enam tes Chromium, serta tes permission, prompt isolation, policy hash, checkpoint recovery, dan benchmark. Dua assertion individu yang merujuk prompt provisional dan satu assertion rubrik Director kosong sekarang memeriksa registry arsip; tes baru memeriksa sumber aktif. Build, lint, `git diff --check`, Gitleaks tanpa temuan, checksum paket, manifest dan canon lulus. SHA-256 `data/bible.md` tetap `54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`. [Bukti tes](tw-bench-impl-001-test-evidence.json) · [Manifest](tw-bench-impl-001-manifest.json)

```sh
npm run test:benchmark-addendum
npm run demo:intelligence -- run NORMAL --full
CHROME_BIN=/usr/bin/chromium node --test --test-concurrency=2 --test-reporter=tap tests/*.test.mjs
sha256sum -c docs/tw-bench-impl-001-manifest.sha256
```

Demo N001 berhenti di `AWAITING_HUMAN_APPROVAL`. Actual inference cost **USD 0**, tanpa panggilan inference eksternal. Semua live inference flags tetap `false`. Kualifikasi model aktual tetap **`NOT_YET_VALIDATED`**. Perubahan disimpan pada branch lokal. Repository remote, Cloudflare, dan remote database tetap dalam keadaan sebelumnya.
