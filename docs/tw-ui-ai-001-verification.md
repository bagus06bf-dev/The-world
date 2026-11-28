# TW-UI-AI-001 · Verifikasi Tahap 0 dan Tahap 1

## Baseline setelah jeda

Branch pengembangan `feat/tw-ui-ai-001-phase-1` berangkat dari main `51e6cc42c5429e7e08d7d5a51e56912ebe5bc45c`. Pada audit 28 November 2026 PR OAuth #1 sudah merged dan tidak ada PR terbuka. Cloudflare melaporkan deployment `bd5c0501-8689-4357-ab01-8b215ab6b69d` dengan 100% traffic ke versi `4bdb7cab-e468-4d63-bc0c-7b22ea85a6ff`. Versi ini cocok dengan check Workers Builds untuk commit tersebut. Catatan audit sebelumnya memotret snapshot yang lebih lama.

Frontend HTML, CSS dan JavaScript vanilla memakai parser dan lima view existing. Server Node untuk preview menyimpan berkas ke disk. Worker menyajikan aset dari allowlist dan mengambilnya dari GitHub raw main. API website dan MCP membaca TW_KV, sedangkan sesi Google dan OAuth memakai AUTH_DB. MCP memiliki sepuluh tool baca-saja. Dependensi runtime ada di package-lock (MCP server dan Zod). Workerd/Miniflare, esbuild dan Playwright menjalankan tes lokal.

Main sudah mencakup tema Cyber HUD, Dark Focus dan Light Paper, dua font terpisah, navigasi radial, sidebar, pengembangan editor serta panel demo. Build, 8 tes Worker dan 15 tes unit Tahap 1–3 lulus pada baseline. Dua tes browser gagal saat mencoba membuka view dashboard sesudah login fixture. Daftar aset fixture belum memuat modul baru dari index.html.

## Canon dan progres

