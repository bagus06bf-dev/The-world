# THE WORLD STUDIO — MASTER PROJECT REFERENCE

**ID:** TWS-MPR-001  
**Versi:** 1.0  
**Checkpoint:** 29 November 2026  
**Status:** Pengembangan aktif; kandidat Phase 5C diblokir untuk staging/live, remediasi Phase 5C-R2 sedang menjadi tugas Antigravity.  
**Pemilik keputusan:** Pemilik proyek (pengguna).  
**Fungsi dokumen:** Referensi konteks pengembangan aplikasi untuk AI dan kolaborator. Dokumen ini bukan pengganti canon novel, source code, manifest ekspor, atau hasil pengujian aktual.

## 1. Visi dan tujuan

The World Studio adalah aplikasi web privat untuk mengelola produksi novel The World secara terintegrasi. Sistem dirancang sebagai ruang kerja penulis, pusat pengetahuan canon, dan platform multi-agent AI yang membantu penulisan, penyuntingan, pemeriksaan konsistensi, serta audit kualitas. Tujuan utama adalah menghasilkan novel berkualitas tinggi dengan kesinambungan ratusan bab, bukan sekadar membuat chatbot atau generator teks generik.

Aplikasi harus mendukung penggunaan melalui HP Android dan desktop. AI membantu pekerjaan penulis, tetapi tidak memiliki otoritas untuk mengesahkan canon, mengubah naskah final, menghabiskan dana tanpa batas, atau menerbitkan perubahan production tanpa persetujuan pemilik.

Prioritas produk: kualitas narasi, konsistensi canon, kendali biaya, kerahasiaan karya, kemudahan penggunaan, dan kemampuan pemulihan sistem. Hindari siklus audit berulang apabila tidak ada risiko material baru; gunakan pengujian regresi untuk mempertahankan perbaikan.

## 2. Konteks novel dan hierarki sumber

- Novel: The World; target outline induk 550 bab, panjang target 3.000–5.000 kata/bab, multiple third-person limited.
- Sumber canon aktif yang telah disahkan pemilik: Final Master Story Bible v1.19 dengan arsitektur modular V1–V10, termasuk First Life Knowledge Register (FLKR). Jangan menyamakan versi canon dengan versi aplikasi.
- Volume 1 adalah fondasi identitas, pengetahuan, dan batas karakter utama. Referensi V1 harus dipertahankan dalam penyusunan outline; pengetahuan kehidupan pertama tidak boleh dianggap hilang tanpa dasar canon. FLKR mencakup 95 kategori inventaris pengetahuan; detail spesifik yang belum ditetapkan tidak boleh dikarang sebagai fakta.
- Sumber penulisan: Final Master Story Bible yang disahkan, Outline Induk 550 Bab, Pedoman Gaya, Pedoman Kendali Diksi, serta naskah yang sudah disahkan. Google Drive dan Notion merupakan sumber kerja canon. Jika terdapat konflik, periksa versi dan keputusan pengesahan pemilik, jangan diam-diam memilih atau mengubah fakta.
- Status yang pernah dilaporkan pada aplikasi/MCP production: canon v1.18, 550 chapter cards, checkpoint N001, inventaris manuscript 0/550, sedangkan produksi novel telah mencapai sekitar Bab 328. Ini adalah catatan ketidaksinkronan terdahulu, bukan hasil pembacaan terbaru. Bab 329 pernah menjadi target persiapan. Perlu rekonsiliasi data sebelum sistem digunakan untuk produksi novel nyata.
- File `data/bible.md` kandidat dipertahankan tanpa perubahan selama pengembangan Phase 5A–5C. Hash yang dilaporkan: `54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`. Hash tersebut membuktikan identitas snapshot jika diverifikasi, bukan bahwa snapshot sudah merupakan canon v1.19 terbaru.

## 3. Pembagian tanggung jawab

| Peran | Tanggung jawab |
|---|---|
| Pemilik proyek | Product owner, penentu arah, pengesahan canon, persetujuan perubahan berisiko, biaya dan rilis |
| ChatGPT / GPT-6.2 | Partner perancang sistem, spesifikasi, koordinasi pengembangan, evaluasi laporan dan perencanaan benchmark |
| Antigravity / Gemini 4 Hydrogen Extra | Developer utama saat ini; implementasi, debugging, build, regression test, dokumentasi dan checkpoint |
| Antigravity / Gemini 4 Neon Extra | Reviewer independen; pemeriksaan source code, adversarial tests dan verifikasi penutupan temuan |
| Carbon/Argon atau model lain | Opsional sebagai reviewer alternatif; bukan bagian wajib workflow |

