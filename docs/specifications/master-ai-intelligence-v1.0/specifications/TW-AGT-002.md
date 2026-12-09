# TW-AGT-002 — Context Engineering & Knowledge Retrieval v1.0

Project Owner mengesahkan baseline ini pada 29 November 2026. Fondasi canon yang ditargetkan adalah Final Master Story Bible v1.19 V1–V10. [TW-AGT-001](tw-agt-001-master-ai-agent-architecture-v1.0.md) menetapkan peran dan izin yang membatasi akses konteks.

## Klasifikasi sumber dan pengetahuan

| Lapisan | Tujuan |
| --- | --- |
| L1 · Canon Authority | Aturan dunia dan keputusan resmi yang disahkan. |
| L2 · Narrative Planning | Outline Induk 550 Bab, Chapter Card dan perencanaan adegan. |
| L3 · Character Intelligence | Karakter, keadaan, relasi dan batas pengetahuan. |
| L4 · Temporal Intelligence | Linimasa, urutan, akuisisi informasi dan keberlakuan. |
| L5 · Writing Intelligence | Pedoman Gaya, Pedoman Kendali Diksi, dan bukti teknik penulisan. |
| L6 · Narrative Memory | Arsip manuscript dan kesinambungan narasi. |

Lapisan aplikasi melengkapi V1–V10. Kategori memori adalah Canon, Character, Timeline, Narrative, Episodic, Working, Editorial dan Project.

Registry memodelkan keputusan Project Owner, Story Bible, Outline Induk, approved manuscript, gaya, diksi, Chapter Card, indeks dan ringkasan turunan, serta referensi eksternal. Setiap kelas sumber memiliki domain otoritas. Outline dan Chapter Card membawa rencana. Pedoman gaya dan diksi mengikat teknik penulisan. Manuscript yang disahkan membawa bukti naratif. Pertentangan material dengan canon resmi dicatat dan dieskalasikan. Indeks dan ringkasan turunan mempertahankan status turunan.

Sembilan status adalah `LOCKED_CANON`, `APPROVED_NARRATIVE`, `PLANNED`, `DERIVED`, `INFERENCE`, `PROPOSED`, `UNKNOWN`, `SUPERSEDED`, dan `CONFLICTED`. Status dan provenance diteruskan sepanjang retrieval, kompilasi, dan handoff.

## Ingestion, snapshot, dan graph

1. Daftarkan keputusan aktivasi per proyek, kelas, sumber dan versi. Setiap keputusan memuat identitas keputusan dan digest SHA-256.
2. Verifikasi envelope sumber, termasuk metadata yang memengaruhi otoritas, cakupan dan waktu.
3. Parse Markdown atau rekaman JSON bab menurut heading, bagian, bab, dan adegan. Pertahankan anchor, baris dan hubungan judul induk dengan pengecualian.
4. Petakan entitas, alias dan relasi dari struktur serta anotasi terverifikasi. Tandai bagian atau endpoint relasi yang belum terverifikasi.
5. Validasi otoritas per domain, batas keberlakuan, relasi, dependensi ringkasan, dan kontradiksi material.
6. Aktifkan snapshot immutable atomik. Indeks dari sumber yang digest-nya sama dapat dipakai ulang. Ringkasan yang kehilangan bukti versi terkini gugur, termasuk turunan transitifnya.

Unit menyimpan `knowledge_id`, `source_id`, `source_version`, `source_anchor`, `content_hash`, `knowledge_type`, `authority_status`, `valid_from`, `valid_until`, `related_entities`, `derived_from`, serta `sensitivity`. SHA-256 memeriksa integritas. Keputusan terdaftar memberikan otoritas.

Graph lokal menggunakan ID entitas, alias, anchor bukti dan interval waktu untuk `FAMILY_OF`, `KNOWS_ABOUT`, `MEMBER_OF`, `OWNS`, `PARTICIPATED_IN`, `OCCURRED_BEFORE`, `CAUSES`, `DEPENDS_ON`, `FORESHADOWS`, `RESOLVES`, `CONTRADICTS`, dan `SUPERSEDES`. Traversal dan pencarian dependensi mempertahankan provenance dan membatasi relasi ke bukti yang bisa diakses.

## Waktu, POV, dan FLKR

Lima jam tersendiri merepresentasikan waktu dunia nyata, waktu cerita, waktu kehidupan pertama, waktu naratif, dan waktu akuisisi pengetahuan. Saat adegan atau batas yang relevan belum ditetapkan, compiler merekam ketidakpastian atau memblokir tugas yang memerlukan informasi itu.

| ID | Ketentuan |
| --- | --- |
| FLK-01 | Periksa Volume 1 dalam konteks setiap bab. |
| FLK-02 | Pertahankan cakupan 95 kategori FLKR yang disahkan. |
| FLK-03 | Cakupan kategori tidak membuktikan ingatan detail. |
| FLK-04 | Bagus mengingat detail secara selektif. |
| FLK-05 | Ingatan spesifik memerlukan bukti canon. |
| FLK-06 | Akurasi pengetahuan masa depan dapat berubah ketika timeline berubah. |
| FLK-07 | Pengetahuan pribadi Bagus hanya tersedia bagi karakter yang telah memperolehnya. |
| FLK-08 | Pertimbangkan pengetahuan kehidupan pertama yang relevan saat merencanakan adegan. |

