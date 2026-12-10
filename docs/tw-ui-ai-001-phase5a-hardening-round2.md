# TW-UI-AI-001 — Phase 5A Hardening Round 2 (SEC-09 s.d. SEC-12 & REL-01 s.d. REL-02)

Dokumen ini merangkum remediasi **Phase 5A Hardening Round 2** pada branch terisolasi `feat/tw-ui-ai-001-phase1` sebelum persetujuan aktivasi Phase 5B. Branch `main` (`51e6cc4`), substansi canon `data/bible.md`, seluruh 10 MCP read-only tools, serta Google OAuth/MCP tidak diubah. Seluruh feature flag live provider (`AI_LIVE_OPENROUTER`, `AI_LIVE_OPENAI`, `AI_LIVE_ANTHROPIC`, `AI_LIVE_GEMINI`) tetap bernilai `"false"`.

## 1. Ringkasan Remediasi

### SEC-09 — Uncertain Upstream Cost & Reservation Lifecycle (`worker/ai-control-store.js`, `worker/ai-providers.js`, `worker/ai-orchestrator.js`, `worker/worker.js`)
- Menambahkan skema SQL D1 (`migrations/ai-control/0002_sec09_10_11_hardening.sql`) dan lifecycle status lengkap pada `ai_budget_reservations`:
  - `reserved` → `dispatched` → `pending_reconciliation` → `settled` / `partial_failed` / `released`.
- Hook `onBeforeDispatch` pada transport HTTP provider memanggil `markReservationDispatched` **tepat sebelum** `fetch` keluar ke provider.
- `expireStaleReservations` hanya boleh melepas (`released`) reservasi dengan status `reserved` yang belum pernah dikirim ke upstream. Reservasi berstatus `dispatched` yang melewati TTL, gagal karena timeout/disconnect/SSE drop, atau terhenti akibat crash Worker dipromosikan menjadi `pending_reconciliation` dan **menahan pagu konservatif** (`MAX(reserved_usd, actual_usd + estimated_usd + uncertain_usd)`), bukan menjadi `$0`.
- Endpoint `GET /api/ai-agent/reconcile` dan `POST /api/ai-agent/reconcile` (wajib login + CSRF untuk `POST` + header sinkronisasi versi) mengeksekusi `reconcileReservation` secara **idempotent** berdasarkan `reconciliation_key` sehingga tidak pernah menimbulkan penagihan ganda maupun duplikasi ledger.

### SEC-10 — Atomic Idempotency Claim (`worker/ai-control-store.js`, `worker/ai-orchestrator.js`)
- Klaim idempotency atomik (`claimIdempotencyAtomic`) dijalankan di `AI_CONTROL_DB` **sebelum** workflow dan panggilan inference dimulai menggunakan `INSERT ... ON CONFLICT(cache_key) DO NOTHING`.
- Permintaan paralel lintas instance dengan `idempotencyKey` identik menerima `409 IDEMPOTENCY_IN_PROGRESS` tanpa memicu eksekusi upstream kedua.
- Status `processing`, `completed`, `failed`, dan `pending_reconciliation` dipisahkan secara eksplisit dalam `ai_idempotency_cache`.
- Setiap klaim terikat ke SHA-256 `payload_fingerprint`; pemakaian ulang key yang sama dengan payload berbeda ditolak `409 IDEMPOTENCY_KEY_PAYLOAD_MISMATCH`.

### SEC-11 — Mixed Actual & Estimated Cost Accumulation (`worker/ai-orchestrator.js`, `worker/ai-control-store.js`, `worker/ai-providers.js`)
- Perhitungan biaya dipisahkan per tahap lewat `computeStageCostRecord`:
  1. Biaya aktual yang dilaporkan provider (`providerReportedCostUsd >= 0` & finite) dicatat pada `actualUsd` (`estimatedUsd = 0` pada tahap tersebut — bebas hitung ganda).
  2. Jika biaya aktual belum tersedia, tahap dihitung ke `estimatedUsd` menggunakan tarif terverifikasi server (atau batas output konservatif `conservative_missing_usage_estimate` bila `usage` metadata hilang).
  3. Jika kegagalan terjadi pasca-dispatch (timeout, stream reset `STREAM_FAILED`, disconnect), biaya belum pasti ditahan pada `uncertainUsd` berstatus `pending_reconciliation`.