Pembagian model merupakan strategi kerja yang diusulkan dan digunakan pada fase ini, bukan ranking kemampuan universal. Hydrogen dan Neon bekerja pada workspace pengembangan yang sama dengan pemisahan implementasi dan review. Jangan mempercayai klaim PASS hanya berdasarkan jumlah test; periksa makna assertion dan bukti reproduksi.

## 4. Arsitektur produk

### 4.1 Komponen fungsional

- UI Foundation dan dashboard aplikasi: navigasi, antarmuka responsif, status sistem.
- Writing Studio: pengelolaan outline, chapter, manuscript, konteks penulisan, revisi dan persetujuan.
- Canon Knowledge Engine: memilih konteks canon relevan berdasarkan chapter card, volume, timeline, batas pengetahuan dan aturan narasi; menolak konteks yang tidak mencukupi.
- AI Agent Panel: eksekusi workflow dan tampilan hasil masing-masing agen.
- AI Control Center: pengelolaan model/provider, mode eksekusi, budget, usage, cost ledger, emergency stop dan reconciliation.
- AI Orchestrator: koordinasi stage, konteks, policy enforcement, idempotency, reservation, validasi output, provenance hasil.
- AI Model Benchmark: pengujian kemampuan dan biaya model berdasarkan peran, terpisah dari smoke test konektivitas.
- Google OAuth dan 10 MCP tools read-only: kontrak yang harus dipertahankan selama pengembangan; jangan memperluas hak akses tanpa persetujuan.

### 4.2 Multi-agent workflow

Target desain terdiri dari lima peran: planner/orchestrator, Author Agent, Canon Guardian, Editor Agent dan Auditor Agent. Nama dan kontrak role planner belum dipastikan sebagai agen inference terpisah pada implementasi terbaru; periksa source code sebelum mengubahnya.

Alur target: outline + canon relevan → rencana kerja → draft Author → validasi Canon Guardian → revisi Editor → audit Auditor → persetujuan manusia. Setiap stage menggunakan sumber canon dan batas pengetahuan tokoh yang sesuai. Pisahkan deterministic findings, model findings dan simulation findings. Tidak boleh menganggap hasil mock sebagai hasil AI nyata. Output revisi merupakan usulan hingga disahkan manusia.

### 4.3 Infrastruktur teknis

| Komponen | Keterangan |
|---|---|
| GitHub | `bagus06bf-dev/The-world`, sumber production lama, terakhir dilaporkan public |
| GitLab | `bagus-web-technology-group/the-world`, Project ID `89601251`, private, disiapkan sebagai backup/tujuan penyimpanan kandidat |
| Production domain | `https://theworld.my.id` |
| Cloudflare Worker production | `the-world-studio` |
| D1 production | `the-world-studio`, binding `AUTH_DB` |
| KV production | `THE_WORLD_STUDIO_KV`, binding `TW_KV` |
| R2 | `theworldstudio`, pernah ditemukan tanpa binding aktif pada Worker |
| AI Control DB | `AI_CONTROL_DB`, belum ditemukan terpasang pada production dalam audit terakhir |
| Frontend | HTML/CSS/JavaScript, direktori `./public` dengan allowlist 14 file pada kandidat Phase 5C |
| Backend | Cloudflare Workers, modul JavaScript dan server lokal `server.js` |
| Deployment tooling | Wrangler, `wrangler.jsonc`, `wrangler.testing.jsonc`, `wrangler.staging.jsonc` |
| Development tools | Antigravity, sebelumnya Google AI Studio; Git bundles untuk portabilitas checkpoint |
| AI provider awal | OpenRouter; direct providers tidak boleh aktif dalam eksperimen sampai kebijakan privasi dapat dibuktikan |

