# The World Studio Literary Calibration Guide v1.0

**Status: CANDIDATE_FOR_OWNER_APPROVAL.**

## 1. Authority and scope
TW-BENCH-CAL-001 initial diagnostic sessions: 6/6 reviewed in conversation. Baseline v1.36-benchmark-ready; dataset source-reconciliation-2. This guide is a proposed supplementary literary evaluation aid, not an amendment to canon, approved system prompts, rubrics, or benchmark hard gates. Owner remains final authority. No repository or SQLite mutation. External inference cost USD 0.

## 2. Owner evaluation record
| Session | Domain | A / single | B | Decision |
|---|---|---:|---:|---|
| CAL-01 | Prosa dan suara naratif | 44 | — | REJECT |
| CAL-02 | Dialog dan subteks | 66 | 52 | REJECT BOTH |
| CAL-03 | Kedalaman emosi | 60.67 | 81.33 | B |
| CAL-04 | Karakterisasi dan agency | 66.71 | 85.57 | B |
| CAL-05 | Pacing dan pembangunan adegan | 63.50 | 87.25 | B |
| CAL-06 | Editorial intelligence | 85.70 | 67.30 | A; gate A PASS, B FAIL |

All means are unweighted diagnostic scores. Tasks and dimensions differ; these are not a learning curve or comparisons between models. CAL-01 is a single synthetic reference segment; CAL-02–06 are chat-authored adaptations, not candidate-model runs. Six sessions, eleven rated samples; original CAL-06 is an unscored comparator.

## 3. Literary Calibration Register
All 44 entries are proposed, not approved. LCR-001–004 use the public CAL-01 register wording, with the archived qualification that necessary technical exposition remains permitted. LCR-005–036 preserve the wording from the archived JSON records; LCR-037–044 are new proposals.

### Prosa
- **LCR-001:** Hindari penjelasan tambahan yang tidak mempunyai fungsi naratif.
- **LCR-002:** Jangan menjelaskan kembali informasi yang sudah tersampaikan melalui tindakan, kecuali memberikan makna baru.
- **LCR-003:** Hindari struktur narasi mekanis dan repetitif.
- **LCR-004:** Kelancaran kalimat tidak boleh dianggap sebagai bukti kualitas sastra yang tinggi.

### Dialog dan subteks
- **LCR-005:** Dialog harus memiliki fungsi naratif yang dapat dipahami dalam konteks; keheningan, humor dan small talk juga dapat berfungsi.
- **LCR-006:** Subteks memerlukan landasan konteks, tujuan dan hubungan; jangan menyamakan ketidakjelasan dengan kedalaman.
- **LCR-007:** Pertahankan suara karakter sesuai usia, kepribadian, hubungan, status, pengetahuan dan situasi.
- **LCR-008:** Bangun makna melalui hubungan antara dialog, tindakan, deskripsi dan konsekuensi; hindari eksposisi redundan.
- **LCR-009:** Sesuaikan ritme, keterusterangan dan teknik dialog dengan adegan; jangan memaksakan dialog minimal, humor, metafora atau subteks.
- **LCR-010:** Tindakan kecil atau perubahan sapaan dapat menjadi klimaks jika bobotnya dibangun sebelumnya.
- **LCR-011:** Pelajari teknik lintas genre tanpa menyalin karakter, plot, kalimat atau mengubah aturan POV dan canon.
- **LCR-012:** Bedakan preferensi relatif dari kelayakan absolut; dua sampel dapat sama-sama ditolak.

### Emosi
- **LCR-013:** Bangun sebab emosional yang konkret sebelum reaksi material; bedakan perubahan emosi dari penyebutan emosi.
- **LCR-014:** Perlihatkan hubungan melalui kebiasaan, interaksi dan detail yang spesifik; gunakan ringkasan langsung bila bermanfaat.
- **LCR-015:** Gunakan tindakan, dialog dan pikiran internal sebagai teknik komplementer tanpa penjelasan redundan.
- **LCR-016:** Bangun setup dan payoff untuk detail yang mempunyai fungsi emosional atau naratif; jangan mewajibkan callback setiap benda.
- **LCR-017:** Pilih gestur, humor dan ragam bahasa yang sesuai karakter dan situasi; jangan melarang gestur umum secara mekanis.
- **LCR-018:** Jaga kejelasan timeline, lokasi, transisi dan fakta saat memperdalam emosi.
- **LCR-019:** Pertahankan sisa emosi atau konsekuensi yang relevan setelah resolusi; penutup tenang tetap sah bila sesuai tujuan.
- **LCR-020:** Pertahankan bagian efektif dari draft yang ditolak dan revisi secara terarah, tanpa menambah gestur atau eksposisi secara otomatis.