- Query SQL `AI_CONTROL_DB` (`buildPeriodSummarySql` dan `buildCapSubquery`) mengakumulasikan `COALESCE(actual_usd, 0) + COALESCE(estimated_usd, 0)` secara penuh tanpa membuang tahap estimasi.

### SEC-12 — Real Agent Findings & Structured Output Validation (`worker/ai-orchestrator.js`, `js/ai-agent-panel.js`)
- Hasil audit live AI **tidak pernah** mencampurkan temuan mock dari `executeDeterministicMockStage`.
- Keluaran live untuk `guardian`, `editor`, dan `auditor` wajib lolos `validateLiveStructuredAuditOutput`: objek JSON terstruktur dengan `verdict` valid (`PASS` | `NEEDS_REVISION` | `FAIL`), `summary` substantif, array `findings` tervalidasi (`agentId`, `modelId`, `severity`, `canonReference`, `evidence`, `explanation`, `recommendedCorrection`, `validationStatus`), dan `proposedText` untuk workflow revisi `editor`.
- Keluaran prosa bebas, JSON rusak, placeholder kosong, atau `PASS` palsu yang bertentangan dengan temuan `critical`/`high` ditolak dengan HTTP `422 AUDIT_OUTPUT_INVALID` dan `canonPassed: false`.
- Respons API dan panel UI memisahkan `deterministicFindings` (`deterministic_validator`), `modelFindings` (`live_ai_model`), dan `simulationFindings` (`[]` pada jalur live).

### REL-01 & REL-02 — Isolated Deployment Config & Export Integrity (`scripts/build-public-assets.mjs`, `wrangler.testing.jsonc`, `wrangler.jsonc`)
- `scripts/build-public-assets.mjs` membangun dan memverifikasi direktori aset publik khusus `./public` hanya dari allowlist 14 berkas frontend bersih (`index.html`, `css/styles.css`, dan 12 berkas `js/*.js`). Berkas sensitif (`data/`, `worker/`, `migrations/`, `exports/`, `server.js`, `wrangler*.jsonc`, `.env*`) dilarang keras masuk ke `./public`.
- `wrangler.jsonc` dan `wrangler.testing.jsonc` mengarahkan `assets.directory = "./public"`, `binding = "ASSETS"`, `run_worker_first = true`, menyelaraskan `BACKEND_APP_VERSION = "v1.27-phase5a-hardening-r2"` dengan `FRONTEND_APP_VERSION`, dan mematikan seluruh feature flag live (`"false"`) serta `MCP_OAUTH_DIAGNOSTICS = "0"`.
- `wrangler.testing.jsonc` terisolasi penuh dengan binding test `AI_CONTROL_DB` (`migrations_dir = "migrations/ai-control"`), tanpa memakai ID database/KV produksi (`AUTH_DB` / `TW_KV`) dan tanpa route domain produksi.
- Artifak ekspor di bawah `exports/` (`.gitignore`) diregenerasi sesudah commit final dan tag `checkpoint-tw-ui-ai-001-phase5a-hardening`, disertai bundel git mandiri (`--tags`) dan verifikasi impor bundel pada repositori bersih.

## 2. Verifikasi Pra-Commit & Uji Terisolasi

1. Build & static hygiene (`npm run build && npm run lint`): verifikasi allowlist 14 aset `./public`, keselarasan versi `v1.27-phase5a-hardening-r2`, dan pengecekan sintaks seluruh modul JS/Worker.
2. Pengujian otomatis (`tests/oauth.test.mjs`, `tests/phase1-ui.test.mjs`, `tests/phase2-writer.test.mjs`, `tests/phase3-ai-agent.test.mjs`, `tests/phase4-ai-engine.test.mjs`, `tests/phase5a-provider-readiness.test.mjs`, `tests/phase5a-hardening.test.mjs`, `tests/phase5a-hardening-round2.test.mjs`, `tests/browser.test.mjs`).
3. Uji `wrangler deploy --dry-run` terhadap `wrangler.testing.jsonc` maupun `wrangler.jsonc` tanpa melakukan deployment atau provisioning ke Cloudflare.
4. Uji UI headless Chromium terhadap `node server.js` memastikan AI Agent Panel dan AI Control Center terender dengan nol error konsol/halaman.
5. Verifikasi integritas canon: `data/bible.md` tidak berubah (`sha256: 54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`).
