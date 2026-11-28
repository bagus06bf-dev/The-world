# TW-UI-AI-001 · Verifikasi Tahap 0 dan Tahap 1

## Baseline setelah jeda

Branch pengembangan `feat/tw-ui-ai-001-phase-1` berangkat dari main `51e6cc42c5429e7e08d7d5a51e56912ebe5bc45c`. Pada audit 28 November 2026 PR OAuth #1 sudah merged dan tidak ada PR terbuka. Cloudflare melaporkan deployment `bd5c0501-8689-4357-ab01-8b215ab6b69d` dengan 100% traffic ke versi `4bdb7cab-e468-4d63-bc0c-7b22ea85a6ff`. Versi ini cocok dengan check Workers Builds untuk commit tersebut. Catatan audit sebelumnya memotret snapshot yang lebih lama.

Frontend HTML, CSS dan JavaScript vanilla memakai parser dan lima view existing. Server Node untuk preview menyimpan berkas ke disk. Worker menyajikan aset dari allowlist dan mengambilnya dari GitHub raw main. API website dan MCP membaca TW_KV, sedangkan sesi Google dan OAuth memakai AUTH_DB. MCP memiliki sepuluh tool baca-saja. Dependensi runtime ada di package-lock (MCP server dan Zod). Workerd/Miniflare, esbuild dan Playwright menjalankan tes lokal.

Main sudah mencakup tema Cyber HUD, Dark Focus dan Light Paper, dua font terpisah, navigasi radial, sidebar, pengembangan editor serta panel demo. Build, 8 tes Worker dan 15 tes unit Tahap 1–3 lulus pada baseline. Dua tes browser gagal saat mencoba membuka view dashboard sesudah login fixture. Daftar aset fixture belum memuat modul baru dari index.html.

## Canon dan progres

Hub Notion mengesahkan v1.19 melalui TW-MIG-019. Brief menetapkan pembaruan TW-DEV-003 pada V1 dan V4. Berkas Git dan get_project_status MCP pada saat audit sama-sama menyatakan edisi 1.18. Status MCP melaporkan 550 kartu, 16 rangkaian, 10 volume, 0 bab berstatus ditulis/direvisi dan checkpoint workspace N001. Angka tersebut tidak membuktikan cakupan naskah di sumber lain. UI hanya boleh menyebut edisi yang benar-benar dimuat. Koneksi ke KV tidak membuktikan kesesuaian dengan master pengarang. [Hub canon yang disahkan](https://app.notion.com/p/41f918adb1d0813c9c1ee7ac9fd058a7)

Checkpoint TW-MCP-AUD-001 masih terbuka. Regex resolver MCP membaca kode berbentuk Vn.A dan Vn.A.1. Referensi volume utuh, rentang dan target yang tidak ditemukan memerlukan verifikasi terhadap sumber resmi pada Tahap 4. Catatan audit repo dan hasil MCP juga menghitung temuan berbeda. Sinkronisasi canon, verifikasi isi TW-DEV-003 dan keputusan terhadap referensi rusak tetap memerlukan checkpoint tersendiri.

## Lingkup perubahan

| Komponen | Pekerjaan cabang |
| --- | --- |
| Dek Komando | Koreksi status sinkronisasi pada js/studio-meta.js berdasarkan bukti yang tersedia. |
| Navigasi dan pengaturan | Verifikasi dan perbaiki menu radial, alternatif bar bawah, pengaturan tampilan dan sidebar melalui js/radial-nav.js, js/app.js, index.html dan css/styles.css. Pertahankan pilihan font naskah dan ekspor existing. |
| Regresi | Perbarui fixture aset serta pengujian telemetri dan browser di tests/. Gunakan data sintetis untuk alur interaktif. |
| AI, autentikasi dan canon | Panel demo existing berada di js/ai-agent-panel.js dan js/ai-agent-sim.js. Belum ada endpoint inference production /api/ai-agent. Tidak ada key yang perlu dipasang untuk tahap ini. |

Tahap berikutnya ialah menilai editor dan demo yang sudah masuk main, kemudian membangun retrieval bersama MCP dan pemeriksaan CANON BLOCKED. Aktivasi provider memerlukan pilihan model terverifikasi, persetujuan biaya, penyimpanan key di Cloudflare Secrets serta batas penggunaan server. Validasi end-to-end dan persetujuan pengarang mendahului release production.

Risiko utama adalah perbedaan sumber canon, tampilan preview Worker yang mengambil aset main, serta perilaku keyboard dan safe area yang bergantung perangkat. Tahap ini menggunakan infrastruktur existing dan tidak memerlukan layanan baru atau anggaran inference. Untuk rollback cabang, revert commit implementasi Tahap 1. Commit audit berdiri sendiri. Tidak ada migrasi data untuk di-rollback.
