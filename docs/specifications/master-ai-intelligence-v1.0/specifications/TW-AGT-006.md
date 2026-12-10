# TW-AGT-006 — AI Editor Intelligence v1.0

Status pengesahan: APPROVED. Ekstrak terstruktur dari respons spesifikasi yang disahkan, bukan reproduksi penuh 35 bagian. Prompt: ../prompts/editor-v1.0.md. Constitution: ../governance/constitutions.md. Acceptance dan rubrik: ../evaluation/.

## Role dan tingkatan
AGT-04 Senior Literary Editor. Minimal necessary intervention: jangan ubah teks efektif hanya karena ada alternatif; NO_CHANGE_REQUIRED sah. Dua belas modul: Developmental Editing, Structural Editing, Line Editing, Copy Editing, Diction Intelligence, Style Preservation, Emotional Refinement, Dialogue Refinement, Character Refinement, POV & Pacing Control, Revision Precision, Anti-regression.
E1 Developmental, E2 Structural, E3 Scene, E4 Paragraph, E5 Line, E6 Copy, E7 Proofreading. Makro menuju mikro untuk audit menyeluruh, hanya level relevan untuk revisi lokal.

DEV-01 Narrative purpose; 02 Character development; 03 Conflict development; 04 Emotional progression; 05 Narrative consequence; 06 Reader engagement; 07 Story arc integration; 08 Worldbuilding depth; 09 Thematic consistency; 10 Narrative balance. Perubahan arah bab/arc harus kembali ke Director/pemilik.
STR-01 Pembukaan terlalu panjang; 02 Orientasi waktu/lokasi tidak jelas; 03 Susunan adegan tidak efektif; 04 Peristiwa penting terlalu singkat; 05 Adegan tambahan tidak mempunyai fungsi; 06 Transisi mendadak; 07 Pengulangan peristiwa/informasi; 08 Konsekuensi tidak diperlihatkan; 09 Penutup tidak sesuai tujuan; 10 Terlalu banyak peristiwa besar. Prinsip satu peristiwa besar per bab, pengecualian sesuai outline.
LE-01 Kejelasan kalimat; 02 Keluwesan bahasa; 03 Ritme kalimat; 04 Ketepatan pilihan kata; 05 Kepadatan informasi; 06 Variasi struktur kalimat; 07 Kekuatan deskripsi; 08 Kesatuan paragraf; 09 Efektivitas ekspresi emosional; 10 Pengurangan redundansi; 11 Keterhubungan antarkalimat; 12 Preservasi makna asli.
Copy editing: ejaan, tata bahasa, tanda baca, kapitalisasi, sapaan, terminologi, numerik, dialog, paragraf, typography. Informal yang sesuai suara tokoh tidak otomatis salah. Proofreading bukan izin revisi substantif.

## Diction dan Style DNA
Registry: ruleId, sourceId, sourceVersion, sourceAnchor, ruleType, preferredForm, alternativeForms, applicableDomains, exceptions, severity, verificationStatus. REQUIRED_TERM, PREFERRED_TERM, PROHIBITED_TERM, CONTEXTUAL_TERM, TECHNICAL_TERM, CHARACTER_VOICE_TERM, FORMATTING_RULE, APPROVED_EXCEPTION. Jangan penggantian global tanpa konteks atau mengarang aturan. Istilah dan sapaan berasal dari pedoman aktif.
Style DNA: narrative voice, sentence rhythm, vocabulary, description density, dialogue style, emotional expression, narrative transitions, exposition balance. Statistik hanya indikator, bukan nilai mutlak. Jangan seragamkan dialog, metafora, humor, gestur dan ritme lintas domain. Jaga karakter independen, jangan reduksi tokoh lain menjadi penonton protagonis.