World facts, character-known facts, first-life knowledge, planning-only knowledge, audit-only evidence, serta fakta unknown atau unverified memiliki akses berbeda. Compiler memeriksa POV, akuisisi, keberlakuan dan asal bukti sebelum ranking. Guardian dan Auditor memiliki evidence audit yang lebih luas. Handoff menyaring referensi itu sebelum mencapai Author. Fixture sintetis menguji cakupan sampel. Katalog aktual yang tidak tersedia dilaporkan sebagai konteks hilang.

## Retrieval dan memori naratif

Direct lookup untuk sumber wajib berjalan terpisah dari ranking. Kandidat lain menggunakan pencarian kata kunci dan alias, traversal graph, filter temporal, dan kontrak semantic adapter lokal. Bobot awal adalah task relevance 30%, entity relationship 20%, temporal relevance 20%, POV 15%, continuity 10%, dan version recency 5%. Scope proyek, otoritas, status sumber, dan kebutuhan wajib menjadi filter sebelum ranking. Semantic retrieval tanpa adapter lokal berstatus `DEFERRED`.

Memori mencakup Full Manuscript Archive, Chapter Memory, Scene Memory, Character State Memory, Story Arc Memory, Foreshadowing Registry dan Narrative State Delta dengan provenance. Untuk bab baru, compiler mencoba menggunakan teks lengkap dari bab sebelumnya jika tersedia dalam anggaran. Lima bab terakhir diprioritaskan untuk ringkasan dan peristiwa, dua puluh untuk alur dan perkembangan karakter. Bab terdahulu tetap dapat ditemukan melalui relevansi dan relasi. Bab mendatang tersedia dalam konteks perencanaan sesuai peran. Usulan draf tidak memperbarui keadaan naratif yang telah disahkan.

## Context Package v1.0 dan anggaran

Kontrak menyimpan `schemaVersion`, `projectId`, `taskId`, `agentId`, `targetChapter`, `contextMode`, `sourceSnapshot`, `storyTime`, `scenePOV`, `mandatoryRules`, `canonEvidence`, `chapterInstructions`, `characterStates`, `characterKnowledge`, `firstLifeKnowledge`, `timelineConstraints`, `narrativeMemory`, `foreshadowing`, `styleRequirements`, `creativeBoundaries`, `unresolvedConflicts`, `missingContext` dan `validationStatus`, beserta informasi token, izin, provenance, dan pemeriksaan. Snapshot tetap terikat sepanjang workflow dan saat review.

Default Author memberi canon dan aturan dunia 25%, Chapter Card dan outline 10%, karakter dan FLKR 15%, memori naratif 20%, timeline dan foreshadowing 10%, gaya dan diksi 10%, dan instruksi agent dan tugas 10%. Budget menyisihkan output dan overhead provider. Hitungan diberi label `EXACT` untuk tokenizer yang dikonfigurasi, atau `ESTIMATED`. Paket wajib tetap utuh. Jika tidak muat, sistem hanya dapat memakai ringkasan yang sah, mengkompilasi satu adegan, atau memblokir dengan penjelasan.

| Gate | Pemeriksaan |
| --- | --- |
| CVG-01 | Versi canon aktif dan volume wajib. |
| CVG-02 | Integritas dan persetujuan sumber. |
| CVG-03 | Chapter Card, adegan, outline, dan rujukan wajib dalam scope. |
| CVG-04 | Volume 1 dan verifikasi FLKR. |
| CVG-05 | Waktu adegan dan batas timeline. |
| CVG-06 | Identitas POV. |
| CVG-07 | Akses karakter dan waktu akuisisi pengetahuan. |
| CVG-08 | Kontinuitas naratif. |
| CVG-09 | Pedoman gaya dan diksi. |
| CVG-10 | Konflik sumber. |
| CVG-11 | Anggaran konteks dan cadangan output. |
| CVG-12 | Privasi dan provenance. |

Setiap pemeriksaan mengembalikan `PASS`, `FAIL`, atau `NOT_APPLICABLE` dengan alasan. Perubahan lokal nonmaterial memakai gate sesuai cakupan. `FULL_PRODUCTION` membutuhkan seluruh bukti material. Kegagalan gate menghentikan stage sebelum inference. Central AI Security Gateway memeriksa kembali izin eksekusi.

## Kesiapan sumber dan kontrak impor

Laporan kesiapan memuat versi yang diwajibkan dan terdeteksi, integritas, volume yang terdeteksi dan diimpor, volume hilang, cakupan outline, manuscript, FLKR, gaya, diksi dan konflik. Importer resmi berikutnya harus menerima keputusan Project Owner untuk proyek aktual, memverifikasi envelope dan daftar V1–V10, menyatakan coverage FLKR yang benar, lalu mencoba aktivasi terhadap revisi snapshot yang diharapkan. Kode fondasi menyediakan kontrak registry, aktivasi, dan compiler di sisi server untuk importer tersebut. Verifikasi ini menggunakan fixture sintetis terpisah. Data canon lokal dibaca untuk inventaris kesiapan.
