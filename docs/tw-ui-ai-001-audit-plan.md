# TW-UI-AI-001 — Pre-Implementation Audit & Implementation Plan

> Dokumen ini menyimpan rencana awal. Baseline terbaru, status canon yang terbaca, hasil tes dan prosedur rollback tercatat di [verifikasi Tahap 0 dan 1](tw-ui-ai-001-verification.md).

**Proyek:** THE WORLD — Next Generation Canon & AI Writing Studio  
**Domain Production:** `https://theworld.my.id`  
**Repositori Referensi:** `https://github.com/bagus06bf-dev/The-world`  
**Branch Pengembangan:** `feat/tw-ui-ai-001-phase1` (terpisah dari `main`)  
**Status Saat Ini:** Tahap 0 (Audit & Rencana) & Tahap 1 (Design System, Responsive Layout, Floating Radial Menu, Navigasi Desktop, Dek Komando Dinamis)

---

## 1. Audit Struktur & Baseline Existing (Tahap 0)

### 1.1 Arsitektur & Infrastruktur
- **Frontend:** Vanilla JS tanpa build bundler (`index.html`, `css/styles.css`, `js/parser.js`, `js/storage.js`, `js/bible-view.js`, `js/cards-view.js`, `js/writer-view.js`, `js/app.js`).
- **Edge Production (Cloudflare Workers):** `worker/worker.js`, `worker/oauth.js`, `worker/auth-store.js`, `worker/mcp-tools.js`, konfigurasi `wrangler.jsonc`.
  - **Cloudflare KV:** binding `TW_KV` (`bible:main`, `meta:bible`, `workspace:main`, `chapter:Nxxx`, `auth:pin`, `auth:google_owners`).
  - **Cloudflare D1:** binding `AUTH_DB` dengan migrasi `migrations/auth/0001_records.sql` khusus autentikasi, OAuth state, session, dan token MCP.
  - **Keamanan & OAuth:** Google Login (OIDC + PKCE S256), OAuth 2.1 + PKCE + DCR (`/oauth/register`, `/oauth/authorize`, `/oauth/consent`, `/oauth/token`, `/oauth/revoke`), session binding (`__Host-tw_session`), CSRF check (`Origin` / `Sec-Fetch-Site` + `X-Requested-With: TWStudio`), whitelist `GOOGLE_ALLOWED_EMAILS`, CSP ketat pada HTML (`script-src 'self'`).
  - **Remote MCP Server (`/mcp`):** `@modelcontextprotocol/server@2.4.0` + `zod@^4.2.0`, Streamable HTTP, 10 tools 100% read-only (`mcp:read`) untuk integrasi ChatGPT & Google Gemini.
- **Server Pengembangan Lokal / Preview:** `server.js` (Node.js HTTP built-in pada `0.0.0.0:3000`, mode disk lokal terhadap `data/bible.md`, `data/workspace.json`, `data/chapters/`).
- **Baseline Pengujian:** `npm test` (`tests/oauth.test.mjs`) lulus **8/8** test OAuth 2.1, DCR, PKCE, session, revocation, diagnostics, dan ChatGPT/Gemini MCP.

### 1.2 Temuan Git, Versi Canon & TW-MCP-AUD-001
1. **Lingkungan Git Workspace:** Snapshot impor AI Studio awal tidak menyertakan folder `.git` ataupun remote PR GitHub. Baseline awal dikunci sebagai branch `main` lokal, dan pengembangan Tahap 0–1 dikerjakan di branch terpisah `feat/tw-ui-ai-001-phase1` tanpa mengubah `main`.
2. **Versi Canon Aktual vs Hardcode UI:**
   - Berkas lokal `data/bible.md` saat ini memuat header `## Edisi Konsolidasi 1.18 · KANON AKTIF` (`228.938` kata, `10` Volume + Kendali Sumber, `1.244` bagian H1–H4, `550` kartu bab `N001`–`N550`, `16` rangkaian `V8.B`).
   - Sebelumnya `index.html` dan `js/app.js` meng-hardcode string `v1.18` (judul halaman, lencana kanon, dan nama file ekspor).
   - **Tindakan Korektif (Tahap 1):** Seluruh versi canon, status, dan progres dibaca secara **dinamis** dari dokumen aktif melalui `TWStudioMeta` (`js/studio-meta.js`). Dengan demikian, ketika Story Bible `v1.19` beserta pembaruan `TW-DEV-003` pada V1 & V4 dimuat dari `TW_KV` atau diimpor, UI otomatis menampilkan versi aktual tanpa menimpa data canon apa pun.
   - Dek Komando secara eksplisit membedakan **Data Aktual**, **Mode Disk Lokal / Belum Sinkron Cloud KV**, dan **AI Provider `NOT CONFIGURED`** (tidak berpura-pura AI aktif atau v1.19 sudah tersinkron di snapshot lokal).
