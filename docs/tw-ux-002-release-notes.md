# TW-UX-002 — Release Notes: Personalization & Modern Editorial Workspace

**Release ID:** `TW-UX-002` (UI/UX Layer on `the-world-studio` `v1.20.0` / `v1.26-phase5a-hardening`)  
**Target Domain:** `https://theworld.my.id`  
**Branch:** `feature/tw-ux-002-personalization` (branched from `51e6cc4`, reconciled cleanly onto `origin/main` `8e08334`)  
**Status:** Integrated & Verified for Push/Merge on `main` (Cloudflare production deploy awaits explicit Project Owner approval)  

---

## 1. Ringkasan Transformasi Utama

Transformasi **Modern Editorial Workspace** (terinspirasi Craft, Linear, iA Writer, dan Ulysses) mengubah The World Studio dari tampilan HUD telemetri menjadi ruang kerja penulisan novel yang tenang, nyaman dibaca dalam sesi panjang, mengutamakan naskah (*manuscript-first*), adaptif di mobile maupun desktop, serta dapat dipersonalisasi sepenuhnya tanpa mengunci satu tema permanen.

### 1.1 Sistem Desain & Token Terpusat ([`css/styles.css`](file:///home/antigravity/bagus06bf-dev/The-world/css/styles.css), [`js/studio-meta.js`](file:///home/antigravity/bagus06bf-dev/The-world/js/studio-meta.js))
- Token CSS Custom Properties terpusat untuk seluruh halaman: palet warna (`--bg-app`, `--bg-surface`, `--bg-card`, `--bg-elevated`, `--text-primary`, `--text-secondary`, `--text-muted`, `--accent-primary`), warna semantik (`--semantic-success`, `--semantic-warning`, `--semantic-danger`, `--semantic-info`), tipografi (`--font-ui`, `--font-manuscript`, `--manuscript-*`), skala antarmuka (`--ui-scale`), kepadatan jarak (`data-density="compact|comfortable|spacious"`), elevasi, radius, dan motion.
- Status non-warna: penandaan progres bab dan status editorial memakai simbol bentuk khusus (`○`, `◐`, `◑`, `◈`, `●`) selain pembeda warna, serta indikator rasio kontras WCAG AA otomatis pada Custom Theme Editor.
- Ikon favicon SVG inline (`data:image/svg+xml`) ditambahkan di [`index.html`](file:///home/antigravity/bagus06bf-dev/The-world/index.html) tanpa menambah aset luar allowlist.

### 1.2 Menu Profil & Pusat Pengaturan 10 Kategori (`#view-settings`, [`js/app.js`](file:///home/antigravity/bagus06bf-dev/The-world/js/app.js))
Dapat diakses langsung dari menu profil di bilah atas (`#btn-profile-menu`) maupun pintasan bilah sisi kiri:
- **A. Profil:** Unggah & komprensi gambar profil (Canvas WebP/JPEG `160x160`), 4 preset SVG lokal, opsi foto Google yang sedang aktif, nama tampilan, bio penulis, serta info sesi/akun aktif (*read-only*).
- **B. Bahasa:** Bahasa Indonesia sebagai default (`id`), pilihan English (`en`), registry lokalisasi yang dapat diperluas (`TWStudioMeta.registerLocale()`), serta pemisahan penuh antara bahasa antarmuka (`uiLanguage`) dan bahasa naskah (`manuscriptLanguage`).
- **C. Tampilan & Tema:** `Light Mode`, `Dark Mode`, dan `System Mode` (`prefers-color-scheme` live listener); **6 preset editorial Light & Dark seimbang** (**Ivory**, **Midnight**, **Graphite**, **Ocean**, **Forest**, **Lavender**); **Editor Tema Kustom** (warna aksen, latar, permukaan, teks, dan border dengan pewarisan palet aktif + pembacaan kontras WCAG); Pratinjau Langsung; dan tombol Reset ke Default.
- **D. Tipografi:** Pemisahan **Font Antarmuka** vs **Font Naskah** lengkap dengan fallback aman offline (`Plus Jakarta Sans`, `Inter`, `Literata`, `Newsreader`, `JetBrains Mono`, system serif/sans), plus slider ukuran huruf (`14–26px`), tinggi baris (`1.4–2.25`), jarak paragraf, spasi huruf, dan lebar kolom naskah (`580–960px`).
- **E. Preferensi Menulis:** Focus Mode, Distraction-Free, perataan teks (`left`/`justify`), indentasi paragraf (`none`/`subtle`/`classic`), visibilitas toolbar format (`contextual`/`always`/`hidden`), visibilitas Outline & Co-Pilot, target kata, spellcheck, serta bantalan mengetik (*typewriter padding*).
- **F. Tata Letak:** 3 mode kepadatan (`compact`, `comfortable`, `spacious`), collapsible sidebar, pilihan navigasi mobile (`radial` vs bilah bawah), dock kiri/kanan, penyembunyian radial di Zen/Focus mode, toolbar kontekstual, filter lipat, AI on-demand, dan reduced glass.
- **G. Aksesibilitas:** High Contrast Mode, Reduced Motion, Interface Scaling (`90–115%`), petunjuk pintasan papan ketik, dan target sentuh nyaman (`>= 44px`).
- **H. Preferensi Asisten AI (khusus UI):** Posisi panel (`left`/`right`), ukuran panel (`compact`/`medium`/`wide`), status awal terlipat/terbuka, gaya tampilan respons (`concise`/`detailed`), auto-expand diff, dan tag konteks—**tanpa menyentuh system prompt, model routing, eligibility, hard gate, atau aktivasi inference**.
- **I. Akun & Keamanan:** Menggunakan penuh modal autentikasi Google OAuth / PIN Cadangan / Whitelist yang telah tersedia tanpa membuat sistem autentikasi baru.
- **J. Tentang Aplikasi:** Versi aplikasi (`1.20.0`), milestone `TW-UX-002`, catatan rilis, info kanon dinamis, ekspor/impor JSON preferensi UI, dan reset seluruh preferensi.

### 1.3 Penyederhanaan Halaman & Mobile-First ([`js/writer-view.js`](file:///home/antigravity/bagus06bf-dev/The-world/js/writer-view.js), [`js/cards-view.js`](file:///home/antigravity/bagus06bf-dev/The-world/js/cards-view.js), [`js/bible-view.js`](file:///home/antigravity/bagus06bf-dev/The-world/js/bible-view.js), [`js/radial-nav.js`](file:///home/antigravity/bagus06bf-dev/The-world/js/radial-nav.js), [`js/ai-agent-panel.js`](file:///home/antigravity/bagus06bf-dev/The-world/js/ai-agent-panel.js))
- **Beranda Editorial:** Hero tenang berorientasi kelanjutan bab aktif, ringkasan 4 metrik inti, serta laci telemetri sistem yang dapat dilipat agar tidak mendominasi layar.
- **Ruang Tulis:** Header editor tunggal yang ringkas; alat tipografi sekunder, Snapshot, dan Ekspor `.md` dipindahkan ke popover kontekstual `⋯ Alat`; Outline & Co-Pilot dapat dilipat per sisi; pada mobile, kanvas naskah menjadi fokus utama dengan tombol `Aa`, `Outline`, `Co-Pilot`, dan area aman terhadap menu radial.
- **Kartu & Linimasa:** Filter sekunder dimasukkan ke baki filter ekspandabel (`#cards-toggle-filters`) guna menghilangkan horizontal overflow pada viewport sempit (`390px` & `320px`), dengan tombol cepat menulis langsung di setiap kartu.
- **Story Bible:** Panel Daftar Isi dan Inspektor dapat dilipat pada desktop maupun mobile; nama berkas ekspor Markdown memakai versi kanon dinamis (`extractCanonVersion`) tanpa hardcode versi.

### 1.4 Penyimpanan Lokal & Kontrak Sinkronisasi Codex ([`js/storage.js`](file:///home/antigravity/bagus06bf-dev/The-world/js/storage.js), [`docs/tw-ux-002-codex-integration-contract.md`](file:///home/antigravity/bagus06bf-dev/The-world/docs/tw-ux-002-codex-integration-contract.md))
- Preferensi disimpan secara lokal terlebih dahulu di `tw_studio_ui_prefs_v2` dengan migrasi otomatis dari `v1` serta pemulihan default aman apabila JSON rusak.
- Kunci sensitif (`token`, `pin`, `writerKey`, `secret`, `canon`, `manuscript`, `content`, dll.) dibersihkan otomatis sebelum disimpan (`TWStudioMeta.stripForbiddenPrefKeys()`).
- Tersedia kontrak integrasi `tw-ux-002-ui-prefs-v1` (`GET /api/preferences` dan `PUT /api/preferences`) untuk dikoordinasikan bersama Codex apabila sinkronisasi antarperangkat diaktifkan.

---

## 2. Batasan Arsitektur & Rekonsiliasi Phase 5A (`8e08334`)

Tidak ada perubahan sepihak dilakukan pada backend, kanon, Story Bible, logika AI Orchestrator, Security Gateway, OAuth, migrasi D1, ataupun konfigurasi Worker/production:
- Seluruh pembaruan Codex pada `origin/main` (`8e08334`: `worker/*`, `server.js`, `migrations/ai-control/*`, `js/ai-control-center.js`, `X-TW-Frontend-Version: v1.26-phase5a-hardening`, `#ai-control-modal`, `#wr-ai-control-btn`, `getDraftFingerprint()`, `tests/phase4-*`, `tests/phase5a-*`, `tests/fixture.mjs`) dipertahankan utuh.
- Pembaruan TW-UX-002 tetap hanya mengubah berkas statis frontend yang terdaftar pada allowlist `STATIC_ASSETS` (`worker/worker.js`) dan `STATIC_FILES` (`server.js`), serta mematuhi `HTML_CSP` (`script-src 'self'; img-src 'self' https://*.googleusercontent.com data: blob:`).

---

## 3. Matriks Verifikasi (Terintegrasi dengan Phase 5A)

| Pemeriksaan | Cakupan | Hasil |
| --- | --- | --- |
| `npm run build` & `npm run lint` | Pemeriksaan sintaks (`node --check`) seluruh modul JS klien, `server.js`, dan `worker/*.js` | Lulus |
| `npm run test:ui` | Regresi Phase 1 UI, Phase 2 Writer Engine, Phase 3 AI Agent, Phase 4 AI Knowledge Engine, Phase 5A Provider Readiness & Hardening | Lulus (**44/44**) |
| `node --test tests/tw-ux-002.test.mjs` | Unit (6 preset, kontras, i18n, sanitasi) + E2E Browser Desktop (`1280px`), reload persistence, dan Mobile (`390px` & `320px`) zero horizontal overflow | Lulus (**4/4**) |
| `npm test` (`tests/oauth.test.mjs`) | Cloudflare Worker OAuth 2.1, DCR, PKCE, sesi & MCP via Miniflare | Lulus (**8/8**) |
| `npm run test:browser` (`tests/browser.test.mjs`) | OAuth popup paralel, session cookie & seluruh 5 tampilan web via Miniflare + Chromium (third-party cookie restriction false/true) | Lulus (**2/2**) |
| Verifikasi Interaktif AI Control Center + Playwright Visual | Pembukaan `#wr-ai-control-btn` → `#ai-control-modal`, toggle `#ai-agent-panel`, `0` error & `false` overflow di `390px`/`320px` | Lulus (`errs: []`, `overflow: false`) |

---

## 4. Jalur Rilis ke `https://theworld.my.id` & Prosedur Rollback

1. **Integrasi Cabang:** `feature/tw-ux-002-personalization` (`b66d19a`) telah direkonsiliasi di atas `origin/main` (`8e08334`), di-push ke `origin`, dan digabungkan ke `main`.
2. **Koordinasi Codex (Opsional / Fase Lanjut):** Codex dapat mengimplementasikan endpoint `GET/PUT /api/preferences` sesuai [`docs/tw-ux-002-codex-integration-contract.md`](file:///home/antigravity/bagus06bf-dev/The-world/docs/tw-ux-002-codex-integration-contract.md) apabila sinkronisasi preferensi UI antarperangkat diperlukan.
3. **Deployment Produksi (Hanya setelah persetujuan Project Owner):** Jalankan deployment Cloudflare Workers (`npm run deploy` / `npx wrangler deploy`) oleh Project Owner / pipeline resmi; Worker menyajikan aset imutabel `v1.26-phase5a-hardening` selaras dengan frontend.
4. **Rollback Cepat:** Karena tidak ada migrasi database D1 ataupun perubahan KV schema dari TW-UX-002, rollback UI cukup dilakukan dengan `git revert -m 1 <commit-merge>` ke `8e08334`.
