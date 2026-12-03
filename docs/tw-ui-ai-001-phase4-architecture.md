# TW-UI-AI-001 — Tahap 4: Arsitektur Canon Knowledge Engine & Multi-Provider Foundation

**Proyek**: THE WORLD — Canon & Writing Studio (`https://theworld.my.id`)  
**Branch Pengembangan**: `feat/tw-ui-ai-001-phase1`  
**Status**: Implementasi Lingkungan Pengembangan (Tahap 4 — Mock/Demo Only, Belum Disetujui untuk Deployment Produksi)  
**Baseline Checkpoint Sebelumnya**: `checkpoint-tw-ui-ai-001-phase3` (`f96e0b8`), `checkpoint-tw-ui-ai-001-phase2` (`9389894`), `checkpoint-tw-ui-ai-001-phase1` (`a5a2c8d`).

---

## 1. AI Knowledge Engine (`worker/canon-knowledge-engine.js`)

Seluruh 9 modul Knowledge Engine bekerja langsung di atas sumber data internal yang sama dengan 10 MCP tools existing (`TW_KV` pada Cloudflare Workers atau `data/bible.md` + `data/chapters/*.json` pada server lokal) tanpa menduplikasi database kanon:

1. **Canon Version Validator (`validateCanonVersion`)** — Membaca versi kanon dinamis dari header/metadata Story Bible, menghasilkan `canonRevisionId` deterministik, memisahkan `local_fixture` (`v1.18`) dari `cloud_kv` produksi (`v1.19 + TW-DEV-003`), serta menolak permintaan dengan `409 CANON_VERSION_MISMATCH` atau `CANON_REVISION_MISMATCH` jika tidak cocok.
2. **Reference Resolver (`resolveSingleCanonRef`, `resolveCanonReferencesInText`)** — Memperbaiki temuan `TW-MCP-AUD-001`:
   - Resolver tingkat volume (`V1`, `V4`, `V10`).
   - Resolver rentang huruf (`V9.D–F` → `V9.D`, `V9.E`, `V9.F`) dan rentang sub-nomor (`V1.C.2–C.4`).
   - Pelaporan eksplisit untuk rujukan putus (`V1.H`, `V8.J`, `V9.O`) tanpa fallback diam-diam ke induk volume.
3. **FLKR Context Loader (`loadFlkrContext`)** — Memuat `V1.H` (FLKR) sebagai konteks **wajib**. Jika `V1.H` hilang (seperti pada fixture lokal `v1.18`), sistem mengembalikan status `MISSING` yang memicu **`CANON_BLOCKED`**. Khusus **Demo Mode** lokal dengan saklar eksplisit `useDemoV119Fixture: true`, tersedia fixture uji `DEMO_MOCK_FLKR_V1H_TEXT` agar pengarang dapat menguji alur penuh tanpa memodifikasi `data/bible.md`. Provider live tidak pernah diizinkan memakai stub ini.
4. **Chapter Context Loader (`loadChapterContext`)** — Memuat kartu bab aktif (`N001–N550`), draf naskah aktif, catatan pengarang, naskah & catatan serah terima bab `N-1`, jangkar bab `N+1`, serta respons eksplisit `manuscriptStatus: "BELUM_TERSEDIA"` bila bab belum memiliki naskah.
5. **Timeline Validator (`validateTimelineContext`)** — Memuat penanda linimasa `V7`, batas informasi sesuai tanggal adegan, dan penanda linimasa pada kartu bab.
6. **Editorial Rules Loader (`loadEditorialRules`)** — Memuat pedoman `V9` (gaya prosa `V9.B`, dialog `V9.C`/`V9.I`, POV `V9.D`, 5 Gerbang Editorial `V9.K`, kendali diksi `V9.M`) dan keputusan pengarang terbaru dari `V10.M`.
7. **Canon Retriever (`retrieveCanonBlocks`)** — Mengambil 11 lapisan konteks yang dibutuhkan dan memisahkan blok **wajib (`mandatory`)** vs **tambahan (`supplemental`)** berdasarkan rujukan kartu bab dan volume pemilik fakta.
8. **Context Budget Manager (`applyContextBudget`)** — Memotong blok **tambahan** terlebih dahulu bila melampaui `maxInputTokens`. **Aturan keras**: blok kanon wajib TIDAK PERNAH dipotong atau dibuang demi mengejar batas token; jika konteks wajib melebihi anggaran, sistem langsung berhenti dengan **`CANON_BLOCKED` (`MANDATORY_CONTEXT_EXCEEDS_BUDGET`)**.
9. **Context Builder (`buildCanonContextPackage`)** — Merangkai paket konteks minimalisasi (rata-rata >90% lebih ringkas dibanding mengirim Story Bible utuh) beserta daftar sumber kanon wajib/tambahan yang dikirim.

