# THE WORLD — Canon & Writing Studio (Edisi Konsolidasi 1.18)

Ruang kerja interaktif untuk mengelola, merapikan, dan menulis novel **The World** berlandaskan kanon aktif **Final Master Story Bible v1.18**.

- **Domain Utama Cloud (Cloudflare Workers + KV):** https://theworld.my.id
- **Cermin Cloud (`workers.dev`):** https://the-world-studio.bagus06-bf.workers.dev
- **Situs Live (GitHub Pages):** https://bagus06bf-dev.github.io/The-world/
- **Repositori:** https://github.com/bagus06bf-dev/The-world

## Fitur Utama

1. **Dek Komando:** Ringkasan statistik kanon (228.938 kata, 10 Volume + Kendali Sumber, 1.244 bagian terstruktur, 550 kartu bab, 16 rangkaian utama) serta pencarian cepat global (**`Ctrl+K`**).
2. **Story Bible (Pembaca & Penyunting 3 Kolom):** Navigasi pohon hierarki `H1–H4`, filter tabel data besar, *pill link* rujukan silang interaktif (`V1.C.2`, `N063`, dst.), toggle log audit `TW-AUD`, edit isi/level/urutan bagian, serta inspektur rujukan keluar & *backlinks*.
3. **Perapian & Audit Struktur:** Pemeriksaan skor kesehatan struktur dokumen, daftar temuan hierarki kode/rujukan/kartu bab, aksi perapian satu klik (`H3 → H4/H5`, hapus heading kosong), dan ekspor Markdown bersih tanpa *escape* Google Docs.
4. **550 Kartu & Linimasa (`N001`–`N550`):** Tampilan **Grid Kartu**, **Tabel Padat**, **Kanban Progres**, dan **Linimasa Induk 2005–2026 (`V7`)**, lengkap dengan drawer detail & penyuntingan 10 bidang kartu bab.
5. **Ruang Tulis & Audit Editorial V9:** Kanvas penulisan dengan *autosave*, outline adegan otomatis, catatan serah terima antarbab (`V8.E.3`), *snapshot* naskah, metrik target kata (`V9.A.4`), *Co-Pilot* rujukan cepat, pemindai kendali diksi (`V9.M`), dan checklist **5 Gerbang Kelulusan (`V9.K`)**.

## Mode Cloud Sinkron (Cloudflare Workers + KV + Kunci Penulis)

Di Cloudflare Workers (**https://theworld.my.id**, serta tautan cadangan `https://the-world-studio.bagus06-bf.workers.dev`), Story Bible, metadata ruang kerja, dan seluruh draf bab `N001`–`N550` tersinkron penuh di cloud menggunakan **Workers KV**:

- **Baca Publik:** Siapa pun dapat membaca Story Bible, memeriksa 550 kartu bab, dan meninjau draf secara publik.
- **Tulis Terproteksi Kunci / PIN Penulis:** Setiap perubahan ke cloud (`PUT /api/bible`, `/api/workspace`, `/api/chapters/:id`) dilindungi **Kunci / PIN Penulis** yang di-hash dengan PBKDF2-SHA256 (`100.000` iterasi) + salt acak 16-byte di KV (`auth:pin`).
- **Klaim Awal & Buka Kunci:** Pada kunjungan pertama sebelum PIN diatur, gunakan tombol **🔑 Atur Kunci Penulis** pada bilah atas (hanya dilakukan sekali). Setelah aktif, gunakan **🔒 Buka Kunci Tulis** pada bilah atas kapan saja Anda ingin menyunting dan menyinkronkan perubahan dari peramban mana pun.

## Menjalankan Secara Lokal (Mode Simpan ke Disk)

Di GitHub Pages, seluruh suntingan Story Bible dan draf bab otomatis tersimpan di browser Anda (`IndexedDB` & `localStorage`) serta dapat diekspor ke berkas `.md` kapan saja.

Untuk menyimpan perubahan langsung ke berkas lokal (`data/bible.md`, `data/workspace.json`, `data/chapters/`), jalankan server Node.js bawaan tanpa instalasi dependensi tambahan:

```bash
node server.js
```

Lalu buka `http://127.0.0.1:3456` di browser.
