# THE WORLD — Canon & Writing Studio (Edisi Konsolidasi 1.20)

Ruang kerja interaktif untuk mengelola, merapikan, dan menulis novel **The World** berlandaskan kanon aktif **Final Master Story Bible v1.20** (disahkan 28 November 2026, `TW-DEV-003`).

> **Catatan versi kanon:** Kanon aktif v1.20 tersimpan di Cloud KV (`theworld.my.id`). Berkas `data/bible.md` di repositori ini **sengaja dipertahankan pada v1.18** sebagai *fixture* uji (dipakai oleh audit integritas & `CANON_BLOCKED` di test suite) dan tidak boleh diganti tanpa memperbarui test terkait. Versi aplikasi: **v1.36.0**.

- **Domain Utama Cloud (Cloudflare Workers + KV):** https://theworld.my.id
- **Cermin Cloud (`workers.dev`):** https://the-world-studio.bagus06-bf.workers.dev
- **Repositori:** https://github.com/bagus06bf-dev/The-world

## Fitur Utama

1. **Dek Komando:** Ringkasan statistik kanon (v1.20: 232.355 kata, 10 Volume + Kendali Sumber, 1.248 bagian terstruktur, 550 kartu bab, 16 rangkaian utama) serta pencarian cepat global (**`Ctrl+K`**).
2. **Story Bible (Pembaca & Penyunting 3 Kolom):** Navigasi pohon hierarki `H1–H4`, filter tabel data besar, *pill link* rujukan silang interaktif (`V1.C.2`, `N063`, dst.), toggle log audit `TW-AUD`, edit isi/level/urutan bagian, serta inspektur rujukan keluar & *backlinks*.
3. **Perapian & Audit Struktur:** Pemeriksaan skor kesehatan struktur dokumen, daftar temuan hierarki kode/rujukan/kartu bab, aksi perapian satu klik (`H3 → H4/H5`, hapus heading kosong), dan ekspor Markdown bersih tanpa *escape* Google Docs.
4. **550 Kartu & Linimasa (`N001`–`N550`):** Tampilan **Grid Kartu**, **Tabel Padat**, **Kanban Progres**, dan **Linimasa Induk 2005–2026 (`V7`)**, lengkap dengan drawer detail & penyuntingan 10 bidang kartu bab.
5. **Ruang Tulis & Audit Editorial V9:** Kanvas penulisan dengan *autosave*, outline adegan otomatis, catatan serah terima antarbab (`V8.E.3`), *snapshot* naskah, metrik target kata (`V9.A.4`), *Co-Pilot* rujukan cepat, pemindai kendali diksi (`V9.M`), dan checklist **5 Gerbang Kelulusan (`V9.K`)**.

## Mode Cloud Sinkron (Cloudflare Workers + KV + Login Google & PIN Cadangan)

