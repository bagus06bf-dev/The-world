# TW-UI-AI-001 — Phase 5C Staging & Controlled Live Readiness

Dokumen ini merangkum arsitektur kesiapan staging terisolasi, rencana migrasi dan dry-run Cloudflare, prosedur push privat GitLab, kontrol budget & privasi, rencana OpenRouter live smoke test (`<= $0.05`), serta AI Model Benchmark v1.0 pada branch unik `feat/tw-ui-ai-001-phase5c` (baseline: commit Phase 5B `f334bd331f5206e33de0eb702e94d128a6c1781f`, versi `v1.29-phase5c-staging-ready`).

- **Batas Operasional Wajib yang Dipertahankan**:
  - Branch `main` tetap pada `51e6cc4` tanpa merge, commit, maupun push.
  - Branch `feat/tw-ui-ai-001-phase1` (`313952b956604a80953dbf93c69c2909e12446cf`), `feat/tw-ui-ai-001-phase5b` (`f334bd331f5206e33de0eb702e94d128a6c1781f`), seluruh tag `checkpoint-tw-ui-ai-001-*`, serta self-contained Git bundle dipertahankan utuh.
  - Visibilitas repositori GitHub `bagus06bf-dev/The-world` tidak diubah karena Worker production lama masih bergantung pada GitHub public.
  - **Nol** push ke GitHub maupun GitLab, **nol** provisioning/deploy Cloudflare live, **nol** inference berbayar (`AI_LIVE_OPENROUTER`, `AI_LIVE_OPENAI`, `AI_LIVE_ANTHROPIC`, `AI_LIVE_GEMINI` tetap `"false"`), dan **nol** mutasi `data/bible.md` (`sha256: 54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`).

---

## 1. Isolated Staging Architecture (`wrangler.staging.jsonc`)

