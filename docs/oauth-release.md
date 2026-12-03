# Insiden consent Gemini

**Status rilis diblokir.** Pada 28 November 2026, endpoint discovery publik merespons dan MCP mewajibkan autentikasi. Chrome yang tersedia menampilkan tombol Sign in di Gemini. Pembuktian akhir memerlukan satu panggilan tool yang benar-benar dijalankan oleh Gemini terhadap Worker production.

## Bukti pada 821f65d

Pesan “Cookie transaksi OAuth tidak cocok atau telah kedaluwarsa” hanya berasal dari pemeriksaan awal consent POST. Cabang ini dilalui jika field tx kosong, cookie hilang, atau nilainya berbeda. Pembacaan KV terjadi sesudahnya. Dalam uji lokal terhadap commit tersebut, dua authorize yang sah dengan sesi website yang sama membuat formulir pertama mengembalikan **403 dengan pesan persis itu**.

Selain benturan cookie global tersebut, diagnostik produksi `mcp_oauth` (`correlation: LkEYaQlI6y01Br0m`) membuktikan akar masalah kedua pada Chrome: klik persetujuan pertama pada `POST /oauth/consent` (`08:32:43.706Z`) **berhasil disetujui (`approved`)**, menukar transaksi menjadi `code:` di D1, menghapus cookie transaksi (`Max-Age=0`), dan mengembalikan `302` ke `https://oauth-redirect.googleusercontent.com/r/...`. Namun di Chromium (W3C CSP3 § 6.7.2.1 / `w3c/webappsec-csp#8`), direktif `form-action 'self' https://oauth-redirect.googleusercontent.com` diberlakukan pada **seluruh rantai redirect 3xx berikutnya**, sehingga memblokir hop redirect lanjutan milik Google (`accounts.google.com` / `gds.google.com` / `gemini.google.com`). Akibatnya halaman consent tertahan di layar sementara cookie transaksi sudah dihapus; saat tombol persetujuan diklik ulang 7 detik kemudian (`08:32:50.853Z`), `POST /oauth/consent` gagal dengan `reason: cookie_missing` (`403 Sesi Tidak Valid`). Perbaikan menghapus pembatasan `form-action` pada halaman consent bebas-skrip (`default-src 'none'`) yang target redirect-nya telah divalidasi ketat di server (`isAllowedMcpRedirectUri`), serta mengunci `form-action 'none'` pada halaman error statis.

| Tahap | Implementasi lama | Implementasi cabang perbaikan |
| --- | --- | --- |
| Authorize tanpa sesi website | Satu cookie transaksi dan satu cookie state Google, masing-masing dengan nama tetap | Dua field Set-Cookie terpisah. Nama masing-masing khusus untuk alurnya. Nilai cookie transaksi berupa bukti acak tersendiri, dengan hash di D1 |
| Authorize dengan sesi website | Langsung mengirim HTML consent dan mengganti cookie bersama | 302 ke consent GET. Kedua jalur melewati validasi browser dan storage yang sama |
| Callback Google | Membersihkan state global, menulis cookie sesi, meneruskan tx dari state tersimpan | Memeriksa state, expiry, redirect URI, dan ikatan browser. D1 mengonsumsi state sekali. Callback sukses menghapus cookie state terkait dan menulis cookie sesi dalam field tersendiri. Cookie transaksi tetap berlaku sampai keputusan atau TTL |
| Consent GET | Mencocokkan tx dengan satu cookie dan membaca KV | Mencocokkan URL, key dan ID record, serta hash bukti browser. Bukti CSRF formulir terikat ke transaksi dan akun yang ditampilkan |
| Consent POST | Salah CSRF atau pemeriksaan lanjutan yang gagal dapat menghilangkan transaksi. Penyelesaian satu tab membersihkan cookie bersama | Origin, bukti browser, sesi Google, whitelist, CSRF, dan redirect diperiksa sebelum konsumsi. Satu keputusan efektif. Penyelesaian hanya membersihkan cookie transaksi itu |
| Exchange, refresh, revoke | Code memakai KV get lalu put. Refresh menerbitkan token pengganti tanpa mematikan yang lama | Satu perubahan baris D1 menukar code menjadi keluarga token. Rotasi memeriksa ID refresh aktif di operasi atomik yang sama. Pemakaian ulang refresh yang telah diganti atau pencabutan token menutup keluarga, termasuk access token |
| MCP | Pembacaan Bible tertentu bisa menjalankan pengisian awal KV ketika data kosong | Kesepuluh tool tetap memiliki readOnlyHint. Pembacaan MCP memakai KV get, termasuk saat data kosong |