### Karakterisasi
- **LCR-021:** Berikan karakter pendukung tujuan, kepentingan dan suara yang sesuai perannya, bukan semata fungsi bagi protagonis.
- **LCR-022:** Wujudkan agency melalui pilihan yang sah dan tindakan yang dapat memengaruhi keadaan; tidak semua karakter harus selalu memegang kendali.
- **LCR-023:** Bangun motivasi melalui tujuan, konteks, keputusan dan tindakan; gunakan eksposisi langsung hanya bila berguna.
- **LCR-024:** Perlihatkan kompetensi melalui tindakan yang sesuai pengalaman, kebiasaan dan batas kemampuan yang didukung konteks.
- **LCR-025:** Pertahankan kompetensi dan inisiatif karakter lain; jangan merendahkan mereka untuk mengunggulkan protagonis.
- **LCR-026:** Bangun konflik dari hambatan dan kepentingan yang konkret, dengan konsekuensi proporsional terhadap fungsi adegan.
- **LCR-027:** Jaga konteks humor, pengetahuan karakter dan detail teknis agar dialog tidak membingungkan atau menciptakan fakta baru tanpa dasar.
- **LCR-028:** Pertahankan hierarki dan hubungan yang dinamis melalui respons, pilihan sapaan dan perilaku spesifik; tidak semua interaksi membutuhkan simbol atau callback.

### Pacing
- **LCR-029:** Atur durasi naratif menurut fungsi dan bobot peristiwa; ringkas rutinitas ketika tepat, dramatiskan keputusan penting.
- **LCR-030:** Bangun orientasi, tujuan dan hambatan dengan hubungan sebab-akibat yang dapat diikuti.
- **LCR-031:** Naikkan tekanan secara bertahap melalui hambatan relevan dari sumber yang berbeda apabila adegan membutuhkan eskalasi.
- **LCR-032:** Tanam detail yang relevan secara alami dan gunakan kembali apabila mempunyai fungsi penyelesaian atau emosional; tidak semua detail harus kembali.
- **LCR-033:** Jadikan tenggat, sumber daya dan tekanan eksternal berpengaruh pada tindakan atau keputusan.
- **LCR-034:** Buat resolusi didukung bukti dan konsekuensi yang cukup; jangan menghilangkan masalah yang masih material.
- **LCR-035:** Akhiri adegan pada perubahan keadaan atau tindakan bermakna; hindari kesimpulan redundan, bukan semua refleksi.
- **LCR-036:** Pertahankan ritme dan keseimbangan adegan sesuai genre, karakter dan tujuan; jangan mengukur kualitas hanya dari panjang atau jumlah dialog.

### Editorial intelligence
- **LCR-037:** Tetapkan scope, elemen terlindungi dan otoritas perubahan sebelum menyunting.
- **LCR-038:** Periksa setiap elemen terlindungi terhadap original dan sumber otoritatif; pelanggaran material menggagalkan gate terlepas dari skor prosa.
- **LCR-039:** Ganti eksposisi dengan tindakan yang didukung konteks, bukan fakta, sejarah atau peristiwa material baru.
- **LCR-040:** Pertahankan bagian efektif, informasi penting, suara karakter dan hubungan yang sudah terbentuk.
- **LCR-041:** Gunakan perubahan proporsional terhadap masalah dan kewenangan; jangan menulis ulang tanpa alasan.
- **LCR-042:** Pisahkan perbaikan sastra dari perubahan makna, state, pengetahuan atau kewenangan karakter; eskalasi perubahan material sesuai governance.
- **LCR-043:** Audit diff dan bukti regresi sebelum menyerahkan revisi; tandai masalah yang belum terselesaikan tanpa mengarang resolusi.
- **LCR-044:** Pisahkan preferensi, skor kualitas, gate anti-regression dan kelayakan produksi; jangan menutupi pelanggaran dengan rata-rata tinggi.

## 4. Literary Reference Library
Owner-supplied examples from CAL-02; authorship unverified, no numeric ratings, not canon or held-out material. Excerpts and techniques below are from the CAL-02 archive.

### LR-001 — Bab 1: Pulang
Kebiasaan konkret, sapaan lokal, benda bermakna historis, subteks kerinduan dan kehilangan.

"Bapakmu itu, tiap sore duduk di situ." Ia menunjuk dingklik kosong di sebelahnya dengan dagu. "Nggak ngomong apa-apa. Cuma lihat ke arah bus datang. Saya tanya, nunggu siapa, Cak? Dia bilang, nggak, lagi lihat-lihat aja."

### LR-002 — Varian 1: Romansa kontemporer
Humor sebagai penutup rasa gugup, dialog pendek berbalas, pikiran batin yang jujur dan sedikit kacau. POV-1 hanya referensi teknik, bukan perubahan POV The World.

"Kamu kedinginan," katanya. Bukan pertanyaan.

"Nggak."

"Bibirmu biru."

"Itu lipstik."

"Kamu nggak pakai lipstik."

### LR-003 — Varian 2: Romansa-thriller
Bahaya mempersempit jarak fisik, ketegangan dan keintiman berjalan bersamaan, konteks mendukung dialog minimal.

"Sudah aman," bisik Raka akhirnya, hampir tak bersuara.

"Aku tahu."

Tidak ada dari mereka yang bergerak.