File utama: `worker/worker.js`, `worker/ai-orchestrator.js`, `worker/ai-providers.js`, `worker/ai-control-store.js`, `worker/ai-benchmark.js`, `worker/ai-smoke.js`, `worker/canon-knowledge-engine.js`, `worker/oauth.js`, `worker/auth-store.js`, `worker/mcp-tools.js`, `js/ai-agent-panel.js`, `js/ai-control-center.js`, `js/storage.js`, `scripts/build-public-assets.mjs`, `scripts/seed-staging-synthetic.mjs`.

## 5. Checkpoint teknis dan status aktual

Penting: status berikut berasal dari laporan Antigravity dan audit konektor sebelumnya. Hasil lokal belum berarti rilis production; source code kandidat terbaru belum diverifikasi langsung oleh ChatGPT. Jangan memperlakukan checkpoint lokal sebagai branch remote yang sudah tersedia.

| Fase | Status yang dilaporkan | Checkpoint |
|---|---|---|
| Phase 1 | UI Foundation, implementasi lokal | `c33671ab144255befdc98ee3662b4f25c107b291` |
| Phase 2 | Writing Studio, implementasi lokal | `9b55fc17c998b78225b63b7b0016df897215596a` |
| Phase 3 | AI Agent System, implementasi lokal | `6f6e5cfe0910d2f995c4bb9d9bd5c09f4ec98fbb` |
| Phase 4 | AI Engine, implementasi lokal | `dc23b51fe32e6c47a757b2f2eec6640ee25afea1` |
| Phase 5A | Provider Readiness, implementasi lokal | `e9241eb14723ea6c2018ffaf5927967217cc47f8` |
| Hardening R1 | 52/52 tests dilaporkan | `41225d22949f9227a1337d6563a649c83f21104f` |
| Hardening R2 | 60/60 tests dilaporkan | `313952b956604a80953dbf93c69c2909e12446cf` |
| Phase 5B | Controlled AI Integration, 66/66 tests | `f334bd331f5206e33de0eb702e94d128a6c1781f` |
| Phase 5C | Staging Readiness, 72/72 tests | `1395ba997d097abc8ba2df7d0e76627378dfa446` |
| Phase 5C-R | Neon independent review: BLOCKED | 10/10 skenario cacat direproduksi; 13 temuan |
| Phase 5C-R2 | Instruksi remediasi disusun; hasil Hydrogen belum diterima | Branch usulan `fix/tw-ui-ai-001-phase5c-security` |

Versi kandidat terakhir: `v1.29-phase5c-staging-ready`. Branch lokal `feat/tw-ui-ai-001-phase5c`, tag `checkpoint-tw-ui-ai-001-phase5c`. Versi kandidat tersebut **belum layak staging/live** berdasarkan review independen. Tidak boleh menganggapnya READY hanya karena 72 regression tests lulus.

Production GitHub `main` terakhir dilaporkan pada `51e6cc42c5429e7e08d7d5a51e56912ebe5bc45c`. Worker production terakhir diaudit sebagai v11 (`4bdb7cab`, ID singkat); belum ada deployment Phase 5C. Branch lokal `feat/tw-ui-ai-001-phase1` berbeda dari branch GitHub lama `feat/tw-ui-ai-001-phase-1`. Merge base kandidat dan main `7253422`; review Neon melaporkan sembilan konflik merge, meskipun modul OAuth/auth-store dan migrasi autentikasi sesuai. Jangan merge otomatis atau force-push.

Rekonstruksi riwayat Git dilakukan karena bundle AI Studio awal memerlukan prerequisite yang tidak tersedia. SHA historis AI Studio (antara lain `db9c6ad` dan `e494529`) berbeda dari SHA hasil rekonstruksi; gunakan checkpoint hasil rekonstruksi dan manifest yang sesuai. Pertahankan histori asli yang tersedia dan dokumentasikan pemetaan.

### Artefak Phase 5C yang dilaporkan

| File di `exports/` | Ukuran (byte) | SHA-256 |
|---|---:|---|
| `tw-ui-ai-001-phase5c.patch` | 154396 | `3372fb27b67217b6d7062d7b0a073e493e518038227e154f63f4ff3cbda74d29` |
| `tw-ui-ai-001-all-phases.patch` | 2171672 | `a9f9c1584f3ae3d185ea498565d413d00a1a166134fa801421b994ed9ef3ef51` |
| `tw-ui-ai-001-all-phases.bundle` | 1079649 | `e2d772105ca5e2d7aa2039c51f105de5c8f5b01acc9247a4b571416c67cd55e4` |

