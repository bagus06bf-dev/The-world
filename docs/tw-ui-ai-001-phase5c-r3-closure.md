# TW-UI-AI-001 · Penutupan Phase 5C-R3

Pipeline verifikasi memakai baseline `ff4149b06e8dd4832863b4984f93f64a74c16975` pada branch `fix/tw-ui-ai-001-phase5cr2-final`. Kode kandidat `v1.31-phase5c-r3-closure` ada pada commit `51a3d80c8c7d61e41df78abe69a0b4ecedb8d24c`. Tag lokal `checkpoint-tw-ui-ai-001-phase5c-r3` menunjuk commit delivery pada branch `fix/tw-ui-ai-001-phase5cr3-closure`, termasuk laporan dan [manifest](tw-ui-ai-001-phase5c-r3-manifest.json).

SHA-256 `data/bible.md` adalah `54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`. Checksum di dokumentasi R2 dikoreksi. Canon, naskah, implementasi OAuth production, dan 10 tool MCP baca-saja diverifikasi melalui diff terhadap baseline. Branch recovery dan checkpoint sebelumnya dipertahankan.

## Status temuan

| ID | Status | Perubahan dan bukti lokal | Risiko tersisa |
| --- | --- | --- | --- |
| CRIT-01 | CLOSED | `worker/ai-security-gateway.js` dan endpoint Worker. ADV-01/05 tetap menolak override pricing dan metadata. | Tarif dan katalog tetap perlu sumber resmi provider. |
| CRIT-02 | CLOSED | `worker/ai-control-store.js`. Rekonsiliasi memakai compare-and-swap pada snapshot finansial. Reservasi, ledger dan status idempotency ditulis dalam satu D1 batch. Late settlement membaca angka aktual dan menulis ledger dalam batch tersendiri. ADV-02, HR2-01/02 dan R3 menguji race dan rollback saat penulisan ledger gagal. | Operator harus mencocokkan tagihan sebelum menyelesaikan biaya tak pasti. |
| CRIT-03 | CLOSED | `worker/ai-security-gateway.js`, `worker/ai-providers.js`. ADV-03/10 tetap memblokir routing Safety Retention dan kegagalan katalog ZDR. | Pengaturan akun dan retensi provider aktual belum diverifikasi. |
| HIGH-01 | CLOSED | `worker/ai-security-gateway.js` dan `worker/ai-providers.js`. Preflight dan adapter mewajibkan timestamp UTC yang valid dan masih berlaku. Tepat sebelum dispatch, adapter membaca metadata lagi, memvalidasi routing dan menolak perubahan tarif sejak reservasi. ADV-04/11 dan R3 membuktikan penolakan metadata serta expiry di antara dua tahap, dengan biaya tahap pertama tetap tercatat. | Kebijakan provider dapat berubah setelah permintaan diterima oleh upstream. |
| HIGH-02 | CLOSED | `worker/ai-providers.js`, `worker/worker.js`, `server.js`. ADV-05 tetap memverifikasi attestation, `store:false` dan pembatasan konfigurasi workspace. | Direct provider memerlukan perjanjian ZDR yang benar-benar aktif. |
| HIGH-03 | CLOSED | `worker/ai-security-gateway.js`, `worker/ai-providers.js`, `worker/ai-smoke.js`, `worker/ai-benchmark.js`. Kill switch terpusat memerlukan opt-in server dan profil eksekusi terkait. Adapter memeriksa emergency stop pada tiap dispatch, dan D1 memeriksa status stop dalam transisi reservasi. HR2-03, H-05/H-06, ADV-10/11 dan R3 mencakup stop setelah tahap pertama, duplikat paralel, retry historis smoke dan konflik payload. | Upstream dapat menyelesaikan panggilan yang sudah dikirim sebelum stop aktif. |
| HIGH-04 | CLOSED | `worker/ai-smoke.js`, `worker/ai-control-store.js`. Smoke mewajibkan konfirmasi D1 sebelum membuat adapter. R3 membuktikan nol inference pada hasil negatif, status tidak lengkap dan error D1. ADV-06 mewajibkan `402 SMOKE_LIMIT_EXCEEDED`. Tes paralel memverifikasi hanya satu reservasi yang bisa menggunakan anggaran tersisa. | Otorisasi memakai estimasi sebelum panggilan. Batas kredit provider diperlukan untuk membatasi tagihan yang melebihi estimasi. |
| HIGH-05 | CLOSED | `worker/ai-providers.js`, `worker/ai-orchestrator.js`. ADV-07 dan HR2-04 mempertahankan biaya yang tidak pasti setelah `502/504` dan estimasi pada laporan nol yang anomali. | Tagihan akhir tetap tunduk pada rekonsiliasi. |
| HIGH-06 | CLOSED | `worker/staging-fixtures.js`, `worker/worker.js`, `worker/ai-orchestrator.js`, `wrangler.staging.jsonc`. Registry server menetapkan isi Bible, chapter dan workspace. ADV-08 membuktikan fixture sah bisa dibaca dan dipakai agent. Data KV yang tidak terdaftar, marker palsu, JWT yang tidak ada dan konfigurasi Access tidak lengkap ditolak. Rute MCP dan OAuth staging dinonaktifkan. | Status penutupan berlaku pada kode dan fixture lokal. Binding, aplikasi Access dan policy edge perlu diperiksa pada lingkungan aktual sebelum deployment diotorisasi. |
| MED-01 | DEFERRED | Checksum canon dan histori dev dipertahankan. Manifest mencatat jalur canon serta aset publik. | Paparan canon pada histori public dan sembilan konflik merge production tetap merupakan prasyarat rilis production. |
| MED-02 | CLOSED | ADV-09 kini menegaskan ambang anti-gibberish `≤35`; kontrol negatif dan expected verdict tetap diuji. Fixture benchmark tetap. | Evaluasi mutu sastra dengan model nyata ditunda ke Phase 6. |
| MED-03 | CLOSED | `worker/ai-control-store.js`, `worker/ai-security-gateway.js`, `0004_phase5cr3_idempotency_metadata_only.sql`. R3 memverifikasi cache tidak memuat summary, explanation atau materi bersarang, pembersihan legacy tetap menyimpan klaim, dan replay tidak mengulang dispatch. | Migrasi logis membersihkan baris aktif. Retensi backup atau salinan historis mengikuti kebijakan penyimpanan Cloudflare. |
| LOW-01 | CLOSED | `worker/ai-control-store.js`. ADV-10 tetap memverifikasi USD 5 global lintas bulan dan `experiment_key`. ADV-06 dan H-02 mempertahankan pagu smoke USD 0,05, harian USD 1, dan workflow USD 0,50. | Batas lifetime berlaku pada ledger D1 yang sama. |