Di Cloudflare Workers (**https://theworld.my.id**, serta tautan cadangan `https://the-world-studio.bagus06-bf.workers.dev`), Story Bible, metadata ruang kerja, dan seluruh draf bab `N001`–`N550` tersinkron penuh di cloud menggunakan **Workers KV**:

- **Studio Privat (Wajib Login):** Pengguna yang belum login hanya melihat **Gerbang Masuk Studio** dan tidak dapat mengakses konten Story Bible, 550 kartu bab, ruang kerja, maupun draf naskah (`GET/PUT /api/bible`, `/data/bible.md`, `/api/workspace`, `/api/chapters/:id`, dan `/api/auth/owners` semuanya dilindungi autentikasi `401 Unauthorized`).
- **Autentikasi Google OAuth 2.0 + PKCE + OIDC (`GOOGLE_ALLOWED_EMAILS`):** Login diamankan menggunakan PKCE (`S256`), verifikasi klaim `id_token` + `nonce`, perbandingan email *case-insensitive*, proteksi CSRF (`Origin` / `Sec-Fetch-Site` + `X-Requested-With`), serta cookie sesi `__Host-tw_session` (`HttpOnly; Secure; SameSite=Lax`) yang di-hash SHA-256 di KV (`session:*`).
- **Kunci / PIN Penulis (Cadangan):** Kunci/PIN dengan PBKDF2-SHA256 (`100.000` iterasi + salt acak 16-byte di KV `auth:pin`) dan pembatasan percobaan gagal tetap tersedia sebagai akses cadangan.

### Cara Mengaktifkan Login Google & Automatic Deployment di Cloudflare Workers

1. Buka [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials), pastikan **OAuth Consent Screen** memiliki scope `openid`, `email`, `profile`, lalu pada **OAuth Client ID (Web application)** tambahkan **Authorized redirect URIs**:
   - `https://theworld.my.id/api/auth/google/callback`
   - `https://the-world-studio.bagus06-bf.workers.dev/api/auth/google/callback`
   - *(Opsional uji lokal)* `http://127.0.0.1:3456/api/auth/google/callback`
2. Pada **Cloudflare Dashboard → Workers & Pages → `the-world-studio` → Settings → Variables and Secrets**, tambahkan:
   - `GOOGLE_CLIENT_ID` — Client ID dari Google Cloud Console
   - `GOOGLE_CLIENT_SECRET` — Client Secret dari Google Cloud Console (tipe **Secret**)
   - `GOOGLE_ALLOWED_EMAILS` — daftar alamat Gmail penulis dipisahkan koma (perbandingan *case-insensitive*)
3. Aktifkan **Automatic Deployment** pada **Cloudflare Dashboard → Workers & Pages → `the-world-studio` → Settings → Build → Git Repository → Connect to Git**, pilih repositori `bagus06bf-dev/The-world`, branch produksi `main`, dan Deploy command `npx wrangler deploy` (`wrangler.jsonc` telah menyertakan `"keep_vars": true` sehingga Runtime Variables di Dashboard tidak tertimpa saat deploy).

## Remote MCP Server — Claude (Anthropic), ChatGPT & Google Gemini (`https://theworld.my.id/mcp`)

Worker `the-world-studio` menyediakan **Remote MCP Server** berbasis **Streamable HTTP** (`@modelcontextprotocol/server`) yang siap dihubungkan ke **Claude (Anthropic)**, **ChatGPT**, **Google Gemini**, maupun **MCP Inspector**:

- **MCP Endpoint (Streamable HTTP):** `https://theworld.my.id/mcp`
- **OAuth 2.1 Discovery Metadata:**
  - Protected Resource Metadata (RFC 9728): `https://theworld.my.id/.well-known/oauth-protected-resource/mcp`
  - Authorization Server Metadata (RFC 8414): `https://theworld.my.id/.well-known/oauth-authorization-server`
- **Menghubungkan ke Claude (Anthropic):**
  1. **Claude Web / Desktop / Mobile / Cowork (`claude.ai` → *Customize → Connectors → + Add → Add custom connector*):**
     - Masukkan URL MCP Server: `https://theworld.my.id/mcp`
     - Biarkan opsi OAuth client bawaan (**Use Claude's published identity** / **Register automatically** — otomatis memakai Dynamic Client Registration ke `/oauth/register`), atau pilih **Use your own OAuth client** dengan Client ID **`theworld-claude-mcp`** *(opsional kustom via `MCP_CLAUDE_CLIENT_ID` / secret `MCP_CLAUDE_CLIENT_SECRET`)*. Callback resmi `https://claude.ai/api/mcp/auth_callback` & `https://claude.com/api/mcp/auth_callback` telah diizinkan secara ketat.
  2. **Claude Code CLI:**
     ```bash
     claude mcp add --transport http the-world https://theworld.my.id/mcp
     ```
     Lalu jalankan `/mcp` di dalam sesi Claude Code untuk menyelesaikan login Google OAuth (`GOOGLE_ALLOWED_EMAILS`).
  3. **Anthropic Messages API MCP Connector (`mcp_servers`):** mendukung Bearer token `mcp:read` hasil otorisasi OAuth 2.1 (`POST /oauth/token`).
- **Keamanan Autentikasi OAuth 2.1:**
  - Mendukung **Dynamic Client Registration (RFC 7591)** di `POST /oauth/register`, **Static OAuth Clients** terpisah untuk Gemini (`theworld-gemini-mcp`, `MCP_GEMINI_CLIENT_ID`/`_SECRET`) dan Claude (`theworld-claude-mcp`, `MCP_CLAUDE_CLIENT_ID`/`_SECRET`), serta dukungan opt-in **Client ID Metadata Documents / CIMD** (`MCP_CIMD_ENABLED=1`). OAuth Client Google Login website (`GOOGLE_CLIENT_ID`) ditolak secara eksplisit bila dipakai langsung sebagai client MCP.
  - Wajib **PKCE `S256`**, RFC 9207 (`iss`), memvalidasi daftar callback resmi Gemini (`oauth-redirect*.googleusercontent.com`, `gemini.google.com`, `vertexaisearch.cloud.google.com`), ChatGPT (`chatgpt.com/connector_platform_oauth_redirect`, `/connector/oauth/*`, `platform.openai.com/apps-manage/oauth`), Claude (`claude.ai/api/mcp/auth_callback`, `claude.com/api/mcp/auth_callback`), dan loopback RFC 8252 (`localhost` / `127.0.0.1` / `[::1]` untuk Claude Code & MCP Inspector), mengizinkan CORS origin resmi (`claude.ai`, `claude.com`, `platform.claude.com`, `console.anthropic.com`, `chatgpt.com`, `platform.openai.com`, `gemini.google.com`), memverifikasi identitas melalui Google OAuth, dan membatasi akses berdasarkan `GOOGLE_ALLOWED_EMAILS` (*case-insensitive*).
- **10 MCP Tools Tahap Pertama (100% Read-Only — `mcp:read`):**
  1. `get_project_status` — Status proyek, statistik Story Bible aktif (v1.20), skor kesehatan struktur, dan progres 550 bab.
  2. `list_story_bible_volumes` — Daftar 10 Volume Story Bible + Kendali Sumber beserta cakupan dan sub-bagiannya.
  3. `read_story_bible_volume` — Membaca isi kanon Volume (`0`–`10`) atau sub-bagian spesifik (misal `V1.D`, `V5.C`).
  4. `search_canon` — Pencarian global lintas bagian, paragraf, 550 kartu bab, dan linimasa 2005–2026.
  5. `get_chapter_outline` — Outline 10 bidang kanon bab (`N001`–`N550`) atau daftar 16 rangkaian utama (`V8.B.1`–`V8.B.16`).
  6. `list_chapter_cards` — Filter & paginasi 550 kartu bab berdasarkan arc, tahun, status naskah, rentang bab, atau kata kunci.
  7. `read_chapter` — Membaca draf naskah bab aktual di Cloud KV, metrik kata, adegan, catatan serah terima (`V8.E.3`), dan checklist gerbang.
  8. `get_editorial_guidelines` — Pedoman gaya prosa Volume 9, 5 Gerbang Kelulusan (`V9.K`), Kendali Diksi (`V9.M`), dan Kehidupan Adegan (`V9.N`).
  9. `get_audit_results` — Hasil audit struktur Story Bible dan audit diksi/target kata naskah bab.
  10. `get_project_checkpoint` — Posisi kerja terkini penulis, bab aktif, sambungan bab sebelum/berikutnya, dan rujukan tersemat.

## Menjalankan Secara Lokal (Mode Simpan ke Disk)

Saat dibuka sebagai situs statis tanpa backend (GitHub Pages sudah tidak aktif), seluruh suntingan Story Bible dan draf bab otomatis tersimpan di browser Anda (`IndexedDB` & `localStorage`) serta dapat diekspor ke berkas `.md` kapan saja.

Untuk menyimpan perubahan langsung ke berkas lokal (`data/bible.md`, `data/workspace.json`, `data/chapters/`), jalankan server Node.js bawaan tanpa instalasi dependensi tambahan:

```bash
node server.js
```

Lalu buka `http://127.0.0.1:3456` di browser. Untuk menguji login Google secara lokal, tambahkan environment variable `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, dan opsional `GOOGLE_ALLOWED_EMAILS` + `REQUIRE_AUTH=true` saat menjalankan `node server.js`.

## Pengujian & CI

```bash
npm ci
npm run lint       # cek sintaks + sinkronisasi aset publik & label versi (package.json ↔ frontend ↔ backend ↔ wrangler)
npm run test:all   # seluruh test suite (tests/*.test.mjs), dijalankan berurutan
```

Test berbasis browser memakai Chromium via `playwright-core`; set `CHROME_BIN` bila Chromium tidak berada di lokasi bawaan.

GitHub Actions (`.github/workflows/ci.yml`) menjalankan `lint`, `build`, dan `test:all` pada setiap push ke `main` dan setiap pull request.