Manifest: `exports/tw-ui-ai-001-export-manifest.json`. Bundle dilaporkan self-contained dengan 13 refs dan clone diff 0. Artefak masih berada di workspace Antigravity menurut laporan; akses atau unggahan ke GitLab belum dikonfirmasi. Verifikasi kembali checksum dan refs sebelum impor. Dokumentasi kandidat: `docs/tw-ui-ai-001-phase5c-staging.md`.

## 6. Keputusan keamanan yang wajib dipertahankan

### 6.1 Trust boundary dan inference gateway

Semua jalur berbayar (workflow agen, benchmark, smoke test, adapter) wajib melewati Central AI Security Gateway yang server-authoritative. Frontend hanya mengirim input yang diizinkan, bukan pricing, policy, routing metadata, reservation TTL atau otorisasi inference. Validasi autentikasi, CSRF, schema, rate limit, emergency stop, fitur live, model/provider, pricing, ZDR dan budget sebelum dispatch. Otorisasi internal terikat pada request, model, provider dan reservasi yang valid. Cek ulang kebijakan di stage yang relevan.

Jangan mempercayai `configOverride`, `verifiedByServer`, `strictZdrProviders`, `modelMetadata`, `pricingUsdPerMillion`, `bypassDedup`, `reservationTtlMs` atau input sejenis dari HTTP client sebagai fakta server. Perubahan policy hanya melalui jalur administratif yang sah, tidak melalui workspace umum.

### 6.2 Batas anggaran OpenRouter

- Dana eksperimen awal yang pernah disetujui: USD 5. Saldo aktual perlu diverifikasi sebelum paid inference.
- Maksimum USD 1/hari; USD 5 total global lifetime eksperimen, tidak reset bulanan atau saat `experiment_key` berubah; USD 0,50 keseluruhan workflow; USD 0,05 kumulatif smoke test yang disetujui (termasuk dalam batas global).
- Gunakan atomic reservation dan idempotency lintas instance, worst-case estimate konservatif, tarif terverifikasi server, actual/estimated/uncertain cost yang konsisten.
- Lifecycle reservasi: reserved → dispatched → pending_reconciliation → settled/partial_failed/released sesuai kondisi yang sah. Jangan melepas in-flight atau menghapus biaya pasti. Late settlement harus tetap dicatat; reconciliation idempotent dan terikat fingerprint.
- Timeout/502/504 pasca-dispatch dengan biaya tidak pasti: hentikan workflow dan tahan pagu konservatif; jangan retry otomatis yang menggandakan biaya. Gunakan token aktual jika tersedia; biaya nol yang tidak konsisten dengan tarif/penggunaan perlu estimasi atau rekonsiliasi.
- Gunakan spending limit provider sebagai pertahanan tambahan jika tersedia. Kontrol internal bukan jaminan mutlak terhadap tagihan provider.
- Semua `AI_LIVE_*` tetap false sampai persetujuan eksplisit. API key hanya server-side secret, jangan dimasukkan ke chat, frontend, source code, bundle atau log.

### 6.3 Privasi

- ZDR ketat, fail-closed jika metadata hilang, kedaluwarsa, ambigu atau tidak dapat diverifikasi. Validasi per stage dan endpoint; gunakan intersection allowlist dan endpoint yang terverifikasi memenuhi kebijakan. Tidak ada fallback di luar intersection.
- Safety Retention ditolak dalam eksperimen ini. Jangan memperlakukan label ZDR yang masih mengizinkan retensi keselamatan sebagai setara dengan ZDR ketat.
- Direct providers dinonaktifkan sampai ada bukti pemenuhan kebijakan. `store:false` saja tidak membuktikan ZDR.
- Cache privacy metadata harus objektif, terpisah antara strict ZDR dan Safety Retention, memiliki freshness yang dapat diperiksa.
- Jangan menyimpan plaintext manuscript, proposedText atau diff dalam ledger/idempotency cache secara default. Simpan metadata minimal, hash dan audit trail yang sudah direduksi; tentukan retensi/cleanup yang aman.
- Staging hanya memakai fixture sintetis server-controlled. Jangan mengirim canon/naskah asli pada smoke test atau benchmark awal. Jangan menyalin token, session atau OAuth production ke staging.

## 7. Register temuan independen yang masih terbuka