---

## 2. Audit Integritas Kanon & Penjelasan 24 Temuan Struktur (`TW-MCP-AUD-001`)

Audit otomatis pada fixture lokal `data/bible.md` (`v1.18`, 0 error, 0 warn, 24 info, skor kesehatan 94%) mengidentifikasi tiga kelompok temuan tanpa mengubah substansi kanon sedikit pun:

| Jenis Temuan | Jumlah | Penjelasan Teknis |
|---|---:|---|
| `hierarki-kode` | 20 | Heading sub-kode pada `V4` (`B.2.a`, `B.2.a.1`) dan `V5` (sub-kode `D/B/C` serta 7 `Lampiran` di bawah `V5.H.1`) memakai H3/H4 sementara kedalaman kode semestinya H4/H5. Berstatus `info` dan tidak merusak substansi kanon. |
| `bagian-kosong` | 1 | `v4-b-2-a` terbaca kosong karena sub-bagian `B.2.a.1` di bawahnya juga menggunakan H3 (saudara kandung), bukan H4 (anak). |
| `rujukan-putus` | 3 | `V1.H`, `V8.J`, dan `V9.O` dirujuk oleh entri `TW-DEV-002` di `V10.M` untuk fitur FLKR & protokol `v1.19`, sedangkan fixture lokal `data/bible.md` masih `v1.18`. |

**Verifikasi Rekonsiliasi `v1.19 + TW-DEV-003`**: Fixture lokal (`v1.18`) secara eksplisit ditandai `reconciliationRequired: true` dan tidak pernah dianggap sebagai kanon produksi terbaru. `worker/mcp-tools.js` juga ditingkatkan dengan resolver volume/rentang, versi kanon dinamis, dan status `manuscriptStatus: "BELUM_TERSEDIA"` sambil menjaga seluruh 10 MCP tools tetap **strictly read-only**.

---

## 3. Orkestrasi 5 Agent Logis & 9 Workflow (`worker/ai-orchestrator.js`)

| Workflow ID | Nama Workflow | Multi-Tahap | Urutan Agent | Menghasilkan Usulan Teks |
|---|---|---|---|---|
| `new_chapter` | Penulisan Bab Baru | Ya (4 tahap) | `director` → `guardian` → `author` → `auditor` | Ya |
| `continue_paragraph` | Melanjutkan Paragraf | Ya (2 tahap) | `author` → `guardian` | Ya |
| `edit_dialogue` | Penyuntingan Dialog | Tunggal | `editor` | Ya |
| `substantive_revision` | Revisi Substantif | Ya (3 tahap) | `director` → `editor` → `guardian` | Ya |
| `audit_canon` | Audit Canon | Tunggal | `guardian` | Tidak (Laporan Audit) |
| `audit_pov` | Audit POV | Tunggal | `guardian` | Tidak (Laporan Audit) |
| `audit_flkr` | Audit FLKR V1.H | Tunggal | `guardian` | Tidak (Laporan Audit) |
| `audit_continuity` | Audit Kesinambungan | Tunggal | `auditor` | Tidak (Laporan Audit) |
| `audit_v9k` | Audit 5 Gerbang V9.K | Tunggal | `auditor` | Tidak (Laporan Audit) |

---

## 4. Multi-Provider Adapter, Privasi OpenRouter & AI Control Center

