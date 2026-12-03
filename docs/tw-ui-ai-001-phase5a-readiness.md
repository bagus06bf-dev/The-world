# TW-UI-AI-001 — Phase 5A: Live AI Provider Readiness & Panduan Aktivasi Tahap 5B

Dokumen ini mendokumentasikan arsitektur kesiapan live AI provider Tahap 5A, pemisahan status Git lokal sandbox vs remote GitHub, mekanisme keamanan & anggaran backend, gerbang kesiapan kanon, kerangka benchmark 12 kriteria, serta panduan aktivasi OpenRouter melalui Cloudflare Secrets pada **Tahap 5B** setelah persetujuan eksplisit pengarang.

---

## 1. Status Checkpoint & Pemisahan Git Lokal Sandbox vs Remote GitHub

- **Sandbox Lokal AI Studio** (tidak memiliki `git remote` aktif ke GitHub):
  - `main` lokal: baseline snapshot awal (`7e58aa4`).
  - `feat/tw-ui-ai-001-phase1`: berisi seluruh riwayat berantai:
    - `checkpoint-tw-ui-ai-001-phase1` (`a5a2c8d`)
    - `checkpoint-tw-ui-ai-001-phase2` (`9389894`)
    - `checkpoint-tw-ui-ai-001-phase3` (`f96e0b8`)
    - `checkpoint-tw-ui-ai-001-phase4` (`ceb4893`)
    - `checkpoint-tw-ui-ai-001-phase5a` (commit terbaru Tahap 5A)
- **Remote GitHub (`github.com/bagus06bf-dev/The-world`)**:
  - Pemeriksaan independen mengonfirmasi `main` remote masih berada pada commit production `51e6cc42` dan branch `feat/tw-ui-ai-001-phase1` belum dipush dari sandbox.
  - **Cloudflare automatic builds tetap NONAKTIF** — jangan diaktifkan kembali sebelum pengarang menyetujui rilis production.
  - Pengarang dapat mengimpor seluruh riwayat branch pengembangan secara aman menggunakan paket ekspor kumulatif di `exports/tw-ui-ai-001-all-phases.bundle` atau `exports/tw-ui-ai-001-phase5a.patch`.

---

## 2. Arsitektur 4 Adapter Live Resmi + Demo Provider (`worker/ai-providers.js`)

Seluruh adapter live menggunakan format HTTP & SSE resmi masing-masing provider dan **DINONAKTIFKAN secara default** melalui feature flag terpisah per provider:

| Provider | Endpoint Resmi | Cloudflare Secret | Feature Flag Env (Default `false`) |
| --- | --- | --- | --- |
| **OpenRouter** (Provider Awal) | `https://openrouter.ai/api/v1/chat/completions` | `OPENROUTER_API_KEY` | `AI_LIVE_OPENROUTER` |
| **OpenAI Langsung** | `https://api.openai.com/v1/responses` | `OPENAI_API_KEY` | `AI_LIVE_OPENAI` |
| **Anthropic Langsung** | `https://api.anthropic.com/v1/messages` | `ANTHROPIC_API_KEY` | `AI_LIVE_ANTHROPIC` |
| **Google Gemini Langsung** | `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` / `:streamGenerateContent?alt=sse` | `GEMINI_API_KEY` | `AI_LIVE_GEMINI` |
| **Demo / Mock** (Offline) | `local://mock-provider` | Tidak diperlukan | Selalu tersedia |

### Kapabilitas Adapter yang Diimplementasikan
- Autentikasi server-side (`Authorization: Bearer`, `x-api-key`, `x-goog-api-key`).
- Model Discovery read-only (`GET /models`) tanpa hardcoding daftar model atau tarif.
- Validasi Model ID (`INVALID_MODEL_ID`) & validasi Context Window (`CONTEXT_WINDOW_EXCEEDED`) sebelum panggilan jaringan.
- Streaming SSE per format resmi setiap provider + deteksi stream gagal (`502 STREAM_FAILED`).
- Timeout (`504 REQUEST_TIMEOUT`) & pembatalan via `AbortController` (`499 REQUEST_CANCELLED`).
- Retry terbatas (maks 2× backoff eksponensial) **hanya** untuk error transien `429`/`5xx`/jaringan; **tidak pernah** me-retry `401/403` (`PROVIDER_AUTH_FAILED`), `404` (`MODEL_NOT_FOUND`), `400/422` (`PRIVACY_POLICY_VIOLATION`), atau abort.
- Redaksi otomatis pola kunci API dari pesan error dan log.

---

## 3. Penegakan Anggaran Backend, Emergency Stop & Privasi OpenRouter ZDR

- **Emergency Stop (`POST /api/ai-agent/emergency-stop`)**: kill switch sisi server yang langsung memblokir seluruh permintaan `/api/ai-agent` dan `/api/ai-agent/test-connection` dengan `503 EMERGENCY_STOP_ACTIVE`.
- **Anggaran Backend & Reservasi Atomik Paralel**:
  - Menegakkan `maxCallsPerWorkflow` (`422 WORKFLOW_CALL_LIMIT_EXCEEDED`), `maxCostPerRequestUsd` (`402 REQUEST_COST_LIMIT_EXCEEDED`), serta batas `dailyUsd` & `monthlyUsd` (`402 SPEND_LIMIT_EXCEEDED`).
  - Reservasi anggaran in-flight dilakukan secara sinkron **sebelum** operasi `await` pertama, sehingga burst paralel (`Promise.all`) tidak dapat melewati batas harian/bulanan.
  - Memisahkan tegas **token & biaya aktual yang dilaporkan provider** (`actualInputTokens`, `actualOutputTokens`, `actualUsd`, `usageSource: 'provider_actual'`) dari **token estimasi lokal/demo**.