Reviewer Neon terhadap commit `1395ba9` melaporkan 3 Critical, 6 High, 3 Medium dan 1 Low. Sepuluh skenario ADV-01–ADV-10 berhasil mereproduksi cacat: PASS di suite tersebut berarti reproduksi berhasil, bukan bahwa sistem aman. Bukti detail berupa lokasi baris dan reproduksi tersedia dalam laporan Phase 5C-R. Jangan menganggap temuan berikut tertutup sebelum hasil remediasi dan verifikasi diterima.

| ID | Temuan | Kriteria penutupan |
|---|---|---|
| CRIT-01 | Benchmark mempercayai metadata/config klien dan melewati pricing, emergency stop, feature flag, rate limit dan aggregate cap | Strict input allowlist, gateway wajib, pricing server, cap lintas kandidat, uji negatif |
| CRIT-02 | Rekonsiliasi prematur melepas reservasi dispatched dan menghapus biaya aktual | Tolak in-flight reconciliation, biaya pasti monotonic, late settlement atomik, ledger konsisten |
| CRIT-03 | ZDR fail-open, provider Safety Retention dapat lolos, metadata klien dapat dipalsukan | Fail-closed, server metadata, strict endpoint intersection, blokir Safety Retention |
| HIGH-01 | Privasi multi-stage hanya diperiksa pada model pertama | Verifikasi setiap stage sebelum reservasi/dispatch |
| HIGH-02 | Cache ZDR tercampur dengan Safety Retention; direct provider dianggap compliant tanpa bukti | Cache objective, invalidasi metadata lama, direct provider ditolak |
| HIGH-03 | `configOverride` dan PUT workspace menimpa server policy | Hilangkan override HTTP, pertahankan konfigurasi AI pada jalur workspace umum |
| HIGH-04 | Smoke cap tidak kumulatif, katalog dipotong 100 model, pembacaan usage salah | Atomic cumulative cap USD 0,05, lookup lengkap, token aktual root field |
| HIGH-05 | 504 diretry dan dilepas nol; reported cost nol dipercaya | Pending reconciliation pasca-dispatch, tidak retry otomatis, konservatif saat cost nol anomali |
| HIGH-06 | Seed sintetis tidak cocok parser/schema, SYNTHETIC_ONLY kosmetik, staging tanpa akses aman, PIN setup takeover, fallback GitHub | Fixture valid, enforcement runtime, fail-closed auth, Access + OAuth khusus staging, no runtime GitHub fallback |
| MED-01 | Sembilan konflik merge, canon dan exports berada dalam histori public | Rekonsiliasi lokal tanpa mengubah main, private backup, rencana pembersihan histori setelah cutover; jangan rewrite aktif |
| MED-02 | Benchmark heuristik mudah di-gaming, verdict salah lolos, skor biaya bias | Pisahkan conformance dari kualitas novel, expected verdict, negative control, rubric naratif, skor biaya terpisah |
| MED-03 | Idempotency cache menahan plaintext naskah; klien dapat memanipulasi dedup/TTL | Metadata minimum atau solusi penyimpanan yang aman; server-controlled TTL/dedup |
| LOW-01 | Rate limit PIN per isolate dan rotasi experiment key mereset pagu | Nonaktifkan PIN staging atau rate limit persisten; global lifetime cap wajib (prioritas dinaikkan untuk finansial) |

## 8. Tugas aktif: Phase 5C-R2

Instruksi remediasi sudah disusun untuk Hydrogen Extra. Cakupan: seluruh 13 temuan dalam satu putaran, bukan tambal sulam. Implementasi Central AI Security Gateway, atomic budget/ledger, ZDR per stage, privacy cache, staging isolation, benchmark quality separation, Git reconciliation plan. Tambahkan migrasi lokal jika diperlukan.