Konfigurasi staging pada [wrangler.staging.jsonc](file:///home/antigravity/bagus06bf-dev/The-world/wrangler.staging.jsonc) terisolasi penuh dari seluruh resource dan domain production:

| Komponen | Resource / Binding Staging | Isolasi dari Production |
| --- | --- | --- |
| Worker | `the-world-studio-staging` | `workers_dev: false`, **0 route**, **tanpa** custom domain `theworld.my.id` |
| D1 Autentikasi | `the-world-auth-staging` (`binding: AUTH_DB`, `migrations/auth`) | Placeholder UUID `00000000-0000-4000-8000-000000000101` (bukan `e8268c28-...`) |
| D1 AI Control | `the-world-ai-control-staging` (`binding: AI_CONTROL_DB`, `migrations/ai-control`) | Placeholder UUID `00000000-0000-4000-8000-000000000102` |
| KV Namespace | `THE_WORLD_STUDIO_STAGING_KV` (`binding: TW_KV`) | Placeholder ID `00000000000000000000000000000101` (bukan `919b8407...`) |
| Static Assets | `./public` (`binding: ASSETS`, `run_worker_first: true`) | Hanya 14 berkas frontend bersih via [build-public-assets.mjs](file:///home/antigravity/bagus06bf-dev/The-world/scripts/build-public-assets.mjs) |
| Data & Flag | `ENVIRONMENT="staging"`, `SYNTHETIC_ONLY="true"`, `AI_EXPERIMENT_KEY="exp_phase5c_staging"` | Seluruh `AI_LIVE_*="false"`, **nol** copy session/token/Story Bible production |

### Seeding Data Sintetis Terisolasi
Script [seed-staging-synthetic.mjs](file:///home/antigravity/bagus06bf-dev/The-world/scripts/seed-staging-synthetic.mjs) menghasilkan bundle Story Bible & naskah sintetis murni (*Project Merpati* / bengkel sore 2008 / `N001`) serta melempar error `SECURITY_BLOCK` jika ada referensi ID resource production:

```bash
# Menghasilkan file seed sintetis lokal untuk review (0 byte data production):
node scripts/seed-staging-synthetic.mjs --out /tmp/staging-seed.json
```

---

## 2. Rencana Provisioning & Migrasi Cloudflare Staging (Butuh Persetujuan Pemilik)

Status lokal telah terverifikasi menggunakan Wrangler `4.169.0`:
- `wrangler deploy --dry-run` lulus bersih pada `wrangler.staging.jsonc` (`16 files` aset, `1754.56 KiB` / `332.22 KiB` gzip), `wrangler.testing.jsonc`, dan `wrangler.jsonc`.
- `wrangler d1 migrations apply --local` lulus menerapkan `migrations/auth/0001_records.sql` (3 perintah), `migrations/ai-control/0001_ai_control.sql` (16 perintah), dan `migrations/ai-control/0002_sec09_10_11_hardening.sql` (22 perintah).

Urutan eksekusi setelah pemilik menyetujui provisioning cloud staging:

1. **Buat resource terisolasi baru di Cloudflare** (jangan memakai resource ID production):
   ```bash
   wrangler d1 create the-world-auth-staging
   wrangler d1 create the-world-ai-control-staging
   wrangler kv namespace create THE_WORLD_STUDIO_STAGING_KV
   ```
2. **Isi ID resource staging baru** ke [wrangler.staging.jsonc](file:///home/antigravity/bagus06bf-dev/The-world/wrangler.staging.jsonc) (`database_id` untuk `AUTH_DB` dan `AI_CONTROL_DB`, serta `id` untuk `TW_KV`). Jangan mengubah `routes` (tetap kosong) atau menyalin token/session OAuth production.
3. **Terapkan migrasi D1 ke database staging remote**:
   ```bash
   wrangler d1 migrations apply the-world-auth-staging --remote --config wrangler.staging.jsonc
   wrangler d1 migrations apply the-world-ai-control-staging --remote --config wrangler.staging.jsonc
   ```
4. **Isi `THE_WORLD_STUDIO_STAGING_KV` hanya dengan data sintetis** (`bible:main` dan `chapter:N001` dari `/tmp/staging-seed.json`) tanpa membaca `data/bible.md`, `data/chapters`, atau KV production.
5. **Pasang secret server khusus staging** bila dibutuhkan untuk pengujian terisolasi (mis. `OPENROUTER_API_KEY`, `SESSION_SECRET` staging terpisah) lewat `wrangler secret put ... --config wrangler.staging.jsonc` dan tetap biarkan `AI_LIVE_*="false"` sampai smoke test disetujui.
6. **Deploy staging (setelah persetujuan eksplisit)**:
   ```bash
   wrangler deploy --config wrangler.staging.jsonc
   ```

---

## 3. Prosedur Push Kandidat ke GitLab Private (Butuh Persetujuan Pemilik)

Saat ini `git remote -v` hanya menunjuk ke `origin` (`https://github.com/bagus06bf-dev/The-world.git`). Prosedur aman berikut disiapkan agar GitHub public dan branch `main` (`51e6cc4`) **tidak tersentuh**:

1. **Pastikan verifikasi bundle & secret scan lulus sebelum push** (terverifikasi lokal 0 kebocoran secret nyata).
2. **Tambahkan remote GitLab private** (`bagus-web-technology-group/the-world`, Project ID `89601251`):
   ```bash
   git remote add gitlab https://gitlab.com/bagus-web-technology-group/the-world.git
   # atau jika menggunakan SSH key terautentikasi GitLab:
   # git remote add gitlab git@gitlab.com:bagus-web-technology-group/the-world.git
   ```
3. **Verifikasi target remote & push selektif hanya branch/tag kandidat** (DILARANG `git push origin` dan DILARANG `--mirror`/`--all` jika memicu push ke GitHub):
   ```bash
   git remote -v
   git push -u gitlab feat/tw-ui-ai-001-phase5c
   git push gitlab checkpoint-tw-ui-ai-001-phase5c
   # Opsional jika histori baseline belum ada di GitLab:
   # git bundle verify exports/tw-ui-ai-001-all-phases.bundle
   # git push gitlab refs/heads/feat/tw-ui-ai-001-phase1 refs/heads/feat/tw-ui-ai-001-phase5b checkpoint-tw-ui-ai-001-phase1 checkpoint-tw-ui-ai-001-phase2 checkpoint-tw-ui-ai-001-phase3 checkpoint-tw-ui-ai-001-phase4 checkpoint-tw-ui-ai-001-phase5a checkpoint-tw-ui-ai-001-phase5a-hardening-r1 checkpoint-tw-ui-ai-001-phase5a-hardening checkpoint-tw-ui-ai-001-phase5b
   ```

---

## 4. Penegakan Anggaran & Privasi Phase 5C

- **Budget Enforcement ([ai-control-store.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-control-store.js), [ai-providers.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-providers.js))**:
  - Batas keras terkonfirmasi: **`$1.00/hari`**, **`$5.00` total eksperimen**, **`$0.50/workflow`**, dengan `calculateWorstCaseWorkflowCost` sebelum inference.
  - Query total eksperimen terikat khusus pada `experiment_key` (`AND experiment_key = ?` terpisah dari `month_key`), sehingga pemakaian di November tidak ter-reset ketika berganti bulan ke Desember.
  - Status `dispatched` dan `pending_reconciliation` tetap menahan nilai konservatif di dalam pagu; rekonsiliasi ulang memakai `reconciliation_id` idempotent lintas instance; `claimIdempotencyAtomic` mengunci payload fingerprint secara atomik di SQLite D1.
- **Privasi ZDR Fail-Closed & No-Bypass Guard ([ai-providers.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-providers.js), [ai-orchestrator.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-orchestrator.js))**:
  - `allowSafetyRetention: false` (default-deny) serta `provider.data_collection: 'deny'` dan `require_parameters: true`.
  - Ketika fallback diaktifkan pada `buildOpenRouterRoutingConfig`, daftar allowlist upstream disaring ketat (`excludeNonStrictFromOnly: true`): upstream bersyarat Safety Retention (`google-vertex`) dikeluarkan dari `only[]` dan dimasukkan ke `ignore[]`, serta permintaan ditolak fail-closed (`PRIVACY_POLICY_VIOLATION`) apabila tidak ada upstream ZDR ketat tersisa.
  - `createProviderAdapter(..., { requireBudgetReservation: true })` mewajibkan `reservationId` valid (`BUDGET_RESERVATION_REQUIRED`) sehingga seluruh jalur live (`handleAgentRequest`, `runSyntheticBenchmarkSuite`, `runOpenRouterSmokePlan`) tidak bisa melewati `reserveBudgetAtomic`.

---

## 5. Rencana OpenRouter Live Smoke Test (`<= $0.05`) — [ai-smoke.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-smoke.js)

### Model Usulan Tunggal (Metadata Resmi OpenRouter Nov 2026)
- **Model ID**: **`openai/gpt-4.1-nano`**
- **Tarif Resmi**: **`$0.10 / 1M`** token input, **`$0.40 / 1M`** token output, **`0`** overhead token reasoning (non-reasoning).
- **Kepatuhan ZDR & Structured Output**: Disajikan oleh **`azure`** pada daftar endpoint ZDR resmi OpenRouter dengan **`Safety Retention: No`** (`safety_retention: false`), panjang konteks **`1.000.000`** token, serta tingkat error structured output **`0.00%`**.
- **Estimasi Biaya Smoke**: **`~$0.0011 USD`** (pagu keras terkunci **`OPENROUTER_SMOKE_HARD_MAX_USD = $0.05`**).
- **Sumber Verifikasi Resmi**:
  - `https://openrouter.ai/openai/gpt-4.1-nano`
  - `https://openrouter.ai/docs/guides/features/zdr`
  - `https://openrouter.ai/api/v1/endpoints/zdr`

### 7 Tahap Eksekusi Sintetis (`runOpenRouterSmokePlan`)
Membutuhkan **`explicitOwnerApproval: true`**, `AI_LIVE_OPENROUTER="true"`, `OPENROUTER_API_KEY`, dan `AI_CONTROL_DB`:
1. **`1_credentials_connection`**: Validasi kredensial read-only (`GET /api/v1/models`, 0 byte naskah asli).
2. **`2_model_discovery`**: Verifikasi metadata resmi & penolakan router dinamis `-1`.
3. **`3_zdr_verification`**: Verifikasi `GET /api/v1/endpoints/zdr` + `validatePrivacyPolicy` (ZDR ketat, Safety Retention nonaktif).
4. **`4_structured_json_output`**: Uji terukur fixture sintetis **`SYN-03`** (`json_schema` strict Guardian) via `reserveBudgetAtomic` (`<= $0.05`).
5. **`5_usage_cost_accounting`**: Verifikasi biaya aktual vs estimasi (`settleReservation` tanpa double counting).
6. **`6_timeout_error_handling`**: Uji timeout/uncertain cost -> `pending_reconciliation` -> `reconcileReservation` idempotent.
7. **`7_simulation_vs_live_isolation`**: Pastikan mode simulasi offline tetap nol jaringan & temuan mock tidak bocor ke jalur live.

---

## 6. AI Model Benchmark v1.0 — [ai-benchmark.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-benchmark.js)

- **Fixtures Sintetis Murni (`SYN-01` s.d. `SYN-05`, 0 naskah asli)**:
  - Mempertahankan `SYN-01` (Author Prosa + FLKR 2009/2016) dan `SYN-02` (Editor/Dialogue & POV).
  - Menambah `SYN-03` (Canon Guardian JSON strict), `SYN-04` (Auditor Kontinuitas JSON strict), dan `SYN-05` (Context Adherence & Cost Efficiency JSON strict).
- **7 Kapabilitas Terukur** (`capabilityScores`): `author`, `guardian`, `editor`, `auditor`, `context_adherence`, `structured_output`, dan `cost_efficiency`, mendampingi 12 kriteria `BENCHMARK_CRITERIA`.
- **Integritas & Isolasi**:
  - Setiap eksekusi kandidat non-demo wajib melalui `reserveBudgetAtomic`, `markReservationDispatched`, serta `settleReservation` / `markReservationPendingReconciliation`.
  - **Dilarang menetapkan pemenang dari mock response**: `winnerDeclaredFromMock: false`, `recommendedModel: null`, `recommendationStatus: 'BELUM_DITETAPKAN'`.