### LR-004 — Varian 3: Fantasi
Diksi formal, simbol tiga langkah, perubahan sapaan sebagai klimaks yang didukung risiko dan sejarah hubungan.

"Hamba tahu, Tuan Putri."

[... bagian antara kutipan tidak disertakan ...]

"Kirana," bisiknya.

## 5. Positive and negative evidence anchors
| Session | Effective evidence | Weakness or negative example |
|---|---|---|
| CAL-01 | Clear actions can be retained | Procedural explanation after action; mechanical repetition |
| CAL-02 | A: more intelligible exchange | B: subtext with insufficient foundation; both rejected |
| CAL-03 | B: martabak, unanswered calls, phone handoff; A: “Bisa izin.” | A: generic explicit emotion; B: unclear transitions, stock gestures |
| CAL-04 | B: independent voices, blue notebook; A: Joko’s lack of experience | A: flat supporting characters; B: unclear cardboard joke and unused pressure |
| CAL-05 | B: coffee, date mark, rope, deadline | A: summary at conflict; B: incomplete proof and stakes |
| CAL-06 | A: protected quote, custody and key intact; B: pen and pointing actions | B: unauthorized key transfer, changed custody wording, unsupported history |

Use full manuscript evidence in the corresponding session JSON. Positive anchors are technique examples, not production-approved texts. Negative examples are context-dependent; do not turn them into mechanical bans.

## 6. Application by role
| Agent | Responsibilities |
|---|---|
| Director | Define scene function, character goals, causal emotional beats, dependencies, scope and protected state. |
| Author | Write natural, coherent prose with distinct characters, appropriate subtext, emotional causes and pacing; preserve POV and canon. |
| Guardian | Verify authority, knowledge, FLKR relevance, chronology, custody, competence and material facts; distinguish creative nonmaterial detail from canon change. |
| Editor | Diagnose, propose proportionate edits, preserve effective passages, compare before/after and escalate material changes. |
| Auditor | Independently evaluate evidence, literary quality, scope and regressions before reconciliation; do not confuse technical pass with literary quality. |

## 7. Operational editorial decision protocol
1. Bind original artifact, source snapshot, scope and protected elements.
2. Diagnose with textual evidence; distinguish defects from valid style choices.
3. Classify changes using existing authority rules. Preserve facts and meaning; route material changes to Guardian and owner as required.
4. Apply only authorized revisions; compare original/revised text and protected state.
5. Run Guardian revalidation when required; independent Auditor checks resolution and regressions.
6. Record quality scores separately from hard gates; any material unauthorized regression blocks acceptance. Owner approves final manuscript.

## 8. Real model benchmark protocol (proposal, not authorization)
Use synthetic calibration fixtures only for calibration. Check current endpoint identity, ZDR, prohibited safety retention, prices, limits and budget before any inference; no paid dispatch is authorized here. Apply existing eligibility gates, exact model/version binding, dataset split and immutable artifact records. Use official weighted rubrics unchanged; LCR supplies examples and reasoning cues. Randomize/blind candidate pairs, lock reviewer scores and evidence before reveal; keep preference separate from acceptability. Do not expose held-out ground truth. Use independent human and Auditor evaluations and report disagreements, repeatability, MAE and other calibration metrics only when sufficient paired observations exist. No Q-level advancement from these sessions.

## 9. Limitations and acceptance
The pilot has one human reviewer, varied tasks, nonidentical lengths and mixed technique changes. No statistical evidence of model improvement or reviewer agreement. No native SQLite review ID/hash or authenticated owner binding was created. The original fixture files for dedicated Author pacing/scene construction were inspected during CAL-05 selection but not used for samples; their inspected answers are exposed to this conversation and should not be represented as blind to this assistant. Preserve held-out isolation in future evaluation. Candidate guide requires owner approval before integration. The prior archives are included unchanged, not independently certified or rewritten.

## 10. Archive integrity
SHA-256 binds the current file bytes only, not authenticated review identity or official rubric compliance.
- `TW-BENCH-CAL-001_CAL-01_review.json`: `6cb368832bf4ef8a137a4c9c7793845d445fe739b7accebb6402a06dfc15486c`
- `TW-BENCH-CAL-001_CAL-02_review.json`: `9f8ac61cd788d76b9ad8112e36496c9cd0223d72de83238a18fb7e57766f1695`
- `TW-BENCH-CAL-001_CAL-03_review.json`: `75d5a958c05bb24572ad8a14020c4c9894c2fa09c226db194e76d8bc9c45a7a0`
- `TW-BENCH-CAL-001_CAL-04_review.json`: `a7686cb323dd717d09de1017e22817d38d204531a5945f0e81c71766c8bc9b8a`
- `TW-BENCH-CAL-001_CAL-05_review.json`: `bffb91a1a1e8daab0fbb056636c45fe50711faa61ada50476b21a343155daf38`
- `TW-BENCH-CAL-001_CAL-06_review.json`: `0aef9d09891e2161ed9c7cd81b70c4b476cab1afb308720649579637f89d2e57`