Acceptance criteria:
- Pertahankan 72 regression tests dan masukkan 10 skenario adversarial Neon sebagai security regression permanen. Assertion baru harus membuktikan eksploitasi ditolak, bukan menghapus skenario atau melemahkan tes.
- Uji tambahan: global lifetime cap lintas key/bulan; aggregate workflow dan benchmark; smoke cap paralel/berulang; late settlement; metadata ZDR unavailable/expired; per-stage privacy; manipulasi client policy; synthetic-only; unauthenticated PIN setup; adapter authorization; actual token accounting; retensi plaintext.
- Build, lint, regression, adversarial, browser, local migrations dan Wrangler dry-run. Semua AI_LIVE_* false, mocked provider responses, fixture sintetis, biaya API nol.
- Buat commit baru, tag, manifest, self-contained bundle dan tabel penutupan 13 temuan (lokasi, bukti tes, residual risk). Pertahankan branch/tag lama dan hash canon. Jangan push atau deploy.
- Neon Extra kemudian memverifikasi penutupan secara terfokus; jangan mengulang seluruh audit kecuali muncul risiko material baru. Critical/High terbuka = BLOCKED. MED-03 dan global budget juga harus selesai sebelum live; kualitas benchmark harus dibuktikan sebelum pemilihan model.

## 9. Staging dan urutan rilis

Resource yang direncanakan (belum diprovision berdasarkan laporan Phase 5C):
- Worker `the-world-studio-staging`.
- D1 `the-world-auth-staging` → `AUTH_DB`.
- D1 `the-world-ai-control-staging` → `AI_CONTROL_DB`.
- KV `THE_WORLD_STUDIO_STAGING_KV` → `TW_KV`.
- Static assets `./public` → `ASSETS`; ENVIRONMENT=staging; SYNTHETIC_ONLY=true.
- `workers_dev:false` dan route kosong pada kandidat Phase 5C adalah blocker akses; usulan reviewer adalah hostname staging terpisah yang dilindungi Cloudflare Access, OAuth khusus staging, dan pemeriksaan konflik wildcard route production. Jangan membuat route sebelum persetujuan.
- Migrasi lokal telah dilaporkan lulus untuk `0001_records.sql`, `0001_ai_control.sql`, `0002_sec09_10_11_hardening.sql`; migrasi lanjutan belum dikonfirmasi. Jangan menerapkan migrasi remote sebelum persetujuan dan verifikasi resource ID.
- Fixture awal Project Merpati/N001 ternyata belum sesuai parser dan field chapter; perbaikan wajib membuktikan canon context tidak blocked. Gunakan fixture server-controlled, bukan sekadar marker teks yang dapat dipalsukan.

Roadmap sesudah remediasi (penamaan fase merupakan usulan koordinasi):
1. Phase 5C-R2: remediasi Hydrogen, verifikasi terfokus Neon.
2. Phase 5D: simpan checkpoint ke GitLab private (push selektif setelah izin); provision dan deploy staging terisolasi setelah izin. Verifikasi akses staging, auth, bindings, migration, seeding, UI/MCP yang relevan. Live tetap OFF.
3. Phase 5E: OpenRouter live smoke test setelah persetujuan biaya, secret staging, kontrol provider, dan validasi endpoint/pricing terbaru. Kandidat yang dilaporkan: `openai/gpt-4.1-nano` melalui `azure`, tarif laporan USD 0,10/1M input dan USD 0,40/1M output, estimasi smoke sekitar USD 0,0011. Angka dan status ZDR bersifat dinamis; verifikasi ulang sebelum inference. Pagu kumulatif USD 0,05, data sintetis, matikan live kembali setelah tes.
4. Phase 6: AI Model Benchmark v1.0, spesialisasi model dan workflow agen berdasarkan hasil nyata.
5. Phase 7: production release, backup yang diperlukan, rekonsiliasi Git, canon/data, pengujian restore dan cutover private terkontrol.

## 10. The World Studio AI Model Benchmark — TW-BENCH-001

Tujuan: menemukan kombinasi model yang tepat untuk penulisan novel, bukan memenangkan benchmark coding atau kecerdasan umum. Rancangan awal meliputi delapan keluarga AI, lima peran agen, dua belas kriteria evaluasi dan anggaran USD 5; daftar model dan bobot final harus mengikuti spesifikasi yang disahkan, bukan asumsi. Phase 5C memiliki SYN-01 sampai SYN-05, tujuh kapabilitas (author, guardian, editor, auditor, context adherence, structured output, cost efficiency). Reviewer menemukan scoring saat ini belum valid sebagai ukuran mutu novel.