- **5 Adapter Modular** (`worker/ai-providers.js`): `openrouter` (utama direncanakan untuk Tahap 5), `openai`, `anthropic`, `gemini`, dan `demo` (aktif pada Tahap 4). `PHASE4_LIVE_INFERENCE_ENABLED = false` memastikan **nol panggilan API berbayar** pada Tahap 4.
- **Konfigurasi Dinamis**: Tidak ada Model ID yang di-hardcode ataupun harga yang dikarang. Pengarang mengatur profil (`hemat`, `seimbang`, `premium`, `custom`), slug model per agent, context window, batas input/output token, tarif resmi opsional, serta batas pengeluaran harian & bulanan melalui **AI Control Center** (`js/ai-control-center.js`).
- **Format Routing OpenRouter Terverifikasi**:
  ```json
  {
    "provider": {
      "zdr": true,
      "data_collection": "deny",
      "only": ["anthropic", "openai", "google-vertex"],
      "allow_fallbacks": false
    }
  }
  ```
- **Kebijakan Fail-Closed**: Pelanggaran `zdr !== true`, `data_collection !== "deny"`, upstream di luar allowlist, atau `allow_fallbacks: true` tanpa penguncian ZDR langsung ditolak dengan `422 PRIVACY_POLICY_VIOLATION` (`fallbackRefused: true`).
- **Keamanan Kunci API**: Kunci API hanya dibaca dari `Cloudflare Secrets` di sisi server (`.env.example` hanya berisi placeholder kosong). Tidak pernah ada kunci di frontend, `localStorage`, GitHub, log, atau respons API.

---

## 5. Kontrak Backend `/api/ai-agent` & Kontrol Output

Endpoint tersedia pada `worker/worker.js` (Cloudflare Workers) dan `server.js` (pengembangan lokal) dengan autentikasi sesi & validasi CSRF (`X-Requested-With: TWStudio`) yang sudah ada:

- `POST /api/ai-agent` — Menjalankan orkestrasi agent. Server **mengabaikan** field `canonContext`/`storyBible` dari browser, mengambil kanon mandiri, menjalankan pemindaian prompt injection (`PI-01`–`PI-05`) dengan isolasi tag `<UNTRUSTED_MANUSCRIPT_DATA trust="untrusted_data_only">`, rate limiting, request deduplication, timeout/cancellation, dan validasi optimistic concurrency (`expectedRevisionId` → `409 REVISION_CONFLICT`).
- `GET / PUT /api/ai-agent/config` — Membaca & menyimpan konfigurasi AI Control Center pada workspace (`ws.aiConfig`).
- `GET /api/ai-agent/history` — Riwayat aktivitas & metrik token/biaya sesi.
- `GET /api/ai-agent/audit-report` — Laporan versi kanon, status rekonsiliasi `v1.19 + TW-DEV-003`, dan rincian 24 temuan struktur.

Seluruh hasil AI selalu bertanda `proposalOnly: true`, `autoSaved: false`, `canonMutated: false`. Pada UI Ruang Tulis (`js/ai-agent-panel.js`), menekan **Terima Usulan** melakukan verifikasi fingerprint naskah lokal dan memblokir penerapan dengan peringatan **`KONFLIK REVISI`** apabila pengarang telah menyunting bab sejak permintaan dibuat.

---

## 6. Prosedur Rollback

Tahap 4 tidak mengubah skema `AUTH_DB`, tidak menyentuh `TW_KV` produksi, tidak memodifikasi `data/bible.md`, dan tidak mem-publish ke `main` atau Cloudflare.

1. **Kembali ke checkpoint Tahap 3 (`f96e0b8`)**:
   ```bash
   git checkout feat/tw-ui-ai-001-phase1
   git reset --hard checkpoint-tw-ui-ai-001-phase3
   ```
2. **Atau kembali penuh ke baseline produksi (`main`)**:
   ```bash
   git checkout main
   ```
3. **Verifikasi integritas pasca-rollback**:
   ```bash
   npm run lint && npm test
   ```