3. **Temuan Struktur Canon (`TW-MCP-AUD-001` baseline pada `data/bible.md`):**
   - Total `24` temuan `info` (0 error, 0 warn): `20` `hierarki-kode`, `1` `bagian-kosong` (`v4-b-2-a`), dan `3` `rujukan-putus`.
   - Resolver referensi tingkat volume, rentang sub-bagian, dan dangling references (`TW-MCP-AUD-001`) dijadwalkan lengkap pada **Tahap 4** (bersama Knowledge Engine bersama antara website & MCP) agar tidak mengubah kontrak `TWParser` atau data canon secara sepihak pada Tahap 1.

---

## 2. Rencana Implementasi Bertahap (Tahap 0 – Tahap 7)

| Tahap | Cakupan Utama | Status |
|---|---|---|
| **Tahap 0** | Audit struktur, baseline test, pemetaan `TW-MCP-AUD-001`, branch terpisah & rencana rollback | Selesai |
| **Tahap 1** | Design System Cyber-Glassmorphism, 3 tema (Cyber HUD, Dark Focus, Light Paper), pengaturan font UI & naskah terpisah, viewport `100dvh` + `safe-area` + `VisualViewport`, **Floating Radial Menu** (180° arc trigonometri + fallback bar bawah), sidebar desktop collapsible, **Dek Komando dinamis** | Diimplementasikan pada branch ini |
| **Tahap 2** | Peningkatan Ruang Tulis profesional: optimistic concurrency (`revisionId`), diff viewer sebelum/sesudah, version history & undo/redo, pengaturan line-spacing & lebar baca, pencarian teks naskah | Menunggu Tahap 1 disetujui |
| **Tahap 3** | Panel AI Agent (mobile slide-up bottom sheet 3 snap + desktop collapsible side panel) dalam **Demo Mode** berlabel jelas + 11 Quick Actions & preview usulan (Accept/Reject/Copy/Revise) | Menunggu Tahap 2 |
| **Tahap 4** | AI Knowledge Engine terstruktur, perbaikan resolver `TW-MCP-AUD-001`, Context Builder (12 elemen canon + `CANON BLOCKED`), orkestrasi 5 peran agent, endpoint `/api/ai-agent` terintegrasi Worker dengan proteksi CSRF/rate-limit/budget guard | Menunggu Tahap 3 |
| **Tahap 5** | Integrasi Provider Adapter nyata (OpenAI / Gemini API via Cloudflare Secrets) setelah persetujuan eksplisit pengarang mengenai API & biaya | Menunggu persetujuan pengarang |
| **Tahap 6** | Audit keamanan penuh, audit perlindungan canon, regresi 10 MCP tools (ChatGPT & Gemini), pengujian lintas viewport & E2E | Menunggu Tahap 5 |
| **Tahap 7** | Preview deployment Cloudflare Workers & persetujuan pengarang sebelum merge ke `main` / production | Menunggu persetujuan pengarang |

---

## 3. Daftar File Diubah / Ditambahkan (Tahap 0 & Tahap 1)

- `docs/tw-ui-ai-001-audit-plan.md` *(baru)* — Dokumen audit Tahap 0, arsitektur, matriks pengujian, risiko & rollback.
- `js/studio-meta.js` *(baru)* — Modul murni (Browser + Node CommonJS) untuk parsing dinamis versi canon, normalisasi 3 tema, preferensi font UI/naskah, kalkulasi trigonometri 180° Floating Radial Menu, dan agregasi telemetri Dek Komando.
- `js/radial-nav.js` *(baru)* — Komponen Floating Radial Menu mobile (trigger ≥ 44×44px, pindah sisi kanan/kiri, 5 item warna & ikon SVG khusus, backdrop, keyboard & ARIA, `prefers-reduced-motion`, fallback bar bawah alternatif, serta deteksi `VisualViewport` keyboard).
- `css/styles.css` *(diperbarui)* — Sistem desain Cyber-Glassmorphism (`#07090E`, `#0B0F19`, `rgba(15, 23, 42, 0.65)`, `blur(14px)` + fallback performa rendah), 3 tema (`cyber-hud`, `dark-focus`, `light-paper`), variabel font UI vs font naskah terpisah, layout `100dvh` & safe-area, gaya Floating Radial Menu & mobile responsiveness (`320px`–`1440px+`).
- `index.html` *(diperbarui)* — Menghapus hardcode `v1.18`, menambahkan tombol Pengaturan Tampilan (tema, font UI/naskah, navigasi mobile, mode ringan), mount point Floating Radial Menu & bar navigasi alternatif, serta memuat `js/studio-meta.js` dan `js/radial-nav.js`.
- `js/storage.js` *(diperbarui)* — Menambahkan sinkronisasi preferensi tampilan lokal (`localStorage` fallback aman untuk tema/font/navigasi) & pembacaan status metadata server non-sensitif (`appVersion`, `mcpEnabled`, `aiProviderStatus`).
- `js/app.js` *(diperbarui)* — Integrasi 3 tema, font UI terpisah, panel Pengaturan Tampilan, Dek Komando dinamis tanpa hardcode `v1.18`, ekspor nama file dinamis sesuai versi canon aktual, dan sinkronisasi status aktif ke sidebar desktop & radial menu mobile.
- `js/writer-view.js` *(diperbarui minimal)* — Sinkronisasi font naskah (`serif` / `sans` / `mono`) dengan preferensi terpisah tanpa mengubah format ekspor naskah.
- `server.js` & `worker/worker.js` *(diperbarui minimal)* — Mendaftarkan `js/studio-meta.js` dan `js/radial-nav.js` pada allowlist aset statis (`STATIC_FILES` / `STATIC_ASSETS`) serta melengkapi payload non-sensitif `/api/status` (`appVersion`, `mcpEnabled`, `mcpToolsCount`, `aiProviderStatus`) tanpa mengubah autentikasi, OAuth 2.1, KV, D1, maupun `/mcp`.
- `package.json` *(diperbarui minimal)* — Memperbarui script `build`/`lint` untuk memverifikasi seluruh file JS termasuk modul baru dan menambahkan script `test:ui`.
- `tests/phase1-ui.test.mjs` *(baru)* — Unit test `node:test` untuk trigonometri radial menu, clamping viewport `320–430px`, deteksi versi canon dinamis (`v1.18` / `v1.19`), normalisasi 3 tema, dan telemetri Dek Komando.