Pisahkan tiga jenis pengujian:
- Smoke test: konektivitas, routing, ZDR, output terstruktur, usage/cost, error handling. Tidak menentukan kualitas penulis.
- Contract conformance: fixture mikro dengan expected verdict, negative controls, pelanggaran canon/timeline, validasi bukti, deteksi repetisi, output schema. Mock hanya menguji infrastruktur.
- Novel writing quality: adegan sintetis yang representatif, evaluasi blind bila memungkinkan, rubric kualitas prosa, POV, pacing, dialog/subteks, karakterisasi, kontinuitas, diksi, emosi, kualitas revisi, kepatuhan konteks dan kemampuan mengenali ketidakpastian. Uji panjang yang realistis untuk target bab ketika anggaran memungkinkan. Pisahkan kualitas dari cost efficiency; catat biaya/token aktual dan ketidakpastian. Jangan menetapkan pemenang berdasarkan mock atau sekadar regex.

Model discovery, model IDs, pricing, context limits dan endpoint retention berubah; verifikasi metadata resmi saat menjalankan eksperimen. Pemilihan akhir model berdasarkan peran dan hasil nyata, bukan reputasi keluarga model. Seluruh pengujian berbayar membutuhkan otorisasi pemilik dan cap global yang sama.

## 11. GitHub, kerahasiaan dan backup

Insiden GitHub November 2026: akun sempat dibatasi, password direset, sebagian otorisasi aplikasi dicabut. Pemilik melaporkan akun normal kembali; konektor sebelumnya berhasil membaca repository. Password, 2FA, recovery codes dan passkey sudah ditangani menurut percakapan. Tidak ada kesimpulan pasti tentang penyebab insiden. Nama author alternatif pada commit telah dijelaskan pemilik sebagai identitas email keluarga, bukan bukti akses asing.

Audit SEC-02 sebelumnya melaporkan tujuh repository, 17 branch, 219 file snapshot main cocok dengan arsip ZIP, tidak ada tag remote saat audit. Tiga public: The-world, aksara, amatsukagami-canon-observatory. Empat private: aries-reporting-web, the-world-bible-web, aegis-crypto-ai, BAGUS-ASMI-SETIAN. ZIP main tidak mencakup seluruh branch/riwayat. Pemindaian kredensial awal bukan bukti seluruh histori bebas secret.

Risiko The World: GitHub public memuat `data/bible.md` dan exports, termasuk histori. Worker production lama bergantung pada GitHub raw main untuk data/aset. **Jangan menjadikan GitHub private sekarang tanpa memverifikasi dan memutus ketergantungan production.** Kandidat Phase 5B/5C telah mencoba immutable assets dan private KV bible; reviewer menemukan fallback yang masih ada dan staging belum aman. Jangan push materi privat atau bundle ke GitHub public. Setelah kandidat aman, backup privat, deploy terkontrol, verifikasi runtime tanpa GitHub raw, baru lakukan perubahan visibilitas. Perubahan private tidak menarik kembali salinan yang sebelumnya mungkin sudah diunduh.

Backup yang sudah tersedia menurut audit:
- Drive folder `Github emergency backup`: https://drive.google.com/drive/folders/15ziCd2EPRri9fejGLcbja2vFHodf9Lgg — tujuh ZIP GitHub dan checksum; terdapat pula ZIP AI Studio terpisah.
- Cloudflare Production Backup: https://drive.google.com/drive/folders/1Ft1Tre59XOm_iDmqtF3f6add5UqJz01k — struktur 10 folder, izin owner-only dilaporkan terverifikasi.
- Manifest Cloudflare: https://drive.google.com/file/d/186BxLlsb3JqPVo-Ba7mDPjBz1aPAfj8S/view — inventaris versi, deployment dan resource, bukan backup source/data lengkap.
- GitLab private project: https://gitlab.com/bagus-web-technology-group/the-world — terakhir belum berisi kandidat; Git mirror/push masih pending.

BKP-CF-001 siap bersyarat. BKP-CF-002 sampai 007 belum tuntas; Worker source export, D1/KV/R2 encrypted backup, restore validation masih tertunda. Kunci enkripsi production yang dikelola pemilik belum tersedia. Jangan ekspor data sensitif tanpa jalur enkripsi yang disepakati. Backup production yang diperlukan tetap menjadi syarat sebelum perubahan production berisiko, tetapi bukan penghalang implementasi lokal atau staging sintetis yang benar-benar terisolasi.