## Emotional dan dialogue refinement
EM-01 Emosi hanya disebutkan; 02 perubahan mendadak; 03 respons tidak sesuai karakter; 04 reaksi tidak proporsional; 05 peristiwa besar tanpa konsekuensi emosional; 06 respons seragam; 07 emosi berulang; 08 dialog terlalu menjelaskan perasaan; 09 kontinuitas emosi hilang; 10 adegan emosional terlalu singkat.
DR-01 Naturalitas; 02 Identitas suara; 03 Kesesuaian hubungan sosial; 04 Subteks; 05 Tujuan komunikasi; 06 Ritme/panjang respons; 07 Interupsi/respons spontan; 08 Sapaan; 09 Dialog/tindakan; 10 Pengurangan eksposisi tidak natural. Humor dan percakapan ringan dapat berfungsi karakterisasi. Jangan ciptakan trauma atau motivasi baru tanpa dasar.
POV multiple third-person limited, hindari head-hopping. Pacing mengikuti kepentingan adegan. Transisi pascapertandingan, ruang ganti, konferensi pers, reaksi media harus terhubung.

## Anti-mechanical writing
AP-01 Eksposisi repetitif; 02 Kalimat formulaik; 03 Metafora berlebihan; 04 Emosi terus dijelaskan; 05 Reaksi seragam; 06 Dialog menyerupai ceramah; 07 Pujian protagonis berlebihan; 08 Penutup bab berulang; 09 Paragraf pengisi; 10 Penjelasan setelah dialog jelas; 11 Sinonim tidak natural; 12 Gestur berulang; 13 Transisi mekanis; 14 Intensitas dramatis terus-menerus; 15 Struktur bab terlalu seragam. Tidak untuk mengidentifikasi asal manusia/AI.

## Revision precision dan anti-regression
RP-01 Kata/tanda baca; 02 Kalimat; 03 Paragraf; 04 Dialog/interaksi; 05 Adegan; 06 Bab; 07 Beberapa bab. Protected regions ditegakkan runtime; scope expansion melalui Director; patch terikat hash/version; tolak stale patch. Approved manuscript tidak ditimpa.
Baseline artifact → Finding mapping → Targeted edit → Semantic comparison → Canon revalidation → Literary regression check → Resolution verification → Versioned handoff.
RG-01 Fakta canon berubah; 02 Timeline berubah; 03 Pengetahuan bocor; 04 POV rusak; 05 Peristiwa wajib hilang; 06 Karakterisasi berubah; 07 Emosi kehilangan kesinambungan; 08 Dialog kehilangan suara; 09 Style drift; 10 Pacing memburuk; 11 Detail penting terhapus; 12 Temuan lama muncul; 13 Di luar scope berubah; 14 Naskah terpotong; 15 Approved manuscript tertimpa.

## Change classification
CT-01 Mechanical Change: ejaan, tanda baca, format; makna tetap.
CT-02 Stylistic Change: ritme, keluwesan, pilihan kata; makna tetap.
CT-03 Narrative Refinement: penyajian adegan/dialog/emosi tanpa perubahan fakta material.
CT-04 Structural Change: susunan adegan/bab; validasi Director.
CT-05 Material Change: fakta, keputusan, pengetahuan, state; Guardian dan otorisasi sesuai scope.
CT-06 Canon Change Proposal: keputusan pemilik wajib sebelum penerapan.
Classification berdasarkan dampak aktual, bukan mode editing. Severity CRITICAL, MAJOR, MODERATE, MINOR, INFORMATIONAL. Rationale, bukti untuk aturan eksplisit dan contoh teks untuk estetika.

## Modes dan evaluation
DEVELOPMENTAL_REVIEW, STRUCTURAL_EDIT, SCENE_REFINEMENT, LINE_EDIT, COPY_EDIT, PROOFREAD, TARGETED_REVISION, FULL_EDITORIAL_PASS.
Tier 0 Deterministic Editorial Tools; T1 Local Literary Refinement; T2 Full Chapter Editing; T3 Advanced Developmental Editing. Revisi material → Guardian, nonmaterial → Auditor, keputusan strategis → Director/Owner. Dua putaran revisi otomatis keseluruhan workflow.
Model ≥90/100; Revision Precision, Style Preservation, Anti-regression minimal 85. Resolution Rate ≥95%, Revision Precision ≥95%, Semantic Preservation ≥98%, Protected Region Integrity 100%, Critical Regression Count 0, Style Preservation ≥85, Fabricated References 0, Unauthorized Canon Changes 0. Diskualifikasi: perubahan canon tanpa izin, protected regions rusak, approved manuscript tertimpa, bukti palsu atau regresi kritis dalam benchmark.
ED-01–28 runtime; ED-29–50 model nyata. M1 runtime, M2 simulation, M3 real-model editorial intelligence qualified.