---

## 4. Matriks Pengujian & Kriteria Penerimaan (Tahap 1)

| Area Pengujian | Metode | Target Verifikasi |
|---|---|---|
| Trigonometri Radial Menu & Clamping Viewport | Unit test `tests/phase1-ui.test.mjs` | 5 item tersebar tepat pada arc 180° ke arah dalam (sisi kanan & kiri), bebas keluar batas pada 320/360/390/430px, delay 0 saat `reducedMotion` |
| Versi Canon Dinamis & Tema | Unit test `tests/phase1-ui.test.mjs` | Mendeteksi `v1.18`, `v1.19`, atau fallback `Belum Tersedia`; normalisasi `dark→cyber-hud`, `light→light-paper`, `dark-focus` |
| Regresi OAuth 2.1 & MCP | `npm test` (`tests/oauth.test.mjs`) | 8/8 lulus tanpa perubahan pada alur auth, D1, KV, maupun 10 MCP tools |
| Visual & Interaksi Desktop (1440×900) | `playwright-cli` | Cyber HUD, Dark Focus, Light Paper; Dek Komando dinamis; sidebar collapsible; 0 error konsol |
| Visual & Interaksi Mobile (320, 360, 390, 430px) | `playwright-cli` | Trigger radial ≥ 44×44px, buka arc 5 item, pindah kanan/kiri, navigasi antar-tampilan, toggle bar bawah alternatif, 0 horizontal overflow |
| Keyboard Virtual & Safe Area | CSS `100dvh` + `VisualViewport` + audit DOM | `body.keyboard-open` menyembunyikan radial trigger dan menjaga editor/modal tidak terpotong |
| Safari iOS & Chrome Android | Keterbatasan lingkungan | Kontainer pengujian hanya menyediakan Headless Chromium Linux; pengujian langsung perangkat fisik Chrome Android & Safari iOS perlu verifikasi lanjutan oleh pengarang saat preview deployment |

---

## 5. Daftar Risiko & Mitigasi

1. **Performa `backdrop-filter: blur(14px)` di ponsel kelas bawah:** Dimitagasi dengan `@supports not (backdrop-filter: blur(1px))` dan toggle eksplisit **Mode Ringan (Tanpa Blur)** di Pengaturan Tampilan.
2. **Konflik sinkronisasi canon `v1.18` (lokal) vs `v1.19 + TW-DEV-003` (production KV/Notion):** Dimitagasi dengan tidak menyentuh `data/bible.md`, menampilkan versi aktual secara dinamis, dan memberi indikator jelas apabila sumber lokal belum tersinkron dengan Cloud KV.
3. **Keterbatasan CSP production (`script-src 'self'`):** Seluruh logika UI ditulis di berkas JS eksternal tanpa inline script agar tetap patuh penuh terhadap `HTML_CSP` di `worker/worker.js`.
4. **Biaya Tambahan:** **Rp 0 / $0** pada Tahap 0–1 (tetap 100% di tier Cloudflare Free; belum ada integrasi provider AI berbayar).

---

## 6. Prosedur Rollback

Karena pengembangan dilakukan pada branch terpisah `feat/tw-ui-ai-001-phase1` dengan commit per tahap:

1. **Rollback penuh ke baseline sebelum TW-UI-AI-001:**
   ```bash
   git checkout main
   ```
2. **Rollback hanya Tahap 1 (mempertahankan dokumen audit Tahap 0):**
   ```bash
   git revert <commit-sha-tahap-1>
   ```
3. **Production safety:** Belum ada perubahan yang di-merge ke `main`, belum ada `wrangler deploy`, dan tidak ada mutasi pada `TW_KV` atau `AUTH_DB`.
