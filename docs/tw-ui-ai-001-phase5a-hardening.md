# TW-UI-AI-001 — Phase 5A Hardening (Independent Security Audit Remediation)

**Keputusan Akhir:** `PHASE 5A HARDENING PASS`  
**Status Aktivasi Live (Phase 5B):** **BELUM DIAKTIFKAN** — menunggu persetujuan eksplisit pengarang. Seluruh feature flag live provider tetap default `OFF`, tidak ada secret produksi yang dimasukkan, tidak ada panggilan inference berbayar yang dijalankan, dan tidak ada deployment ke production.  
**Basis Checkpoint Sebelumnya:** `db9c6ad` (`checkpoint-tw-ui-ai-001-phase5a`) — dipertahankan utuh bersama seluruh checkpoint sebelumnya (`ceb4893`, `f96e0b8`, `9389894`, `a5a2c8d`).

---

## 1. Ringkasan Remediasi Audit (SEC-01 s.d. SEC-08 & CAN-01)

| Kode | Temuan Audit | Remediasi Diterapkan | Bukti Pengujian |
| --- | --- | --- | --- |
| **SEC-01** | Kontrol anggaran, reservasi, rate limit, dan deduplikasi masih di memori instance (`worker/ai-orchestrator.js`). | Memindahkan seluruh kendali anggaran, reservasi atomik, ledger aktual, idempotency, rate limit, dan tarif terverifikasi ke penyimpanan strongly consistent berbasis Cloudflare D1 (`AI_CONTROL_DB`, migration lokal `migrations/ai-control/0001_ai_control.sql`, adapter `worker/ai-control-store.js`). Menggunakan satu pernyataan SQL `INSERT ... SELECT ... WHERE` atomik untuk batas harian **$1**, total eksperimen **$5**, per workflow **$0.50**, dan per permintaan **$0.25**. Mendukung kedaluwarsa reservasi otomatis, reset harian UTC konsisten, pencatatan biaya sebagian (`partial_failed`) saat workflow gagal di tengah, serta **fail-closed (`503 AI_CONTROL_STORE_UNAVAILABLE`)** bila `AI_CONTROL_DB` tidak terikat atau gagal diakses. | `H-01`, `H-02`, `H-04`, `H-06` (`tests/phase5a-hardening.test.mjs`) |
| **SEC-02** | Emergency Stop hanya tersimpan di memori satu instance. | Memindahkan otoritas **Global Emergency Stop** ke tabel `ai_control_state` pada `AI_CONTROL_DB`. Saat aktif, seluruh instance menolak permintaan live baru (`503 EMERGENCY_STOP_ACTIVE`) dan menghentikan tahap workflow berikutnya pada eksekusi multi-tahap yang sedang berjalan (sambil mencatat biaya tahap yang sudah selesai). Menyertakan pemberitahuan jujur pada API & UI bahwa panggilan upstream yang sudah diterima provider tidak dapat dijamin batal. | `H-05`, `H-06`, `P5A-12` |
| **SEC-03** | Daftar allowlist OpenRouter masih mencantumkan slug lama (`anthropic`, `openai`, `google-vertex`). | Memperbarui `DEFAULT_OPENROUTER_PROVIDER_ALLOWLIST` di `worker/ai-providers.js` (dan UI `js/ai-control-center.js`) menjadi `['amazon-bedrock', 'azure', 'google-vertex']` dengan `zdr: true`, `data_collection: 'deny'`, `allow_fallbacks: false`, validasi kompatibilitas endpoint ZDR fail-closed (`422 PRIVACY_POLICY_VIOLATION`), tanpa mengasumsikan ketersediaan GPT atau Gemini di bawah ZDR. | `H-08`, `P5A-8`, Test #8 Phase 4 |
| **SEC-04** | Estimasi biaya mengembalikan `$0` bila tarif model tidak tersedia dan mengizinkan input harga dari klien. | Menolak permintaan live tanpa tarif resmi terverifikasi server dengan **`422 MODEL_PRICING_UNVERIFIED`** (tidak pernah `$0`). Sumber tarif hanya dari cache discovery server di `AI_CONTROL_DB` atau `env.AI_VERIFIED_PRICING_JSON`; input harga frontend (`configOverride.pricingUsdPerMillion`) dan flag palsu (`modelMetadata.verifiedByServer`) diabaikan/dihapus. Rumus worst-case (`calculateWorstCaseWorkflowCost`) menghitung seluruh tahap, input penuh + kanon + handoff, output maksimum, reasoning tokens, dan pengali retry (`1 + maxRetries`). Biaya aktual dari provider dipisahkan tegas dari estimasi token. | `H-03`, `P5A-9 & 10` |
| **SEC-05** | `.gitignore` belum melindungi berkas rahasia lokal dan berkas sementara tertentu. | Memperkuat `.gitignore` untuk mengabaikan `.env`, `.env.*` (kecuali `!.env.example`), `.dev.vars`, `.dev.vars.*`, `data/ai-control-store.json`, `exports/`, `.playwright-cli/`, dan `node_modules/`. Pemindaian rahasia di seluruh codebase dan paket ekspor bersih (`SECRET_SCAN_CLEAN`). | `H-07`, secret scan |
| **SEC-06** | Worker menarik aset frontend dan seeding `TW_KV` dari branch mutable `main` di GitHub Raw. | Menghapus pengambilan mutable `/main` di `worker/worker.js`. Mendukung `env.ASSETS` (Cloudflare Static Assets) atau `env.FRONTEND_ASSET_SHA` (commit SHA 40 karakter hex yang immutable); tanpa keduanya, aset statis gagal secara tertutup (`503 IMMUTABLE_ASSET_REF_REQUIRED`). Melindungi `bible:main` di `TW_KV` agar tidak ditimpa dari branch `main`. Menambahkan header `X-TW-Backend-Version`, `X-TW-Asset-Ref`, dan validasi sinkronisasi `X-TW-Frontend-Version` (`426 VERSION_MISMATCH`). | `H-07` |
| **SEC-07** | Flag sementara `MCP_OAUTH_DIAGNOSTICS` masih aktif (`"1"`). | Menonaktifkan `MCP_OAUTH_DIAGNOSTICS` menjadi `"0"` di `wrangler.jsonc` dan `.env.example`, serta menjaga skema trace `oauthTrace` bebas dari cookie, token, kode OAuth, dan secret. | `H-07`, `tests/oauth.test.mjs` (#7) |
| **SEC-08** | Permintaan live belum menyuntikkan konteks kanon penuh yang dikemas, belum meneruskan output antartahap, dan memotong naskah >6.000 karakter secara diam-diam. | Menambahkan `serializeCanonContextForPrompt`, `serializePriorStagesHandoff`, `prepareManuscriptPayload`, dan `buildStageMessages` di `worker/ai-orchestrator.js`. Setiap panggilan live kini menyuntikkan blok `<CANON_CONTEXT>` penuh (`V1`, `FLKR V1.H`, Kartu Bab, `V9`, dsb.) pada pesan sistem, meneruskan `<PRIOR_STAGE_HANDOFF>` pada tahap ke-2+, dan menolak penulisan ulang naskah >6.000 karakter tanpa segmentasi eksplisit dengan **`422 MANUSCRIPT_SEGMENTATION_REQUIRED`** (atau mengirim metadata `[SEGMENTED_MANUSCRIPT_METADATA ...]` secara transparan saat `segmentIndex` diberikan). | `H-09` (inspeksi payload HTTP mock OpenRouter, OpenAI, Anthropic, Gemini) |
| **CAN-01** | Integritas fixture lokal `data/bible.md` dan gerbang kesiapan kanon. | `data/bible.md` tidak disentuh (`git diff main -- data/bible.md` = 0 baris, tetap `v1.18`). `CANON_BLOCKED` tetap aktif bila `V1.H` atau blok wajib hilang, dan stub demo `v1.19-Mock` ditolak mutlak pada `cloud_kv`. | `H-10`, `P5A-11` |

---

## 2. Panduan Infrastruktur Lokal `AI_CONTROL_DB` (Tanpa Provisioning Production)

1. **Migration Lokal**: `/migrations/ai-control/0001_ai_control.sql` mendefinisikan 6 tabel SQLite/D1 `WITHOUT ROWID`:
   - `ai_control_state` (status Global Emergency Stop lintas instance)
   - `ai_budget_reservations` (reservasi atomik, batas harian/eksperimen/bulanan, rekonsiliasi `settled` / `partial_failed` / `released` / `expired`)
   - `ai_ledger_entries` (catatan audit & pemisahan biaya aktual vs estimasi)
   - `ai_idempotency_cache` (deduplikasi lintas instance)
   - `ai_rate_limits` (pembatasan laju lintas instance)
   - `ai_verified_pricing` (cache tarif model terverifikasi hasil discovery server)
2. **Konfigurasi Wrangler**: `wrangler.jsonc` telah mendokumentasikan blok binding `AI_CONTROL_DB` dalam komentar agar tidak mengubah atau mem-provision database production (`AUTH_DB` dan `TW_KV` tetap utuh).
3. **Langkah Operator Nanti (Saat Disetujui di Tahap 5B)**:
   - Buat database D1 terpisah `the-world-ai-control` melalui Wrangler/Cloudflare Dashboard.
   - Terapkan migration: `wrangler d1 migrations apply the-world-ai-control --remote` (menggunakan `migrations/ai-control`).
   - Aktifkan binding `AI_CONTROL_DB` di `wrangler.jsonc` serta tetapkan `ASSETS` atau `FRONTEND_ASSET_SHA` (40 karakter hex commit SHA).

---

## 3. Hasil Pengujian & Verifikasi

- `npm run lint` (`node --check` pada seluruh 20 berkas runtime/worker/server): **PASS**
- `npm run build` (`esbuild` bundle `worker/worker.js`): **PASS**
- `npm run test:ui`: **44/44 PASS**
  - Phase 1–3 UI, Radial Nav, Writer Workspace, AI Agent Sim: **PASS**
  - Phase 4 Canon Knowledge Engine & Multi-Provider Foundation: **14/14 PASS**
  - Phase 5A Live Provider Readiness: **12/12 PASS**
  - Phase 5A Hardening (`tests/phase5a-hardening.test.mjs`, D1 Miniflare nyata lintas 2–3 instance): **9/9 PASS** (`H-01` s.d. `H-10`)
- `npm test` (`tests/oauth.test.mjs` — OAuth 2.1, PKCE, DCR, MCP 10 read-only tools): **8/8 PASS**
- Verifikasi Browser (Headless Chromium pada `http://127.0.0.1:3000`): **0 console error, 0 page error**; AI Control Center menampilkan batas `$1` harian, `$5` eksperimen, `$0.50` per workflow, status `AI_CONTROL_DB`, serta pemberitahuan jujur Global Emergency Stop.
- Audit Kebocoran Secret & Integritas Kanon: `SECRET_SCAN_CLEAN`, `git diff main -- data/bible.md` = `0` baris.
