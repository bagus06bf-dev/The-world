# TW-UX-002 — Kontrak Integrasi Sinkronisasi Preferensi Antarperangkat (Untuk Codex)

**Status:** Kontrak Desain UI → Backend (Tanpa modifikasi sepihak pada Worker, KV, D1, atau API)  
**Domain Target:** `https://theworld.my.id`  
**Branch UI/UX:** `feature/tw-ux-002-personalization`  

---

## 1. Tujuan & Prinsip Batasan

1. **Local-First Persistence (Sudah Aktif):** Seluruh preferensi personalisasi UI (`tw_studio_ui_prefs_v2` di `localStorage`) disimpan secara lokal terlebih dahulu dengan fallback aman apabila data hilang atau rusak (`TWStorage.loadUiPrefs()`).
2. **Pemisahan Data Ketat (Zero Secrets / Zero Canon):** Penyimpanan preferensi UI **tidak pernah** menyimpan kredensial, token OAuth, PIN penulis, cookie sesi, isi Story Bible (canon), ataupun teks naskah bab (`TWStudioMeta.stripForbiddenPrefKeys()`).
3. **Tanpa Perubahan Backend Sepihak:** Sesuai batas implementasi TW-UX-002, tidak ada perubahan pada `worker/worker.js`, `worker/oauth.js`, `migrations/auth/*`, `server.js`, maupun `TW_KV` / `AUTH_DB`. Dokumen ini menjadi kontrak resmi apabila Project Owner menghendaki sinkronisasi preferensi tampilan antarperangkat oleh Codex.

---

## 2. Arsitektur Aset Statis Saat Ini

Seluruh pembaruan TW-UX-002 ditempatkan di dalam berkas frontend yang **sudah terdaftar** pada allowlist `STATIC_ASSETS` (`worker/worker.js`) dan `STATIC_FILES` (`server.js`), serta mematuhi `HTML_CSP` (`script-src 'self'`):

- `index.html`
- `css/styles.css`
- `js/studio-meta.js`
- `js/storage.js`
- `js/radial-nav.js`
- `js/bible-view.js`
- `js/cards-view.js`
- `js/writer-view.js`
- `js/ai-agent-panel.js`
- `js/app.js`

Dengan demikian, pembaruan UI siap diuji dan dirilis menuju `https://theworld.my.id` tanpa menambah entry allowlist baru ataupun memodifikasi Security Gateway.

---

## 3. Kontrak Endpoint Sinkronisasi Preferensi (Usulan untuk Codex)

Apabila sinkronisasi preferensi antarperangkat diaktifkan pada fase backend berikutnya, disarankan memisahkan key KV khusus preferensi UI (misal `ui_prefs:<normalized_email>` atau `workspace:ui_prefs` bila single-owner) agar tidak membebani payload `workspace:main`.

### 3.1 `GET /api/preferences`
- **Auth:** Wajib sesi Google OAuth / PIN penulis terverifikasi (`requireAuth(request, env, url, false)`).
- **Response `200 OK`:**
```json
{
  "ok": true,
  "contract": "tw-ux-002-ui-prefs-v1",
  "schemaVersion": 2,
  "updatedAt": "2026-12-01T16:00:00.000Z",
  "preferences": { }
}
```
- Bila belum pernah disimpan di cloud: kembalikan `200 OK` dengan `preferences: null` sehingga klien tetap memakai preferensi lokal atau default aman.

### 3.2 `PUT /api/preferences`
- **Auth & CSRF:** Wajib sesi terautentikasi + validasi CSRF (`Origin`, `Sec-Fetch-Site`, dan `X-Requested-With: TWStudio`) melalui `requireAuth(request, env, url, true)`.
- **Body Request:** Dihasilkan langsung oleh `TWStorage.buildPrefsSyncContractPayload(uiPrefs)`.
- **Batas Ukuran Payload:** Disarankan batas maksimal `256 KB` (termasuk foto avatar terkompresi `data:image/webp|jpeg` maks ~180 KB; tolak HTTP `413` bila melebihi batas).
- **Response `200 OK`:**
```json
{
  "ok": true,
  "contract": "tw-ux-002-ui-prefs-v1",
  "schemaVersion": 2,
  "updatedAt": "2026-12-01T16:01:00.000Z"
}
```

---

## 4. Skema Payload `tw-ux-002-ui-prefs-v1`

```json
{
  "contract": "tw-ux-002-ui-prefs-v1",
  "schemaVersion": 2,
  "updatedAt": "2026-12-01T16:00:00.000Z",
  "preferences": {
    "schemaVersion": 2,
    "uiLanguage": "id",
    "manuscriptLanguage": "id",
    "colorMode": "system",
    "themePreset": "ivory",
    "customTheme": {
      "enabled": false,
      "accent": "#1D4ED8",
      "bg": "#F8F6F1",
      "surface": "#FFFFFF",
      "text": "#1C1917",
      "border": "#E4DFD5"
    },
    "uiFont": "jakarta",
    "editorFont": "serif",
    "fontSize": 18,
    "lineHeight": 1.85,
    "paragraphSpacing": 1.0,
    "letterSpacing": 0,
    "manuscriptWidth": 720,
    "focusMode": false,
    "distractionFree": false,
    "manuscriptAlign": "left",
    "paragraphIndent": "none",
    "toolbarVisibility": "contextual",
    "showSceneOutline": true,
    "showCopilotSidebar": true,
    "showWordTargetMeter": true,
    "spellcheckEnabled": true,
    "typewriterScrolling": false,
    "layoutDensity": "comfortable",
    "sidebarCollapsed": false,
    "mobileNavMode": "radial",
    "radialSide": "right",
    "hideRadialInZen": true,
    "reducedGlass": false,
    "contextualToolbars": true,
    "expandableFilters": true,
    "onDemandAiPanel": true,
    "highContrast": false,
    "reducedMotion": false,
    "uiScale": 100,
    "keyboardHints": true,
    "comfortableTouchTargets": true,
    "aiPanelPosition": "right",
    "aiPanelSize": "medium",
    "aiPanelDefaultOpen": false,
    "aiResponseStyle": "concise",
    "aiAutoExpandDiff": true,
    "aiShowContextTags": true,
    "profile": {
      "displayName": "Penulis The World",
      "bio": "Studio penulisan novel pribadi berlandaskan kanon aktif.",
      "picture": ""
    }
  }
}
```

### Aturan Validasi Server-Side (Untuk Codex)
1. **Allowlist Ketat:** Hanya terima field pada skema di atas. Buang field asing, terutama kata kunci sensitif (`token`, `pin`, `secret`, `password`, `credential`, `canon`, `manuscript`, `content`).
2. **Validasi `profile.picture`:** Hanya izinkan string kosong `""`, URL `https://` valid (≤ 1024 karakter), atau `data:image/(png|jpeg|jpg|webp|svg+xml);base64,...` (≤ 180.000 byte) agar tetap selaras dengan `img-src` pada `HTML_CSP`.
3. **Validasi Warna Hex:** Pastikan setiap properti `customTheme` cocok dengan `/^#[0-9A-Fa-f]{6}$/`.
4. **Resolusi Konflik:** Bandingkan timestamp ISO `updatedAt` antara payload lokal dan cloud; klien dapat menampilkan konfirmasi atau menerapkan versi terbaru secara otomatis setelah login.
5. **Kompatibilitas Mundur:** Endpoint `/api/workspace` yang sudah ada tidak perlu diubah; field `workspace.settings` lama (`hideAuditLogs`, `editorFont`, `fontSize`, `lineHeight`) tetap berjalan normal.