Catatan infrastruktur lain (bukan fokus pengembangan utama): audit menemukan lima Worker, tiga D1, satu KV, dua R2, satu Pages project. Aksara pernah memiliki beberapa secret sebagai Plain Text; dua kemudian dilaporkan dipindah ke Secret Text, OPENAI_API_KEY masih Plain Text saat audit terakhir. Supabase Aries production dan staging dilaporkan INACTIVE. Jangan mengubah proyek lain dalam tugas The World Studio tanpa izin terpisah.

## 12. Aturan operasional untuk AI yang melanjutkan proyek

1. Mulai dari checkpoint dan tugas aktif terbaru; jangan mengulang Phase 1–5C atau audit backup tanpa alasan teknis.
2. Bedakan usulan, implementasi lokal, hasil tes yang dilaporkan, verifikasi independen, remote Git, staging aktif, dan production aktif.
3. Jangan mengubah canon, manuskrip yang sudah disahkan, kontrak Google OAuth atau 10 MCP read-only tools tanpa otorisasi.
4. Jangan push/merge main, force-push, rewrite history, mengubah visibility, provisioning cloud, deploy, remote migration, mengaktifkan provider atau menggunakan kredit API tanpa persetujuan yang relevan.
5. Jangan meminta atau menampilkan API key, password, recovery codes, OAuth secrets atau token. Gunakan secret manager dan mekanisme pemilik yang aman.
6. Semua paid inference wajib tunduk pada persetujuan, cap biaya, privacy policy dan gateway yang sama. Gunakan synthetic fixtures selama fase awal.
7. Utamakan regresi dan bukti reproduksi; jangan melemahkan assertion, menyamakan mock dengan live, atau mengklaim hasil belum diuji sebagai PASS.
8. Setiap laporan fase: baseline/branch/commit, perubahan substansial, pengujian aktual, hasil canon integrity, biaya, blocker/residual risk, artefak, tindakan pemilik. Jangan menambahkan tahap birokratis tanpa kebutuhan.
9. Bila terjadi konflik antar sumber, pertahankan sumber asli, sebutkan konflik, minta keputusan hanya jika berpengaruh pada canon, keamanan, biaya atau production. Ambil keputusan teknis reversibel yang aman jika tidak memerlukan persetujuan.
10. Update dokumen referensi ini setelah checkpoint penting; pertahankan riwayat versi. Canon dan source code tetap berada pada sumber otoritatif masing-masing.

## 13. Resume checkpoint untuk percakapan berikutnya

**Tugas aktif:** TW-UI-AI-001 Phase 5C-R2 Centralized Security Remediation. Hydrogen Extra sedang mengerjakan instruksi remediasi yang mencakup 13 temuan Neon. Hasilnya belum diterima pada saat dokumen ini dibuat. Baseline `1395ba997d097abc8ba2df7d0e76627378dfa446`; `main` terakhir dilaporkan `51e6cc42`. Status rilis BLOCKED. Seluruh AI_LIVE_* harus false. Jangan aktifkan staging/live atau mengubah GitHub visibility sampai gate yang sesuai terpenuhi.

**Langkah berikutnya:** baca laporan Hydrogen, periksa tabel closure dan bukti regresi, minta Neon melakukan verifikasi terfokus. Bila lulus, lanjutkan penyimpanan checkpoint privat, staging sintetis, dan smoke test terbatas sesuai persetujuan. Tujuan akhirnya tetap Writing Studio yang mampu menjalankan agen AI berkualitas untuk produksi novel, bukan sekadar menyelesaikan audit infrastruktur.

## 14. Basis penyusunan dan keterbatasan

Referensi ini disusun dari percakapan proyek hingga 29 November 2026, laporan Antigravity Phase 5A Hardening Round 2, Phase 5B, Phase 5C, laporan independent review Phase 5C-R, instruksi remediasi Phase 5C-R2, serta rangkuman audit GitHub/Cloudflare/Drive sebelumnya. Tidak ada pembacaan ulang live repository atau pengujian source code dalam penyusunan dokumen ini. Status dinamis, saldo, deployment, permission dan resource ID perlu diperiksa kembali sebelum tindakan. Tidak ada nilai secret, isi manuscript atau teks lengkap canon dimasukkan. Dokumen tidak mengesahkan perubahan canon maupun mengizinkan tindakan production.