Cookie HTTPS menggunakan prefiks __Host-, Secure, HttpOnly, SameSite=Lax, Path=/ dan tanpa Domain atau Expires. Max-Age adalah 600 detik untuk transaksi dan state Google, 604800 detik untuk sesi, serta 0 untuk penghapusan. Login ulang dalam alur yang sama menghasilkan state Google baru tanpa memperpanjang transaksi MCP. Browser menghitung Max-Age relatif. D1 memakai unixepoch() untuk pemeriksaan batas simpan dan konsumsi atomik. Masa berlaku payload code, access dan refresh masing-masing 10 menit, 1 jam dan 90 hari. Waktu Worker dipakai saat penerbitan. Selisih waktu antarkolo production belum diukur.

## Penyimpanan dan biaya

KV dapat menyimpan hasil pembacaan kosong. Perubahan bisa membutuhkan 60 detik atau lebih untuk terlihat di lokasi lain. State, sesi, pengikatan CSRF, konsumsi code, rotasi, dan pencegahan replay memerlukan jaminan yang berbeda. AUTH_DB memakai D1 primary, indeks waktu kedaluwarsa dan satu tabel. DELETE atau UPDATE bersyarat memeriksa masa berlaku saat perubahan dilakukan. Penggantian record transaksi menjadi code, lalu menjadi keluarga token, menghindari jeda antara konsumsi dan penerbitan. Pembersihan bertahap berjalan saat record baru dibuat. [Konsistensi KV](https://developers.cloudflare.com/kv/concepts/how-kv-works/) · [D1](https://developers.cloudflare.com/d1/)

Persetujuan mencakup **Workers Free saja**. D1 mengikuti paket akun Workers. Kuota Free yang dipublikasikan mencakup 5 juta baris dibaca dan 100.000 baris ditulis per hari. Saat kuota harian tercapai D1 mengembalikan error. Verifikasi paket dan kapasitas akun sebelum membuat resource. Memakai akun Paid, menambah biaya, atau mengubah paket memerlukan konfirmasi pemilik. [Harga dan perilaku kuota](https://developers.cloudflare.com/d1/platform/pricing/)

Cutover memerlukan login website dan koneksi ulang MCP. Transaksi, sesi dan token KV lama tidak diimpor. Format grant baru menggunakan prefiks kriptografis terpisah. Data Story Bible, outline, workspace dan naskah tetap di TW_KV. Konfigurasi PIN dan daftar penulis website yang sudah ada juga tetap di sana. Perubahan daftar penulis dari KV masih tunduk pada propagasi KV.

## Hasil uji

| Skenario | Hasil |
| --- | --- |
| Baseline sesi aktif, dua authorize tumpang tindih | 403 pada formulir pertama. Pesan cocok dengan laporan |
| Miniflare dan D1 lokal | Discovery, state, callback fixture, consent, PKCE S256, exchange, initialize, daftar 10 tool dan get_project_status lulus |
| Penolakan lokal | Cookie hilang/salah, CSRF salah, origin asing, verifier salah, expiry, replay code dan logout lulus. Di luar whitelist menghasilkan 403 dan retry dengan akun yang diizinkan berhasil |
| Paralel dan revokasi lokal | Satu approve dan satu exchange berhasil untuk input yang sama. Refresh bersamaan menghasilkan satu penerbitan dan satu penolakan. Deteksi penggunaan ulang dan revokasi eksplisit menutup keluarga |
| Chromium 156, dua profil sementara | Pada tiap profil dua popup memulai login sebelum callback pertama, menerima dan mengirim cookie sendiri, dan mencapai pembacaan tool. Percobaan berikut dengan sesi website aktif dapat menolak consent |
| Pembatasan cookie | Cookie kontrol pihak ketiga benar-benar diblokir pada profil ketat dan diterima pada profil pembanding. Popup OAuth berhasil pada keduanya |
| Regresi website lokal | Halaman masuk, aset, lima tampilan studio, status, akses privat, penyimpanan Bible/workspace/bab dengan data uji, pengelolaan whitelist, PIN dan logout lulus. Repo awal tidak mendefinisikan suite npm test |
| Production pada saat investigasi | GET kedua metadata 200 dengan issuer dan resource yang sesuai. GET /mcp tanpa bearer 401. Semua pemeriksaan ini baca-saja |
| Chrome, akun Google asli dan Gemini production | Menunggu sesi Gemini terautentikasi, deployment, dan validasi pengguna untuk seluruh variasi profil, popup, retry, paralel, whitelist, dan pembacaan tool |

Jalankan `npm ci`, `npm test`, dan `CHROME_BIN=/path/to/chrome npm run test:browser`. Pengujian browser memakai Node, OpenSSL, Chromium, dan tiga origin HTTPS pada loopback. Google dan klien MCP di pengujian tersebut adalah fixture. Seluruh data tulis uji berada di penyimpanan lokal sementara.

## Deployment dan diagnostik

1. Verifikasi akun target, status Workers Free dan sisa kuota. Baseline sebelum rollout pada commit `821f65db12a4c9875b5304fd2088ffecb091e1fb`: Worker **Version ID** `24a19e25-e1f0-4680-b882-60f1a74b60f5` (Version #6) dan **Deployment ID** `ac5e241a-84d1-4733-807a-80f374ce5ab5`. Simpan pasangan ID tersebut untuk rollback.
2. Gunakan database D1 kosong yang sudah tersedia `the-world-studio` (`e8268c28-0281-414a-bdaa-c046e49364f5`) untuk binding `AUTH_DB` pada `wrangler.jsonc` sesuai konfirmasi pemilik.
3. Jalankan `npx wrangler d1 migrations apply AUTH_DB --remote` untuk database autentikasi itu. Periksa migration history dan keberadaan tabel auth_records. Siapkan cutover tunggal agar dua versi dengan penyimpanan sesi berbeda tidak melayani alur yang sama.
4. Bangun dan uji bundle, lalu deploy lewat mekanisme Worker project. Catat SHA yang benar-benar di-deploy, Version ID dan Deployment ID yang dilaporkan Cloudflare. Repositori mendokumentasikan automatic deployment dari main. Selesaikan binding dan migrasi sebelum merge yang memicu deployment.
5. Untuk jendela validasi, atur variabel `MCP_OAUTH_DIAGNOSTICS=1`. Gunakan Workers Logs dengan filter event `mcp_oauth`. Konfigurasi menonaktifkan invocation logs dan traces. Pastikan sink lain pada akun juga menghindari URL lengkap, query, body, Cookie, Set-Cookie dan Authorization. Hindari ekspor HAR mentah. Setelah pengujian, hapus variabel atau setel ke 0.
6. Pada consent GET dan kegagalan ikatan browser, header `X-OAuth-Correlation` menyediakan ID aman. Cari rangkaian authorize, google_redirect, google_callback, consent_get, consent_post, token dan mcp. Log menyimpan tahap dan alasan, colo, keberadaan cookie, hasil pencocokan, status storage dan expiry ketika diketahui. Alasan cookie_missing, binding_mismatch, tx_missing, tx_expired dan storage_error menghasilkan diagnosis berbeda. Nilai null berarti tahap itu belum memeriksa atribut tersebut. Peristiwa authenticated_http_ok hanya menunjukkan status transport.

## Validasi Gemini dan rollback

Di Chrome, mulai dari aplikasi terhubung Gemini dan gunakan `https://theworld.my.id/mcp`. Pilih akun whitelist, setujui izin baca, kembali ke Gemini, lalu minta **“Gunakan tool get_project_status dari The World dan tampilkan hanya jumlah bab.”** Periksa detail eksekusi tool dan hasil production. Catat waktu, ID korelasi, nama tool, keberhasilan atau alasan gagal, dan Deployment ID. Jangan salin token, cookie atau konten naskah. Ulangi pada profil baru, dengan sesi Google aktif, dengan blokir cookie pihak ketiga, dua popup paralel, koneksi ulang dan satu akun di luar whitelist. Akun di luar whitelist harus ditolak sebelum penerbitan grant.

Jika terjadi regresi setelah deployment, hentikan rollout dan tempatkan rute autentikasi, MCP dan akses privat dalam maintenance sebelum kembali ke Worker berbasis KV. Gunakan Workers → Deployments → Rollback ke **Version ID** yang sudah dicatat, atau `npx wrangler rollback <VERSION_ID_SEBELUM_DEPLOY>`. Periksa Version ID aktif, discovery dan 401 pada MCP tanpa bearer. Pertahankan D1 beserta skemanya. Rollback kode saja dapat mengaktifkan kembali sesi atau token KV lama yang belum kedaluwarsa. Buka kembali akses privat setelah memastikan kredensial lama tidak dapat digunakan kembali atau sesudah versi perbaikan berbasis D1 dipulihkan. Tidak diperlukan rollback database novel.

## Kompatibilitas ChatGPT MCP

Log edge Cloudflare (`Python/3.14 aiohttp/3.14.4`) pada percobaan pembuatan plugin ChatGPT menunjukkan `POST /oauth/register` ditolak dengan HTTP `400` karena `isAllowedMcpRedirectUri()` sebelumnya hanya menerima callback Google Gemini dan loopback lokal. Server kini menambahkan dukungan ketat untuk callback resmi ChatGPT (`https://chatgpt.com/connector_platform_oauth_redirect`, `https://chatgpt.com/connector/oauth/{callback_id}`, dan `https://platform.openai.com/apps-manage/oauth`), mendukung RFC 9207 (`authorization_response_iss_parameter_supported: true` beserta parameter `iss` pada seluruh redirect sukses maupun error), menonaktifkan iklan OIDC semu pada `/.well-known/openid-configuration` (`404`), memvalidasi parameter `resource` pada `/oauth/token`, menambahkan CORS origin resmi `https://chatgpt.com` & `https://platform.openai.com`, serta menyertakan `_meta.securitySchemes` (`oauth2`, scope `mcp:read`) pada kesepuluh tool MCP baca-saja tanpa mengubah koneksi Gemini maupun data novel di `TW_KV`.

## Kompatibilitas Claude (Anthropic) MCP

Untuk mendukung **Claude Custom Connectors** (`claude.ai`, Claude Desktop, Claude Mobile, Cowork), **Claude Code CLI**, maupun integrasi token **Messages API MCP Connector**:

- **Validasi Redirect URI Resmi Claude:** `isAllowedMcpRedirectUri()` kini mengizinkan exact callback `https://claude.ai/api/mcp/auth_callback` serta domain cadangan migrasi `https://claude.com/api/mcp/auth_callback` (tanpa query string, port non-standar, userinfo, ataupun path turunan), tetap mendukung loopback HTTP (`localhost`, `127.0.0.1`, `[::1]`) untuk Claude Code (`http://localhost:<port>/callback`) dan `mcp-remote` (`http://localhost:<port>/oauth/callback`).
- **CORS Web Origin Anthropic:** `ALLOWED_MCP_WEB_ORIGINS` pada `worker/worker.js` kini mengizinkan origin resmi `https://claude.ai`, `https://claude.com`, `https://platform.claude.com`, dan `https://console.anthropic.com` khusus untuk rute discovery, OAuth MCP, dan `/mcp`.
- **Static Claude OAuth Client + DCR + Opt-in CIMD:** Mendukung pendaftaran otomatis via Dynamic Client Registration (`POST /oauth/register`), static client khusus Claude `theworld-claude-mcp` (dapat disesuaikan melalui `MCP_CLAUDE_CLIENT_ID` dan `MCP_CLAUDE_CLIENT_SECRET` bila menggunakan opsi *"Use your own OAuth client"* pada Claude), serta resolusi **Client ID Metadata Document (CIMD)** aman SSRF dan pencocokan loopback RFC 8252 §7.3 (dapat diaktifkan dengan menyetel variabel lingkungan `MCP_CIMD_ENABLED=1`; default `"0"` agar Claude dan ChatGPT memakai DCR stateles terenkripsi tanpa subrequest eksternal tambahan). Seluruh akses tetap baca-saja (`mcp:read`) dan dibatasi ketat ke whitelist Google `GOOGLE_ALLOWED_EMAILS`.

