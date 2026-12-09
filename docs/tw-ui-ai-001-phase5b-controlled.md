# TW-UI-AI-001 — Phase 5B Controlled AI Integration (Lokal & Testing Terisolasi)

Dokumen ini merangkum hasil **Final Release Gate** (A.1–A.6) serta implementasi **Phase 5B Controlled AI Integration** pada branch terisolasi `feat/tw-ui-ai-001-phase5b` yang dibuat dari checkpoint Phase 5A Hardening Round 2 (`313952b956604a80953dbf93c69c2909e12446cf`).

- **Batas Operasional Wajib yang Dipertahankan**:
  - Branch `main` tetap pada checkpoint `51e6cc4` tanpa merge maupun push sepihak.
  - Branch `feat/tw-ui-ai-001-phase1` tetap utuh pada `313952b956604a80953dbf93c69c2909e12446cf`.
  - Seluruh feature flag live (`AI_LIVE_OPENROUTER`, `AI_LIVE_OPENAI`, `AI_LIVE_ANTHROPIC`, `AI_LIVE_GEMINI`) tetap bernilai `"false"`.
  - **Nol panggilan API AI berbayar** (`paidInference = false` di seluruh default/test run; adapter live hanya diuji secara deterministik lewat HTTP mock).
  - **Nol perubahan** pada `data/bible.md` (`sha256: 54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`), Google OAuth/MCP, dan 10 MCP read-only tools.

---

## 1. Hasil Final Release Gate (A.1 s.d. A.6)

1. **A.1 Repositori & Bundle Pra-5B**: `HEAD` terverifikasi `313952b956604a80953dbf93c69c2909e12446cf`, clean working tree, 7 tag checkpoint lengkap (`checkpoint-tw-ui-ai-001-phase1`, `phase2`, `phase3`, `phase4`, `phase5a`, `phase5a-hardening-r1`, `phase5a-hardening`), dan bundel `exports/tw-ui-ai-001-all-phases.bundle` terverifikasi mandiri (`git bundle verify` OK).
2. **A.2 Checksum Artefak Ekspor**: SHA-256 ketiga artefak pada `exports/tw-ui-ai-001-export-manifest.json` cocok presisi sebelum pengembangan Phase 5B.
3. **A.3 Branch `main`**: `origin/main` dan lokal `main` tetap tepat di `51e6cc42c5429e7e08d7d5a51e56912ebe5bc45c`.
4. **A.4 Ketergantungan Runtime GitHub Public (Remediasi Phase 5B)**:
   - Konfigurasi `./public` + `ASSETS` sudah meniadakan fetch aset statis ke GitHub saat `env.ASSETS` terikat.
   - **Temuan Pra-5B**: `worker/worker.js` masih menyimpan jalur legacy `ALLOW_BIBLE_SEED` yang dapat mengambil `data/bible.md` dari `raw.githubusercontent.com`, dan repositori GitHub `bagus06bf-dev/The-world` saat ini masih berstatus `PUBLIC`.
   - **Remediasi Diterapkan di Phase 5B**: `loadOrSeedBible` di `worker/worker.js` kini bersifat **`private_kv_only`** dan **tidak pernah** mengambil Story Bible dari `raw.githubusercontent.com` bahkan ketika `ALLOW_BIBLE_SEED=1`. `/api/status` melaporkan eksplisit `bibleStorageMode: 'private_kv_only'` dan `githubRuntimeBibleFetch: false`. (Status visibilitas repo `PUBLIC` dicatat sebagai *Owner Action* wajib).
5. **A.5 Isolasi Aset Publik `./public`**: `scripts/build-public-assets.mjs` hanya menyalin 14 berkas frontend bersih (`index.html`, `css/styles.css`, `12 js/*.js`); rute privat (`/data/bible.md`, `/worker/*`, `/migrations/*`, `/exports/*`, `/wrangler*.jsonc`, `/.env*`) diblokir `401`/`404`.
6. **A.6 SEC-09 s.d. SEC-12 pada Jalur Live**: Terverifikasi aktif end-to-end pada `handleAgentRequest`, `AI_CONTROL_DB`, dan transport HTTP provider, serta diperkuat oleh enforcement batas keras anggaran & validasi endpoint ZDR resmi OpenRouter.

---

## 2. Arsitektur Phase 5B Controlled AI Integration

### A. OpenRouter ZDR Resmi & Kebijakan Safety Retention (Verifikasi Dokumentasi Nov 2026)
- `worker/ai-providers.js`:
  - `PROVIDER_CATALOG.openrouter` menyertakan `zdrEndpointsUrl: 'https://openrouter.ai/api/v1/endpoints/zdr'`.
  - `discoverProviderModels` menggabungkan `/api/v1/models` dengan `/api/v1/endpoints/zdr` secara real-time (dengan degradasi aman bila katalog ZDR sementara tidak tersedia) dan menormalisasi tag endpoint (mis. `google-vertex/global` → `google-vertex`, `amazon-bedrock` → `amazon-bedrock`).
  - Memisahkan **ZDR ketat** (`safety_retention: false`, e.g., `amazon-bedrock`, `azure`) vs **Safety Retention** (`safety_retention: true`, kebijakan OpenRouter sejak 18 Oktober 2026 di mana `google-vertex` dapat menahan prompt berbendera keamanan hingga 90 hari).
  - Menambahkan `privacy.allowSafetyRetention` (default **`false`**) dan `require_parameters: true` pada `buildOpenRouterRoutingConfig`. Ketika `allowSafetyRetention: false`, model yang hanya tersedia lewat endpoint Safety Retention maupun pemilihan eksplisit upstream bersyarat tersebut **ditolak fail-closed (`422 PRIVACY_POLICY_VIOLATION`)**.
  - Menolak router dinamis (`openrouter/auto` atau tarif sentinel negatif `-1`) di `validatePrivacyPolicy`, `resolveServerVerifiedPricing` (`DYNAMIC_ROUTER_PRICING_UNSUPPORTED`), dan caching `ai_verified_pricing`.

