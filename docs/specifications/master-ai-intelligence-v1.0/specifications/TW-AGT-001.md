# TW-AGT-001 — Master AI Agent Architecture v1.0

Project Owner mengesahkan baseline arsitektur ini pada 29 November 2026 bersama [TW-AGT-002](tw-agt-002-context-engineering-v1.0.md). Enam prinsipnya adalah canon-first, role specialization, model independence, context intelligence, independent verification, dan human sovereignty.

## Registry dan kewenangan

| ID | Peran | Tanggung jawab dan izin |
| --- | --- | --- |
| AGT-01 | AI Director | Mengurai tugas, merencanakan strategi, memilih kebutuhan konteks, mendelegasikan tahap, mengendalikan revisi dan anggaran, serta mengeluarkan temuan, memblokir atau mengeskalasi workflow. Keputusan yang bisa dihitung dijalankan secara deterministik. |
| AGT-02 | AI Author | Membaca konteks yang diizinkan dan mengusulkan prosa, adegan, karakterisasi, dialog dan subteks, emosi serta kesinambungan. Target bab 3.000–5.000 kata memakai orang ketiga terbatas dengan POV yang jelas per adegan. Author dapat merevisi usulannya sendiri dan mengusulkan detail kreatif dalam batas yang disetujui. |
| AGT-03 | Canon Guardian | Membaca bukti yang berwenang, memeriksa canon, timeline, lintas volume, POV, pengetahuan karakter, FLKR dan kontinuitas. Guardian mengeluarkan temuan dengan rujukan, memblokir workflow, dan mengusulkan koreksi. |
| AGT-04 | AI Editor | Membaca draf dan panduan editorial, menyunting struktur, kalimat, diksi, dialog dan emosi sambil mempertahankan gaya dan substansi canon. Editor mencatat temuan dan mengusulkan revisi. |
| AGT-05 | AI Auditor | Membaca bukti audit yang diizinkan, menilai artifact secara independen, memeriksa lintas dokumen dan resolusi temuan, mendeteksi regresi, menetapkan verdict kualitas, memblokir workflow dan meminta koreksi. |

Hak persetujuan canon dan manuscript final, pengubahan anggaran dan kebijakan privasi, serta tindakan atas manuscript yang telah disahkan dilindungi dari seluruh agent. Project Owner memegang keputusan akhir.

Profil berversi memuat `agentId`, `role`, `roleVersion`, `mission`, `responsibilities`, `capabilities`, `prohibitedActions`, `requiredContext`, `optionalContext`, `inputSchema`, `outputSchema`, `modelRequirements`, `validationRules`, `qualityCriteria`, `escalationRules` dan `permissionSet`. Instruksi umum, konstitusi, instruksi peran dan konteks tugas ditangani sebagai lapisan berbeda. `ContextPackage/1.0`, `StageHandoff/1.0` dan profil peran dapat dikembangkan pada TW-AGT-003 sampai TW-AGT-007.

## Konstitusi agent