- **Privasi OpenRouter ZDR (Fail-Closed)**:
  - Mewajibkan `provider.zdr: true`, `provider.data_collection: "deny"`, allowlist (`provider.only`), dan memblokir fallback ke provider yang melanggar privasi (`422 PRIVACY_POLICY_VIOLATION`, `fallbackRefused: true`).
  - Memverifikasi kompatibilitas ZDR & allowlist upstream pada metadata model sebelum inference.
  - **Test Connection (`POST /api/ai-agent/test-connection`)**: mewajibkan `explicitConsent: true`, hanya memanggil endpoint katalog read-only `GET /models`, dan tidak pernah mengirim naskah asli (`realManuscriptSent: false`).

---

## 4. Gerbang Kesiapan Kanon (Canon Readiness Gate)

- Baseline production MCP terverifikasi saat ini: **`v1.18` · `228.938` kata · `550` kartu bab · Checkpoint `N001` · Progres `0/550`**.
- Sistem **tidak mengasumsikan** `v1.19 + TW-DEV-003` sudah terunggah ke production tanpa bukti terverifikasi.
- Fixture `FLKR v1.19-Mock` hanya diizinkan pada preview lokal (`sourceKind === 'local_fixture' && providerId === 'demo'`) dan **diblokir mutlak** pada lingkungan production (`sourceKind === 'cloud_kv'`), memicu `422 CANON_BLOCKED` dengan `demoStubRejectedInProduction: true`.

---

## 5. Kerangka Benchmark Model (12 Kriteria · Fixture Sintetis)

Modul `worker/ai-benchmark.js` dan endpoint `POST /api/ai-agent/benchmark` mengevaluasi 12 kriteria wajib pada fixture sintetis (`SYN-01`, `SYN-02`, `realManuscriptUsed: false`):
1. Kepatuhan Canon
2. Prosa Bahasa Indonesia
3. Disiplin POV
4. Batas FLKR
5. Kualitas Dialog
6. Kesinambungan
7. Kendali Diksi V9.M
8. Standar Adegan V9.N
9. 5 Gerbang V9.K
10. Kecepatan (ms)
11. Input/Output Token
12. Biaya Aktual (USD)

Status rekomendasi model terbaik dikunci pada `recommendedModel: null` (`BELUM_DITETAPKAN`) sampai pengujian live terukur dilakukan pada Tahap 5B.

---

## 6. Panduan Aktivasi OpenRouter via Cloudflare Secrets (KHUSUS TAHAP 5B — JANGAN JALANKAN SEKARANG)

> **PERINGATAN**: Langkah di bawah ini hanya boleh dijalankan pada **Tahap 5B** setelah pengarang memberikan persetujuan eksplisit untuk uji coba live berbiaya kecil. Tetap nonaktifkan Cloudflare automatic builds.

1. **Siapkan akun & batas kredit di OpenRouter**:
   - Aktifkan kebijakan Zero Data Retention (ZDR) di dashboard akun OpenRouter Anda.
   - Buat API key khusus dengan batas kredit kecil (misalnya $2–$5) untuk pengujian Tahap 5B.
2. **Simpan API key ke Cloudflare Secrets (server-side only)**:
   ```bash
   npx wrangler secret put OPENROUTER_API_KEY
   ```
   *(Jangan pernah menuliskan API key ke `.env`, `wrangler.jsonc`, `localStorage`, atau Git.)*
3. **Aktifkan feature flag OpenRouter secara eksplisit (hanya saat Tahap 5B disetujui)**:
   - Tambahkan variabel non-rahasia `AI_LIVE_OPENROUTER = "true"` pada environment preview/staging Cloudflare Worker (biarkan `AI_LIVE_OPENAI`, `AI_LIVE_ANTHROPIC`, dan `AI_LIVE_GEMINI` tetap `"false"`).
4. **Verifikasi Read-Only sebelum inference**:
   - Buka **AI Control Center → Provider & Model**.
   - Pastikan status `OPENROUTER_API_KEY` tampil tersamar (`••••••••`) dan `AI_LIVE_OPENROUTER` tampil `AKTIF`.
   - Centang persetujuan eksplisit lalu klik **Uji Koneksi** (hanya mengirim `GET /api/v1/models`, 0 byte naskah asli) dan **Temukan Model**.
5. **Atur batas keamanan sebelum benchmark live sintetis**:
   - Pilih profil **Hemat** (`$0.05/req`, `$1.00/hari`, maks `4` panggilan/workflow) dan pastikan tab **Privasi & OpenRouter** menampilkan `KEBIJAKAN PRIVASI ZDR: PATUH`.
   - Pastikan tombol **Emergency Stop** siap ditekan kapan saja.

---

## 7. Prosedur Rollback Cepat

- **Matikan semua AI seketika tanpa deploy ulang**: klik **Aktifkan Emergency Stop** di AI Control Center (atau `POST /api/ai-agent/emergency-stop` `{ "active": true }`).
- **Kembali ke checkpoint Tahap 4 (`ceb4893`)**:
  ```bash
  git checkout checkpoint-tw-ui-ai-001-phase4
  ```
- **Hapus secret Cloudflare bila diperlukan**:
  ```bash
  npx wrangler secret delete OPENROUTER_API_KEY
  ```