Hub Notion mengesahkan v1.19 melalui TW-MIG-019. Dokumen resmi V1 dan V4 masing-masing memuat penanda TW-DEV-003. [Volume 1](https://docs.google.com/document/d/15Ts6chlwh8qA9XWoWaHl2KIAvB7ZZ-1gtfuFnNYArv4/edit) · [Volume 4](https://docs.google.com/document/d/16JQndNRODJFLxMzkWURXVijIUwhap0QAF8Guaa9cxQM/edit) Berkas Git dan get_project_status MCP pada saat audit sama-sama menyatakan edisi 1.18. Status MCP melaporkan 550 kartu, 16 rangkaian, 10 volume, 0 bab berstatus ditulis/direvisi dan checkpoint workspace N001. Angka tersebut tidak membuktikan cakupan naskah di sumber lain. UI hanya boleh menyebut edisi yang benar-benar dimuat. Koneksi ke KV tidak membuktikan kesesuaian dengan master pengarang. [Hub canon yang disahkan](https://app.notion.com/p/41f918adb1d0813c9c1ee7ac9fd058a7)

Checkpoint TW-MCP-AUD-001 masih terbuka. Regex resolver MCP membaca kode berbentuk Vn.A dan Vn.A.1. Referensi volume utuh, rentang dan target yang tidak ditemukan memerlukan verifikasi terhadap sumber resmi pada Tahap 4. Catatan audit repo dan hasil MCP juga menghitung temuan berbeda. Pemeriksaan per butir antara master dan KV, sinkronisasi canon dan keputusan terhadap referensi yang belum terpecahkan memerlukan checkpoint tersendiri. Audit ini tidak menemukan arsip primer TW-MCP-AUD-001 untuk memverifikasi penutupannya.

## Lingkup perubahan

| Komponen | Pekerjaan cabang |
| --- | --- |
| Dek Komando | Koreksi status sinkronisasi pada js/studio-meta.js berdasarkan bukti yang tersedia. |
| Navigasi dan pengaturan | Verifikasi dan perbaiki menu radial, alternatif bar bawah, pengaturan tampilan dan sidebar melalui js/radial-nav.js, js/app.js, index.html dan css/styles.css. Pertahankan pilihan font naskah dan ekspor existing. |
| Regresi | Perbarui fixture aset serta pengujian telemetri dan browser di tests/. Gunakan data sintetis untuk alur interaktif. |
| AI, autentikasi dan canon | Panel demo existing berada di js/ai-agent-panel.js dan js/ai-agent-sim.js. Belum ada endpoint inference production /api/ai-agent. Tidak ada key yang perlu dipasang untuk tahap ini. |

Tahap berikutnya ialah menilai editor dan demo yang sudah masuk main, kemudian membangun retrieval bersama MCP dan pemeriksaan CANON BLOCKED. Aktivasi provider memerlukan pilihan model terverifikasi, persetujuan biaya, penyimpanan key di Cloudflare Secrets serta batas penggunaan server. Validasi end-to-end dan persetujuan pengarang mendahului release production.

Risiko utama adalah perbedaan sumber canon, tampilan preview Worker yang mengambil aset main, serta perilaku keyboard dan safe area yang bergantung perangkat. Tahap ini menggunakan infrastruktur existing dan tidak memerlukan layanan baru atau anggaran inference. Untuk rollback cabang, revert commit implementasi Tahap 1. Commit audit berdiri sendiri. Tidak ada migrasi data untuk di-rollback.

## Hasil implementasi Tahap 1

| Komponen | Perilaku pada cabang | File |
| --- | --- | --- |
| Dek Komando | Menampilkan edisi dari sumber yang dibaca dan status kesesuaian dengan master. Server preview dapat mengidentifikasi disk meski login lokal aktif. | `js/studio-meta.js`, `js/storage.js`, `js/app.js`, `server.js` |
| Navigasi mobile | Lima tujuan memiliki ikon, warna dan label. Menu dapat dipindah ke sisi kiri atau kanan, atau diganti dengan bar bawah. Menu tertutup keluar dari urutan fokus. Tombol panah, Home, End dan Escape mengendalikan menu. Ketika tinggi layar berkurang saat mengetik, navigasi mengosongkan area editor. | `js/radial-nav.js`, `css/styles.css` |
| Desktop dan pengaturan | Sidebar mengumumkan status terbuka dan halaman aktif. Dialog pengaturan mengelola fokus dan menyediakan impor/ekspor pada layar kecil. Tiga tema dan pilihan font UI/naskah tersimpan. Browser baru mewarisi preferensi workspace. | `index.html`, `js/app.js`, `js/storage.js`, `css/styles.css` |
| Prototipe dan regresi | Menjalankan server yang sama di direktori sementara dengan dua kartu sintetis. Fixture Worker bisa menyajikan modul frontend yang dimuat halaman. | `package.json`, `scripts/preview-ui.mjs`, `tests/fixture.mjs`, `tests/fixtures/ui-demo.md`, `tests/browser.test.mjs`, `tests/phase1-ui.test.mjs` |

## Mencoba prototipe

Pada branch ini jalankan `npm run preview:ui` dengan Node.js, lalu buka <http://127.0.0.1:3000>. Gunakan profil browser sementara untuk memisahkan preferensi dan draf browser. Buka Pengaturan Tampilan, coba ketiga tema, lalu pindah antara navigasi radial dan bar bawah pada lebar 390 px. Ruang Tulis memakai dua kartu contoh. Ctrl+C menutup server dan menghapus salinan disk sementara. Preview lokal lolos pemeriksaan HTTP untuk halaman, status, sumber contoh dan modul radial. Percobaan preview terhosting berhenti karena relay port 4173 mengalami timeout.

## Matriks verifikasi

| Area | Hasil | Batas bukti |
| --- | --- | --- |
| Build | `npm run build` lulus | Pemeriksaan sintaks aset JS dan server Node |
| Regresi website, OAuth, MCP | `npm test` 8/8 lulus | Worker dan D1 lokal, Google dan klien berupa fixture. Meliputi proteksi akses, whitelist, CSRF, dua tab, PKCE, rotasi dan revokasi. |
| Unit UI, editor dan AI demo | `npm run test:ui` 16/16 lulus | Termasuk perhitungan radius, versi canon, preferensi, revisi, pemulihan draf dan simulasi. |
| Chromium | `npm run test:browser` 2/2 lulus | Dua kebijakan cookie pihak ketiga, popup, login paralel dan lima view. Skenario pertama juga memeriksa label radial, fokus dialog, kedua mode navigasi, sidebar, font terpisah dan persistensi tema. |
| Ukuran layar | 320, 360, 390, 430, 768, 1024 dan 1440 px | Chromium Linux dengan viewport yang diatur. Keyboard disimulasikan dengan editor fokus dan tinggi 800 → 475 → 800 px. |
| MCP production | Sepuluh tool baca-saja mengembalikan hasil melalui konektor terautentikasi | Tidak menguji ulang sesi OAuth pada aplikasi Gemini atau ChatGPT. |
| Perangkat dan aksesibilitas | Navigasi keyboard dan fokus diuji di Chromium | Chrome Android, Safari iOS, keyboard sistem, safe area fisik, pembaca layar dan profiling performa ponsel masih menunggu perangkat. |
| Tahap selanjutnya | Belum diuji end-to-end | Autosave dan konflik lintas perangkat, retrieval FLKR, prompt injection, error provider serta batas biaya berada pada tahap editor, retrieval dan integrasi provider. |

## AI dan biaya

Panel Demo menjalankan peran AI Director, Author Agent, Editor Agent, Canon Guardian dan Continuity Auditor secara lokal. MCP eksternal membaca melalui OAuth. Untuk cabang ini status provider internal adalah `NOT_CONFIGURED`; prototipe berjalan tanpa key. Tahap 4 perlu memvalidasi revisi serta mengambil konteks resmi di Worker sebelum menghasilkan usulan. Tahap 5 memerlukan persetujuan provider, model dan anggaran, kemudian penyimpanan key pada Cloudflare Secrets, batas token, konkurensi serta batas biaya. Estimasi biaya tambahan pekerjaan ini Rp0. Cabang ini tidak menambah layanan atau binding Cloudflare.

## Review dan rollback

Selama PR masih draft, menutup PR cukup untuk menghentikan rencana rilis. Jika kelak sudah digabungkan, revert commit implementasi dalam PR baru dan jalankan kembali ketiga suite serta build. Bila memakai squash merge, revert commit squash yang tercatat di main. Setelah persetujuan deploy, periksa versi Worker, aset yang diambil dari GitHub raw main sesudah cache diperbarui, tampilan navigasi dan penolakan akses anonim ke API privat. Rollback Worker sendiri tidak memulihkan aset yang bersumber dari main. Data canon, naskah, KV dan D1 tidak memerlukan migrasi balik.
