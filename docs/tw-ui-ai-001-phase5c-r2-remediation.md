# TW-UI-AI-001 — Phase 5C-R2 Centralized Security Remediation

> Pemetaan ID Medium yang dikoreksi tersedia pada [laporan Phase 5C-R3](tw-ui-ai-001-phase5c-r3-closure.md).

Dokumen ini merangkum arsitektur remediasi keamanan terpusat pada branch `fix/tw-ui-ai-001-phase5c-security` (berbasis checkpoint Phase 5C `1395ba997d097abc8ba2df7d0e76627378dfa446`, versi `v1.30-phase5c-r2-secured`) untuk menutup seluruh 13 temuan Independent Release Review (`CRIT-01..03`, `HIGH-01..06`, `MED-01..03`, `LOW-01`).

- **Batas Operasional & Integritas Git yang Dipertahankan**:
  - Branch `main` tetap pada `51e6cc42c5429e7e08d7d5a51e56912ebe5bc45c` tanpa merge, commit, atau push.
  - Seluruh checkpoint tag sebelumnya (`checkpoint-tw-ui-ai-001-phase1` s.d. `checkpoint-tw-ui-ai-001-phase5c`) dipertahankan utuh.
  - Visibilitas GitHub `bagus06bf-dev/The-world` tetap public agar Worker production lama tidak terganggu.
  - Seluruh flag inference live (`AI_LIVE_OPENROUTER`, `AI_LIVE_OPENAI`, `AI_LIVE_ANTHROPIC`, `AI_LIVE_GEMINI`) tetap `"false"` di seluruh konfigurasi Wrangler, `.env.example`, dan server.
  - `data/bible.md` tidak berubah (`sha256: 54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`).
  - **Nol** provisioning/deploy Cloudflare live dan **nol** panggilan AI berbayar ke upstream eksternal selama verifikasi.

---

## 1. Arsitektur Central AI Security Gateway (`worker/ai-security-gateway.js`)

Seluruh jalur eksekusi AI (`POST /api/ai-agent`, `POST /api/ai-agent/benchmark`, `POST /api/ai-agent/smoke`, `PUT /api/ai-agent/config`, `PUT /api/workspace`, dan `createProviderAdapter`) melewati lapisan otorisasi server-authoritative terpusat pada [ai-security-gateway.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js):