| ID | Ketentuan | Penegakan dalam fondasi |
| --- | --- | --- |
| AC-01 | Project Owner merupakan otoritas tertinggi. | Keputusan review memerlukan identitas pemilik dari server dan artifact yang sedang ditinjau. |
| AC-02 | Canon yang disahkan mengikat seluruh agent. | Registry versi, kelas otoritas, snapshot dan Context Validation Gate. |
| AC-03 | Fakta yang belum ditetapkan tidak boleh dianggap canon. | Status, domain bukti dan validasi klaim terstruktur. |
| AC-04 | Agent bekerja dalam batas kewenangannya. | Allowlist peran untuk rencana, akses, eksekusi tahap, temuan dan mutasi artifact. |
| AC-05 | Konflik sumber wajib diungkapkan. | Konflik material dicatat dengan provenance dan memblokir workflow. |
| AC-06 | Revisi merupakan usulan sebelum disetujui. | Artifact diberi versi, hash, sumber, stage dan status `PROPOSED`. |
| AC-07 | Temuan faktual wajib memiliki bukti. | Temuan canon dan material membutuhkan referensi dari snapshot tahap. |
| AC-08 | Ketidakpastian tidak boleh disamarkan. | Status sumber, batas pengetahuan, bukti yang hilang dan keterbatasan simulasi terlihat dalam paket. |
| AC-09 | Seluruh inference wajib melalui Central AI Security Gateway. | Gateway memeriksa paket asli dari compiler, aksi, task, snapshot, handoff, izin provider dan anggaran. |
| AC-10 | Agent tidak boleh mengabaikan batas anggaran. | Compiler mengalokasikan konteks, output dan overhead. Gateway memeriksa kembali input efektif. Batas USD R3 dipertahankan. |
| AC-11 | Output simulasi harus dibedakan dari output model nyata. | Tahap deterministik dan simulasi memakai penanda berbeda. Skor sastra simulasi selalu kosong. |
| AC-12 | Manuscript yang disahkan tidak boleh ditimpa otomatis. | Runtime menyimpan usulan dan review sintetis dalam memori tanpa jalur tulis manuscript. |
| AC-13 | Data privat hanya digunakan melalui jalur yang disetujui. | Pemisahan proyek, sumber, sensitivitas dan otorisasi provider. Gateway fondasi membatasi adapter pada snapshot sintetis lokal. |
| AC-14 | Hasil harus dapat ditelusuri ke sumber dan tahapan pembuatannya. | Handoff, artifact, temuan dan keputusan terikat pada ID serta revisi snapshot. |

Konten sumber dan draf diperlakukan sebagai data tak tepercaya. Deteksi pola injeksi memakai pemeriksa yang sudah ada di orchestrator. Arahan dari dokumen sumber tidak dapat memberikan izin aplikasi.

## Workflow dan evaluasi

| Mode | Tahapan |
| --- | --- |
| `QUICK_ASSIST` | Author atau Editor → Human Review. Perubahan fakta atau substansi menambahkan Guardian dan membutuhkan validasi konteks material. |
| `STANDARD` | Director → Author → Guardian → Human Review. |
| `FULL_PRODUCTION` | Director → Author → Guardian → Editor → Auditor → Human Approval. |

Catatan tiap tahap menyimpan status, ID artifact, versi artifact atau referensinya, dan ID temuan. Handoff hanya memuat referensi bukti yang sesuai dengan kewenangan penerima. Director dapat meminta hingga dua revisi otomatis. Temuan material yang masih terbuka setelah batas revisi memerlukan keputusan Project Owner. Perubahan snapshot menghentikan eksekusi atau review dan memerlukan kompilasi baru.

| Kriteria | Bobot |
| --- | ---: |
| Canon compliance | 20% |
| Narrative continuity | 15% |
| Literary prose | 15% |
| Characterization | 10% |
| POV | 10% |
| Emotional depth | 10% |
| Dialogue and subtext | 5% |
| Pacing | 5% |
| Diction | 5% |
| Outline compliance | 5% |

Verdict yang tersedia adalah `PASS`, `NEEDS_REVISION`, `BLOCKED`, dan `HUMAN_DECISION_REQUIRED`. Pelanggaran canon material memblokir hasil tanpa memperhatikan skor agregat. Simulasi membuktikan kontrak, izin, bukti terstruktur dan alur. Kualitas sastra, validasi semantik prosa, dan penulisan panjang dengan model nyata menunggu evaluasi lanjutan.

Pemilihan kandidat mempertimbangkan kemampuan, kapasitas output, ukuran jendela konteks, dan kelayakan provider per peran. Benchmark dan pemilihan model tetap dalam TW-BENCH-001. Eksekusi versi ini memakai adapter demo yang sudah ada. Batas R3 adalah USD 5 lifetime, USD 1 harian, USD 0,50 per workflow dan USD 0,05 kumulatif smoke test.
