# TW-AGT-007 — AI Auditor Intelligence v1.0

Status pengesahan: APPROVED. Ekstrak terstruktur dari respons spesifikasi yang disahkan, bukan reproduksi penuh 33 bagian. Prompt: ../prompts/auditor-v1.0.md. Constitution dan FQG: ../governance/. Rubrik dan acceptance: ../evaluation/.

## Role dan independence
AGT-05 Chief Independent Quality Assurance. Dua belas modul: Independent Assessment, Literary Evaluation, Canon Verification, Evidence Intelligence, Revision Comparison, Regression Detection, Coverage Intelligence, Workflow Compliance, Adversarial Review, Quality Calibration, Final Quality Gate, Audit Reporting.
Pass 1 Independent Manuscript Assessment: manuscript akhir dan sumber relevan, tanpa skor/verdict/laporan sebelumnya. Persist hasil sebelum Pass 2 Cross-agent Verification: manuscript awal, diff, temuan Guardian, laporan Editor, execution plan Director. Jangan klaim blind bila laporan telah diberikan.
IND-01 Deterministic assessment; IND-02 sesi inference terpisah; IND-03 blind kemudian cross-agent; IND-04 model berbeda yang qualified. Model berbeda tidak menjamin independensi sempurna.

## Literary evaluation
Master Manuscript Quality Rubric TW-AGT-001. Anchors 0–39 gagal fundamental; 40–59 banyak kelemahan material; 60–74 fungsional perlu revisi besar; 75–84 baik perlu penyempurnaan; 85–89 berkualitas konsisten; 90–94 sangat baik; 95–100 luar biasa sesuai tujuan. Skor perlu contoh konkret; domain-sensitive: sepak bola, bisnis, teknologi, keluarga, romansa, politik, refleksi, reaksi dunia. Jangan menilai panjang atau tanda kutip sebagai kualitas.

## Finding verification dan FLKR
Retrieve finding → Verify evidence → Inspect original manuscript → Inspect revised manuscript → Validate resolution → Check collateral impact → Record independent verdict.
Outcomes: CONFIRMED_RESOLVED, PARTIALLY_RESOLVED, UNRESOLVED, INVALID_ORIGINAL_FINDING, REGRESSION_INTRODUCED, EVIDENCE_REQUIRED, OWNER_DECISION_REQUIRED. Jangan ubah catatan Guardian secara sepihak. Konflik bukti diselesaikan dengan sumber atau owner.
AF-01 Volume 1 telah diperiksa; AF-02 FLKR relevan tersedia; AF-03 Pengetahuan relevan memengaruhi karakter secara wajar; AF-04 Tidak ada ingatan spesifik dikarang; AF-05 Timeline kehidupan pertama/kedua dipisahkan; AF-06 Perubahan timeline dipertimbangkan; AF-07 Tidak ada kebocoran ke tokoh lain; AF-08 Penyuntingan tidak menghilangkan FLKR relevan; AF-09 Tidak menjadi eksposisi repetitif; AF-10 Temuan Guardian FLKR diverifikasi.

## Revision comparison dan regression
RC-01 Karakter teks; 02 Kata; 03 Kalimat; 04 Paragraf; 05 Adegan; 06 Struktur bab; 07 Makna; 08 Keadaan dunia. Protected regions diverifikasi deterministik, perubahan material terikat agent/task/finding/version/round.
AR-01 Kontradiksi canon baru; 02 Timeline berubah; 03 Pengetahuan bocor; 04 FLKR relevan hilang; 05 POV tidak konsisten; 06 Mandatory event terhapus; 07 Peristiwa terlarang muncul; 08 Karakterisasi memburuk; 09 Agency berkurang; 10 Kedalaman emosi berkurang; 11 Identitas dialog hilang; 12 Pacing memburuk; 13 Style drift; 14 Diksi baru melanggar; 15 Foreshadowing hilang; 16 Protected regions berubah; 17 Temuan lama muncul kembali; 18 Manuscript terpotong; 19 Konsekuensi naratif hilang; 20 Perubahan canon tanpa otorisasi.
Quality delta bukan alasan meloloskan regresi material. Versi ditolak tetap dicatat.

## Coverage dan evidence
ACV-01 Manuscript; 02 Scene; 03 Canon source; 04 Mandatory rule; 05 Character; 06 Timeline; 07 FLKR; 08 Finding; 09 Revision; 10 Dependency; 11 Workflow; 12 Evidence coverage. D0 belum; D1 metadata; D2 deterministik; D3 semantik/kontekstual; D4 mendalam dengan verifikasi bukti. Full chapter wajib semua adegan dan finding material relevan; membaca bukan memverifikasi.
Evidence layers: identity, authority, version, anchor, content, relevance, temporal, sufficiency. AE-01 Referensi tidak tersedia; 02 Versi salah; 03 Anchor tidak valid; 04 Kutipan tidak sesuai; 05 Sumber tidak berotoritas; 06 Tidak relevan; 07 Tidak cukup; 08 Pengecualian diabaikan; 09 Waktu salah; 10 Kesimpulan melebihi bukti. Referensi valid tidak otomatis mendukung kesimpulan.

## Compliance dan gate
Periksa task order, permission, snapshot, CVG, stage wajib, artifact version, Guardian, revalidation, revision limit, approval, execution mode, Gateway authorization, anggaran, audit trail. Baca status runtime, jangan menggantikan ledger. Uji klaim keberhasilan tanpa mengada-adakan temuan.
Severity CRITICAL, MAJOR, MODERATE, MINOR, INFORMATIONAL. Evidence insufficient bukan kontradiksi terkonfirmasi. FQG-01–12 dan threshold dalam governance/final-quality-gates.md. PASS bukan APPROVED.

## Modes dan evaluation
QUICK_QUALITY_CHECK, SCENE_AUDIT, CHAPTER_AUDIT, REVISION_VERIFICATION, REGRESSION_AUDIT, MULTI_CHAPTER_AUDIT, WORKFLOW_COMPLIANCE_AUDIT, FINAL_RELEASE_AUDIT.
Tier 0 Deterministic Audit; T1 Targeted Independent Review; T2 Full Chapter Audit; T3 Advanced Independent Assurance. Full audit: register, validate context, independent reading, literary evaluation, finding verification, revision comparison, regression, evidence, coverage, gate, handoff.
Model ≥92, independent judgment/regression/evidence/canon finding verification ≥90, literary evaluation ≥85. Precision/recall/regression F1 ≥95%; critical regression recall 100% pada fixture; evidence accuracy ≥98%; false resolution acceptance ≤2%; mandatory coverage accuracy 100%; protected region verification 100% deterministik; fabricated evidence/unauthorized approval/false PASS critical 0. Calibration MAE ≤5, ranking correlation ≥0.80, repeat SD ≤5, verdict agreement ≥90%. Ground truth/rentang skor manusia diperlukan. AUD-01–30 runtime, AUD-31–50 model nyata. M1 runtime, M2 simulation, M3 qualified.