### B. Penegakan Batas Anggaran Keras (Hard Caps) & Manajemen Kredensial Server-Side
- `HARD_BUDGET_LIMITS_USD`: **`dailyUsd: $1.00`**, **`experimentTotalUsd: $5.00`**, **`monthlyUsd: $5.00`**, **`maxCostPerWorkflowUsd: $0.50`**, **`maxCostPerRequestUsd: $0.50`**.
- `sanitizeAiConfig(..., { enforceHardBudgetCeilings: true, env })` diaktifkan di `worker/worker.js`, `server.js`, `worker/ai-orchestrator.js`, dan `worker/ai-benchmark.js` sehingga `PUT /api/ai-agent/config`, `configOverride`, maupun workspace tersimpan **tidak pernah** dapat menaikkan pagu melampaui batas keras tersebut.
- Kredensial API (`OPENROUTER_API_KEY`, dll.) tetap khusus server-side environment / Cloudflare Secrets tanpa UI input dan tanpa fallback lokal.

### C. Pemisahan Tegas Mode `simulation` vs `test` vs `live`
- `getConfigSummary`, `handleAgentRequest`, `testConnection`, `discoverModels`, dan `runBenchmark` melaporkan bidang eksplisit `executionMode` (`'simulation' | 'test' | 'live'`) serta blok `executionModes`.
- **Mode `simulation`**: Demo offline (`$0`, 0 jaringan keluar).
- **Mode `test`**: Probe koneksi read-only (`/api/v1/models`, `/api/v1/endpoints/zdr`) dan **Synthetic Benchmark Adapter** (`worker/ai-benchmark.js`) dengan `assertSyntheticFixturesClean()` memakai 2 fixture sintetis murni (`SYN-01`, `SYN-02`, 12 kriteria, `realManuscriptUsed: false`, `recommendedModel: null`). Adapter live di dalam benchmark tetap terkunci oleh `AI_LIVE_*` (`LIVE_FEATURE_FLAG_DISABLED` saat OFF) dan validasi privasi ZDR fail-closed.
- **Mode `live`**: Terkunci default (`AI_LIVE_*=false`), wajib `AI_CONTROL_DB`, wajib ZDR + pricing terverifikasi server, dan tunduk penuh pada SEC-09..12.

### D. Integrasi AI Control Center & Redaksi Jejak Audit
- `js/ai-control-center.js` (`v1.28-phase5b-controlled`) menampilkan pill pemisah mode (`Simulation` / `Test Mode` / `Live Mode`), lencana model Discovery (`ZDR Ketat`, `Safety Retention Only (90h)`, `Router -1 (Ditolak)`), toggle Safety Retention di tab Privasi, serta antrean **Pending Reconciliations** dengan aksi rekonsiliasi `$0 (Dibatalkan)` atau `Konfirmasi Biaya Hold` pada tab Riwayat.
- `worker/ai-control-store.js` (`redactAuditText`) dan `worker/ai-orchestrator.js` menyensor pola token/secret (`Bearer ...`, `sk-...`, `AIza...`, `GOCSPX-...`, `api_key=...`) sebelum menulis `note` ke ledger maupun rekonsiliasi D1/memori, dan tidak pernah menyimpan isi prompt naskah sensitif ke ledger biaya.

---

## 3. Tindakan Wajib Pemilik Sebelum Push / Aktivasi Live Production

1. **Ubah Visibilitas GitHub Repository** `bagus06bf-dev/The-world` dari **`PUBLIC`** menjadi **`PRIVATE`** di GitHub sebelum melakukan push branch pengembangan atau kandidat rilis.
2. **Persetujuan Push & Merge**: Izinkan secara eksplisit sebelum melakukan `git push` branch `feat/tw-ui-ai-001-phase5b` (branch `main` tetap pada `51e6cc4`).
3. **Provisioning Cloudflare Production (Saat Siap Live)**:
   - Buat database D1 terpisah `the-world-ai-control`, perbarui `wrangler.jsonc`, dan jalankan migrasi `migrations/ai-control/0001_ai_control.sql` + `0002_sec09_10_11_hardening.sql`.
   - Set secret server `wrangler secret put OPENROUTER_API_KEY`.
   - Uji `AI_LIVE_OPENROUTER=true` terlebih dahulu pada environment testing/staging sebelum menyalakannya di production.