## Permukaan staging

| Rute | Kebijakan |
| --- | --- |
| `/mcp`, `/.well-known/*`, `/oauth/*`, `/api/auth/google/*`, `/api/auth/logout` | Dinonaktifkan di staging. Jalur production tetap memakai OAuth dan MCP existing. |
| `/data/*`, `/api/bible`, `/api/chapters/*`, `/api/workspace` | Cloudflare Access memverifikasi JWT dan allowlist owner dari konfigurasi server. Data baca wajib cocok dengan fixture server. Perubahan fixture melalui API ditolak. |
| `/api/ai-agent*` | Protected API melalui Access. Agent membaca fixture yang diverifikasi dan menolak prompt bebas serta draf di luar fixture. Konfigurasi AI staging bersifat read-only. |
| Aset shell dan `/api/status` | Shell berasal dari bundel immutable. Status anonim berisi metadata operasional. Aset privat dan data fixture melewati rute terproteksi. |
| Preview Node | Mode staging atau synthetic-only mengembalikan `503 STAGING_WORKER_REQUIRED`. Gunakan Worker lokal untuk simulasi Access. |

Seeder offline menyiapkan bundle fixture yang sama dengan registry runtime. Staging memakai Cloudflare Access sebagai identitas owner. Cloudflare Access tanpa audience, issuer, JWT valid atau email owner tidak membuka API. Staging mematikan `workers.dev` dan preview URLs. Pemasangan binding terisolasi, migrasi lokal, serta konfigurasi Edge merupakan langkah terpisah.

## Replay dan rollback

Respons pertama dapat membawa hasil lengkap. Replay mengembalikan `IDEMPOTENCY_REPLAY` dengan `fullResultAvailable: false` dan metadata finansial minimal jika tersedia. Permintaan duplikat yang sedang berjalan atau menunggu rekonsiliasi menerima konflik tanpa panggilan ulang. Klaim smoke dengan panggilan yang sudah dieksekusi dipertahankan sepanjang umur ledger. Migration 0004 mengosongkan respons lama sambil mempertahankan state klaim, fingerprint, reservasi, dan ledger.

Rollback kode dapat memilih checkpoint R2 pada branch recovery. Pertahankan migrasi pembersihan dan ledger saat rollback. Respons plaintext yang sudah dibersihkan tidak dipulihkan.

## Keputusan

| Lingkungan | Keputusan |
| --- | --- |
| Staging terisolasi | **READY FOR ISOLATED STAGING** pada tingkat kandidat. Sebelum penyediaan aktual, verifikasi binding non-production, Access audience dan policy owner di lingkungan yang dituju. |
| Paid inference | **BLOCKED**. Membutuhkan persetujuan jendela biaya, batas kredit provider, kebijakan ZDR pada akun, dan verifikasi live terotorisasi. |
| Production | **BLOCKED**. Penyelesaian MED-01, evaluasi model Phase 6, dan validasi staging aktual masih terbuka. |

## Verifikasi delivery

| Pemeriksaan | Hasil |
| --- | --- |
| `npm run build` dan `npm run lint` | PASS. Versi frontend/Worker dan 14 aset publik cocok. |
| Regresi penuh pada commit implementasi | **87/87 PASS**, tanpa gagal atau skip. Mencakup 83 regresi lama dan 4 tes R3 baru. |
| Security regression | **15/15 PASS** dalam regresi penuh. ADV-01 hingga ADV-11 dan empat skenario R3. |
| Chromium | **2/2 PASS** dalam regresi penuh. HTTPS lokal dengan popup, dua kebijakan cookie, dan OAuth fixture. |
| D1 | PASS. Dua migrasi AUTH_DB dan empat migrasi AI_CONTROL_DB diterapkan dengan Wrangler `--local` pada direktori sementara. |
| Wrangler 4.169.1 | Dry-run staging PASS. Bundel selesai dan tidak diunggah. |
| Git dan checksum | `git diff --check` dan `git fsck --full` PASS. SHA-256 canon cocok. |
| Secret scan | Gitleaks pada perubahan R3 dengan redaksi penuh melaporkan nol temuan. |
| Deployment dan penggunaan live | NOT RUN. Semua `AI_LIVE_*` di konfigurasi tetap `false`. Tes memakai transport provider tiruan dan D1/KV lokal. |

Validasi ini memakai fixture JWT dan Google OAuth lokal. Status Access di Cloudflare, koneksi Gemini/ChatGPT aktual dan tagihan provider belum diuji.