1. **Penolakan Policy Override Client**:
   - [`inspectClientPolicyTampering`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L231), [`sanitizeClientAgentBody`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L303), [`sanitizeClientBenchmarkBody`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L341), dan [`sanitizeClientSmokeBody`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L384) menerapkan strict allowlist dan langsung melempar HTTP `403 CLIENT_POLICY_OVERRIDE_FORBIDDEN` jika client mengirim `pricing`, `modelMetadata`, `configOverride`, `verifiedByServer`, `strictZdrProviders`, `allowSafetyRetention`, `zdrCatalogVerified`, dll.
   - Hint non-otoritatif seperti `bypassDedup` dan `reservationTtlMs` diabaikan total oleh server.
   - `PUT /api/workspace` pada [worker.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/worker.js) dan [server.js](file:///home/antigravity/bagus06bf-dev/The-world/server.js) mempertahankan `existingWs.aiConfig` sehingga pembaruan konfigurasi AI hanya dapat lewat endpoint config yang tersanitasi ketat.
2. **Server-Authoritative Config, Pricing, & Privacy Preflight (Seluruh Stage/Kandidat)**:
   - [`resolveServerAuthoritativeConfig`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L406) selalu mengunci `privacy.zdr = true`, `privacy.allowSafetyRetention = false`, membuang `google-vertex` dari allowlist serta memaksanya masuk `provider.ignore[]`, dan membatasi pagu (`dailyUsd <= $1.00`, `globalLifetimeUsd = $5.00`, `maxCostPerWorkflowUsd <= $0.50`, `smokeCumulativeUsd = $0.05`).
   - [`resolveAuthoritativeStagePricingAndMetadata`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L464) dan [`authorizeGatewayStages`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L574) memvalidasi tarif server dan ZDR ketat **untuk seluruh stage/kandidat** sebelum satu pun dispatch stage 0 dilakukan. Metadata ZDR/pricing yang berusia >24 jam ([`DEFAULT_ZDR_METADATA_MAX_AGE_MS`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L33)) ditolak fail-closed `422 ZDR_METADATA_EXPIRED`.
3. **Unforgeable Server Reservation Grant (`WeakMap`)**:
   - [`reserveGatewayBudgetAndIssueGrant`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L768) dan [`issueServerReservationGrant`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L632) menerbitkan handle `WeakMap` internal (frozen/opaque) yang terikat pada `reservationId`, `allowedProviders`, `allowedModels`, `controlStore`, `maxBudgetUsd`, dan masa berlaku (`nowProvider`).
   - `createProviderAdapter.invoke()` di [ai-providers.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-providers.js#L1779) wajib memverifikasi handle tersebut melalui [`verifyGatewayGrant`](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L687) untuk setiap panggilan non-demo non-mock, sehingga objek grant palsu ditolak `403 INVALID_GATEWAY_GRANT`.

---

## 2. Pemetaan Remediasi 13 Temuan Review (`CRIT-01..LOW-01`)

| Temuan | Ringkasan Akar Masalah | Lokasi Perbaikan | Pengujian Regresi | Hasil Aktual | Residual Risk |
| --- | --- | --- | --- | --- | --- |
| `CRIT-01` | Client bisa menyelipkan `modelMetadata`, `configOverride`, dan `pricing` di benchmark & agent endpoint untuk mem-bypass ZDR/pricing server. | [ai-security-gateway.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L231-L401), [ai-benchmark.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-benchmark.js#L794-L980), [worker.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/worker.js) | `R2-ADV-01`, `R2-ADV-05` | PASS (`403 CLIENT_POLICY_OVERRIDE_FORBIDDEN`; model tanpa tarif/ZDR server ditolak `422`) | Bergantung pada keakuratan `AI_VERIFIED_PRICING_JSON` atau hasil sync `/models` + `/endpoints/zdr` saat live diaktifkan. |
| `CRIT-02` | `reconcileReservation` dapat me-release reservasi `dispatched` ke `$0` atau menurunkan biaya aktual/menyembunyikan hold; pagu workflow benchmark dihitung per kandidat. | [ai-control-store.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-control-store.js), [0003_phase5cr2_centralized_hardening.sql](file:///home/antigravity/bagus06bf-dev/The-world/migrations/ai-control/0003_phase5cr2_centralized_hardening.sql), [ai-benchmark.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-benchmark.js#L952-L980) | `R2-ADV-02`, `HR2-01`, `HR2-02` | PASS (`409 RESERVATION_STILL_IN_FLIGHT` untuk `dispatched`, `400 ACTUAL_COST_CANNOT_BE_REDUCED`, konflik key `409`, agregat benchmark `<= $0.50`) | Operator tetap harus memverifikasi settlement terhadap tagihan provider sebelum rekonsiliasi manual final. |
| `CRIT-03` | Default routing OpenRouter masih mencantumkan `google-vertex` (Safety Retention); kegagalan fetch `/endpoints/zdr` pernah fail-open; `strictZdrProviders` dapat dipalsukan. | [ai-providers.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-providers.js#L29-L40), [ai-security-gateway.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L432-L443), [ai-control-center.js](file:///home/antigravity/bagus06bf-dev/The-world/js/ai-control-center.js) | `R2-ADV-03`, UI Chromium smoke test | PASS (`google-vertex` dipaksa di `provider.ignore[]`, absent dari allowlist default & hint UI, `/endpoints/zdr` 500 fail-closed) | Daftar slug provider Safety Retention OpenRouter perlu dipantau berkala jika OpenRouter menambah penyedia non-ZDR baru. |
| `HIGH-01` | Workflow multi-tahap sebelumnya berisiko mengirim stage awal sebelum memvalidasi tarif & ZDR stage berikutnya. | [ai-security-gateway.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L464-L597), [ai-orchestrator.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-orchestrator.js#L2118-L2176) | `R2-ADV-04` | PASS (stage 1 gagal ZDR memblokir `422` sebelum dispatch stage 0, 0 HTTP call keluar) | Perubahan policy upstream di tengah workflow jangka panjang tetap tunduk pada validasi saat dispatch & rekonsiliasi. |
| `HIGH-02` | Direct provider (`openai`, `anthropic`, `gemini`) dapat lolos tanpa jaminan ZDR setara kontrak enterprise; `PUT /api/workspace` dapat menimpa `aiConfig`. | [ai-providers.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-providers.js#L541-L637), [worker.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/worker.js), [server.js](file:///home/antigravity/bagus06bf-dev/The-world/server.js) | `R2-ADV-05` | PASS (`422` fail-closed tanpa `AI_DIRECT_ZDR_ATTESTED_*`; OpenAI payload menyertakan `store: false` saat diattestasi; `PUT /api/workspace` mempertahankan `existingWs.aiConfig`) | Atester `AI_DIRECT_ZDR_ATTESTED_*` di Cloudflare Secrets hanya boleh disetel pemilik setelah DPA/ZDR addendum aktif. |
| `HIGH-03` | `bypassDedup: true`, pemalsuan grant adapter, atau celah batas gateway dapat melewati otorisasi. | [ai-security-gateway.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L632-L737), [ai-providers.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-providers.js#L1892-L1900), [ai-orchestrator.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-orchestrator.js#L1950-L1973) | `R2-ADV-10`, `R2-ADV-11` | PASS (objek grant palsu ditolak `INVALID_GATEWAY_GRANT`; `bypassDedup: true` diabaikan dan tetap replay idempotency) | Grant in-memory `WeakMap` bersifat per-request isolate; lintas-request tetap dikunci atomik oleh D1 `AI_CONTROL_DB`. |
| `HIGH-04` | Smoke test USD `0.05` belum menegakkan batas kumulatif lintas run; `/models` >100 terpotong atau gagal dipetakan; field `inv.usage` tidak konsisten. | [ai-smoke.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-smoke.js), [ai-benchmark.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-benchmark.js#L1125-L1215), [ai-control-store.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-control-store.js) | `R2-ADV-06`, `P5C-5` | PASS (batas kumulatif smoke USD `0.05` menolak run berlebih `SMOKE_LIMIT_EXCEEDED`; >100 model OpenRouter tersimpan utuh; akuntansi token akurat) | Estimasi biaya worst-case sebelum call tetap mengasumsikan `maxOutputTokens` terkonfigurasi. |
| `HIGH-05` | HTTP `502`/`504` di-retry/dilepas ke `$0`; `usage.cost = 0` pada model berbayar diterima sebagai nol alih-alih dihitung dari tarif server. | [ai-providers.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-providers.js#L1188-L1197), [ai-orchestrator.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-orchestrator.js#L971-L1060), [ai-orchestrator.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-orchestrator.js#L3155-L3220) | `R2-ADV-07`, `HR2-01`, `HR2-04` | PASS (`502`/`504` tidak di-retry dan langsung masuk `pending_reconciliation`; `cost: 0` dengan token berbayar ditolak & diganti estimasi server) | Timeout di edge proxy sebelum provider mengirim respons tetap berisiko ketidakpastian billing hingga direkonsiliasi. |
| `HIGH-06` | `seed-staging-synthetic.mjs` gagal membentuk `V1.H`/`N001` lengkap (`CANON_BLOCKED`); `SYNTHETIC_ONLY` tidak ditegakkan di runtime; PIN/OAuth staging kurang fail-closed. | [seed-staging-synthetic.mjs](file:///home/antigravity/bagus06bf-dev/The-world/scripts/seed-staging-synthetic.mjs), [0002_pin_rate_limit.sql](file:///home/antigravity/bagus06bf-dev/The-world/migrations/auth/0002_pin_rate_limit.sql), [worker.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/worker.js), [wrangler.staging.jsonc](file:///home/antigravity/bagus06bf-dev/The-world/wrangler.staging.jsonc) | `R2-ADV-08` | PASS (`N001` `CANON_READY` tanpa stub; `SYNTHETIC_ONLY` aktif; PIN staging `403 PIN_AUTH_DISABLED_IN_STAGING`; D1 `pin_rate_limits`; CF Access JWT terverifikasi) | Staging tidak boleh di-deploy tanpa mengisi `CF_ACCESS_TEAM_DOMAIN` & `CF_ACCESS_AUD` jika custom domain diaktifkan. |
| `MED-01` | Benchmark v1.0 mudah digaming teks repetitif (`>90/100`), tidak mengecek `expectedVerdict`/kontrol negatif, dan belum memisahkan mutu sastra vs biaya, serta tidak segera berhenti pada `uncertainCost`. | [ai-benchmark.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-benchmark.js#L192-L625), [ai-control-center.js](file:///home/antigravity/bagus06bf-dev/The-world/js/ai-control-center.js) | `R2-ADV-09`, `R2-ADV-11`, `P5C-6` | PASS (spam dibatasi skor `<= 35`, `NEG-01` & `expectedVerdict` dicek, suite `NOV-01..03` terpisah, halt langsung pada `uncertainCost` `502`) | **Penting**: skor mock response TIDAK memvalidasi kualitas penulisan novel atau ketajaman audit model LLM nyata di dunia produksi. |
| `MED-02` | Cache poisoning di `ai_verified_pricing` akibat toggle Safety Retention, metadata ZDR kedaluwarsa >24 jam, dan retensi plaintext `proposedText` di `ai_idempotency_cache`. | [ai-control-store.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-control-store.js#L93-L190), [ai-control-store.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-control-store.js#L1593-L1747), [ai-security-gateway.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L33), [ai-security-gateway.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L446-L511) | `R2-ADV-10`, `R2-ADV-11` | PASS (kolom `strict_zdr_providers_json` & `safety_retention_providers_json` terpisah; `>24h` ditolak `422 ZDR_METADATA_EXPIRED`; cache idempotency hanya simpan ringkasan & SHA-256) | Metadata baru tetap bergantung pada sinkronisasi berkala ke OpenRouter `/models` & `/endpoints/zdr`. |
| `MED-03` | Header `HTTP-Referer` OpenRouter hardcoded atau tidak mengikuti environment/origin; bypass `configOverride` via sub-properti kandidat atau body. | [ai-providers.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-providers.js#L1035-L1050), [ai-security-gateway.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-security-gateway.js#L231-L399) | `R2-ADV-01`, `R2-ADV-11` | PASS (`HTTP-Referer` dinamis membaca `OPENROUTER_SITE_URL`/`APP_PUBLIC_ORIGIN`/`SITE_ORIGIN` atau fallback `staging.theworld.internal`; sub-properti kandidat disanitasi) | Nilai `OPENROUTER_SITE_URL`/`SITE_ORIGIN` harus disetel pemilik di environment Cloudflare sesuai domain aktual. |
| `LOW-01` | Batas global USD 5 berpotensi terkelabui pergantian `AI_EXPERIMENT_KEY` atau bulan; UI masih menampilkan `google-vertex` pada teks allowlist hint; skema D1 belum terindeks khusus Phase 5C-R2. | [ai-control-store.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/ai-control-store.js#L380-L630), [0003_phase5cr2_centralized_hardening.sql](file:///home/antigravity/bagus06bf-dev/The-world/migrations/ai-control/0003_phase5cr2_centralized_hardening.sql), [ai-control-center.js](file:///home/antigravity/bagus06bf-dev/The-world/js/ai-control-center.js), [worker.js](file:///home/antigravity/bagus06bf-dev/The-world/worker/worker.js) | `R2-ADV-03`, `R2-ADV-08`, `R2-ADV-10`, D1 local migrations apply, Chromium smoke | PASS (global `$5` cap memblokir lintas `experiment_key` dan lintas bulan; UI allowlist hint bebas `google-vertex`; `0003` & `0002` sukses di-apply ke D1 lokal) | Jika ingin reset eksperimen baru pasca `$5` lifetime terpakai, dibutuhkan migrasi/otorisasi eksplisit dari pemilik akun. |

---

## 3. Hard Spend Limit Eksternal (OpenRouter / Provider Dashboard)

Sebagai lapisan pertahanan kedua (*defense-in-depth*) di luar kontrol aplikasi (`USD 1/hari`, `USD 5 global lifetime`, `USD 0.50/workflow`, `USD 0.05` smoke kumulatif):

1. Buat **API Key khusus staging/eksperimen** pada OpenRouter (terpisah dari key lain) dan tetapkan **hard credit limit** langsung di dashboard OpenRouter (rekomendasi: `USD 5.00` total, dengan peringatan di `USD 2.50`).
2. Aktifkan preferensi akun OpenRouter **Zero Data Retention only / Deny Data Collection** sebagai proteksi tingkat akun selain payload `provider.zdr: true` dan `provider.data_collection: "deny"`.
3. Jangan mengaktifkan `AI_LIVE_OPENROUTER=true` atau `AI_LIVE_ENABLED=true` hingga pemilik menyetujui jendela pengujian smoke test `<= $0.05` dan `OPENROUTER_API_KEY` dipasang via `wrangler secret put`.
4. Untuk direct provider (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`), pasang hard monthly budget limit di masing-masing konsol billing dan jangan menyetel `AI_DIRECT_ZDR_ATTESTED_*=true` sebelum perjanjian enterprise ZDR resmi aktif.

---

## 4. Konfigurasi Cloudflare Zero Trust Access & Custom Staging Domain

[wrangler.staging.jsonc](file:///home/antigravity/bagus06bf-dev/The-world/wrangler.staging.jsonc) mengisolasi staging (`the-world-studio-staging`, `the-world-auth-staging`, `the-world-ai-control-staging`, `THE_WORLD_STUDIO_STAGING_KV`, `workers_dev: false`, `SYNTHETIC_ONLY="true"`, `PIN_AUTH_DISABLED="true"`, `CF_ACCESS_ENABLED="true"`).

Langkah aktivasi saat pemilik siap membuka akses staging jarak jauh:
1. Pada dashboard Cloudflare Zero Trust, buat Access Application untuk subdomain khusus staging (mis. `staging.theworld.my.id`, **bukan** domain produksi `theworld.my.id`), batasi policy hanya ke email pemilik.
2. Catat **Team Domain** (mis. `https://<team>.cloudflareaccess.com`) dan **Application Audience (AUD) Tag**.
3. Setel pada [wrangler.staging.jsonc](file:///home/antigravity/bagus06bf-dev/The-world/wrangler.staging.jsonc) atau `wrangler secret`:
   - Aktifkan route custom domain khusus staging: `{ "pattern": "staging.theworld.my.id", "custom_domain": true }`.
   - Isi `CF_ACCESS_TEAM_DOMAIN` dan `CF_ACCESS_AUD`.
4. Worker staging otomatis memvalidasi signature JWKS + `aud` + `iss` JWT pada header `Cf-Access-Jwt-Assertion` / cookie `CF_Authorization`, sementara autentikasi PIN tetap nonaktif (`403 PIN_AUTH_DISABLED_IN_STAGING`).
5. Untuk uji lokal tanpa mengekspos domain apa pun, jalankan `npx wrangler dev --config wrangler.staging.jsonc`.

---

## 5. Analisis Merge Conflict terhadap `main` (`51e6cc4`) & Kompatibilitas OAuth/MCP

Hasil inspeksi `git merge-tree --write-tree main HEAD` dan `git merge-base main HEAD`:
- **Common Ancestor**: `72534227965337cda0a782b4fa307f8c1fd88d94` (*"feat: update server configuration and SEO metadata"*), yang sudah mencakup commit `400e0aa` (ChatGPT MCP OAuth 2.1, DCR, RFC 9207 `iss`, OIDC-off, `tool securitySchemes`, serta 10 MCP tools read-only).
- **Status `main` (`51e6cc4`)**: `51e6cc4` (*"feat: implement cyber-hud ui and theme management"*) hanya merupakan snapshot awal Phase 1–3 Cyber-HUD yang ditambahkan secara paralel ke `main`, sedangkan branch pengembangan Phase 1–5C-R2 ini sudah mencakup evolusi penuh Phase 1 hingga Phase 5C-R2 serta mempertahankan seluruh mekanisme OAuth 2.1 + 10 MCP tools (`npm test` 8/8 PASS, `test:browser` 2/2 PASS, `R2-ADV-08` PASS).
- **9 Berkas Konflik saat Merge nanti (`51e6cc4` vs `HEAD`)**:
  1. `css/styles.css`
  2. `index.html`
  3. `js/ai-agent-panel.js`
  4. `js/app.js`
  5. `js/storage.js`
  6. `js/writer-view.js`
  7. `package.json`
  8. `server.js`
  9. `worker/worker.js`
- **Rencana Resolusi Aman (Saat Pemilik Memutuskan Merge ke Production)**:
  - Untuk seluruh 9 berkas konflik di atas, ambil versi branch kandidat ini (`HEAD` / `-X theirs` **khusus pada berkas UI/AI/package**, lalu inspeksi manual baris demi baris pada `server.js` & `worker/worker.js`) karena Phase 1–3 pada `51e6cc4` sudah sepenuhnya termuat dan diperkuat di branch ini.
  - Verifikasi ulang bahwa route OAuth (`/.well-known/oauth-authorization-server`, `/oauth/authorize`, `/oauth/token`, `/oauth/register`), 10 read-only MCP tools (`worker/mcp-tools.js`), dan kompatibilitas client tetap 100% lulus `npm test` + `npm run test:browser`.

---

## 6. Prosedur Push Selektif ke GitLab Private (Menunggu Persetujuan Pemilik)

Jangan pernah melakukan `git push origin` (GitHub public masih menopang production) dan jangan mengubah visibilitas GitHub. Saat pemilik siap mengunggah kandidat Phase 5C-R2 ke GitLab private (`bagus-web-technology-group/the-world`, Project ID `89601251`):

```bash
# 1. Pastikan hanya remote GitLab private yang ditambahkan
git remote add gitlab https://gitlab.com/bagus-web-technology-group/the-world.git
git remote -v

# 2. Verifikasi secret scan & self-contained Git bundle
git bundle verify exports/tw-ui-ai-001-all-phases.bundle

# 3. Push selektif hanya branch & tag checkpoint Phase 5C-R2 ke GitLab private
git push -u gitlab fix/tw-ui-ai-001-phase5c-security
git push gitlab checkpoint-tw-ui-ai-001-phase5c-r2
```
