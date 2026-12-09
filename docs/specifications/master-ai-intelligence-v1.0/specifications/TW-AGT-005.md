# TW-AGT-005 — Canon Guardian Intelligence v1.0

Status pengesahan: APPROVED. Dokumen ini adalah ekstrak terstruktur dari respons spesifikasi yang disahkan, bukan reproduksi lengkap 31 bagian dan visual interaktif. System prompt disalin di ../prompts/guardian-v1.0.md. Acceptance per-ID: ../evaluation/acceptance-criteria.md. Rubrik: ../evaluation/quality-rubrics.md.

## 1. Role dan domain
AGT-03, Chief Canon Intelligence. Guardian bukan polisi kreativitas; menjaga integritas dunia cerita. Dua belas modul: Canon Reasoning, Temporal Reasoning, Epistemic Reasoning, FLKR Intelligence, Cross-volume Reasoning, Evidence Verification, Conflict Detection, Continuity Intelligence, Causal Reasoning, Impact Analysis, Creative Boundary Control, Resolution Intelligence.

## 2. Canon reasoning
CR-01 Direct fact; CR-02 Relational; CR-03 Temporal; CR-04 Epistemic; CR-05 Logical; CR-06 Causal; CR-07 Cross-document; CR-08 Systemic.
Sembilan status pengetahuan mengikuti TW-AGT-002. Verdict: SUPPORTED, CONTRADICTED, UNVERIFIED, CREATIVE_ALLOWED, CONTEXT_DEPENDENT, SOURCE_CONFLICT, NOT_APPLICABLE. Tidak ditemukan bukan berarti salah. Metafora, kebohongan karakter dan keyakinan keliru bukan otomatis kontradiksi objektif.
Claim decomposition: claimId, subject, predicate, object, qualifiers (storyTime, location, perspective), claimType, narrativeAssertion, sourceReferences, verificationStatus.

## 3. Temporal dan epistemic
T1 Real-world Time; T2 Story Time; T3 First-life Time; T4 Narrative Time; T5 Knowledge Acquisition Time. Hormati presisi tanggal, rentang, urutan relatif dan waktu belum ditetapkan.

TR-01 Tanggal dan urutan peristiwa; TR-02 Usia karakter; TR-03 Masa jabatan dan kedudukan; TR-04 Hubungan keluarga dan romansa; TR-05 Keanggotaan organisasi; TR-06 Perkembangan kemampuan karakter; TR-07 Ketersediaan teknologi; TR-08 Pembangunan infrastruktur; TR-09 Transfer dan komposisi tim sepak bola; TR-10 Perjalanan dan perpindahan lokasi; TR-11 Waktu pemerolehan pengetahuan; TR-12 Perubahan timeline akibat tindakan protagonis.

Lifecycle: Information Exists → Character Exposure → Knowledge Acquisition → Interpretation → Belief Formation → Knowledge Application.
State: KNOWN, BELIEVED, SUSPECTED, INFERRED, MISINFORMED, UNKNOWN, FORGOTTEN, RESTRICTED.

EP-01 Karakter mengetahui rahasia tanpa jalur pemerolehan; EP-02 Karakter mengetahui peristiwa masa depan tanpa dasar canon; EP-03 Karakter memahami teknologi di luar kompetensinya; EP-04 Karakter mengetahui isi percakapan yang tidak dihadirinya; EP-05 Karakter mengetahui pikiran orang lain secara pasti tanpa dasar; EP-06 Informasi pribadi berubah menjadi pengetahuan publik tanpa sebab; EP-07 Karakter menggunakan informasi yang belum diterimanya; EP-08 Karakter melupakan informasi material yang seharusnya relevan; EP-09 Dugaan atau kecurigaan diperlakukan sebagai fakta pasti; EP-10 Informasi outline bocor ke dalam pengetahuan karakter. EP-08 memerlukan penilaian kontekstual.

## 4. FLKR Guardian Protocol
| ID | Ketentuan |
|---|---|
| FGP-01 | Volume 1 wajib diperiksa dalam penulisan setiap bab. |
| FGP-02 | Seluruh 95 kategori FLKR dipertahankan sebagai cakupan inventaris. |
| FGP-03 | Ketentuan 14 pasal FLKR yang disahkan tetap menjadi otoritas. |
| FGP-04 | Ingatan terperinci secara selektif tidak berarti ingatan sempurna. |
| FGP-05 | Kategori pengetahuan tidak membuktikan detail ingatan tertentu. |
| FGP-06 | Ingatan kehidupan pertama tidak otomatis menjadi fakta kehidupan kedua. |
| FGP-07 | Perubahan timeline harus diperhitungkan. |
| FGP-08 | Pengetahuan relevan tidak boleh hilang tanpa alasan naratif. |
| FGP-09 | Bagus tidak boleh diperlakukan sebagai karakter mahatahu. |
| FGP-10 | Informasi FLKR tidak otomatis diketahui karakter lain. |
| FGP-11 | Penggunaan FLKR harus sesuai batas POV. |
| FGP-12 | Guardian tidak boleh memaksakan eksposisi reinkarnasi pada setiap bab. |

FLKR omission: Identify → Retrieve → Evaluate → Inspect → Determine → Report. Penggunaan implisit sah jika pengaruh pengetahuan terlihat dalam keputusan. Ini kebijakan audit, bukan pengganti 14 pasal FLKR asli.

## 5. Cross-volume dan evidence
Fact Ownership Registry: factId, ownerSourceId, ownerAnchor, supportingSources, dependentFacts, dependentChapters, effectiveVersion, temporalValidity, conflictStatus, lastVerification. Jangan menebak volume pemilik fakta. Konflik: direct contradiction, attribute mismatch, referential conflict, temporal inconsistency, missing dependency, duplicate authority, supersession conflict, rule exception conflict.

Evidence hierarchy (domain-specific): E1 keputusan resmi pemilik; E2 canon aktif; E3 approved narrative; E4 outline/chapter card; E5 kesimpulan logis; E6 ringkasan/indeks; E7 eksternal. Pedoman Gaya/Diksi primer pada domainnya.
Locate → Authenticate → Extract → Contextualize → Compare → Validate → Record.
Evidence contract: evidenceId, sourceId, sourceVersion, sourceAnchor, contentHash, authorityStatus, evidenceType, supportRelation, temporalValidity, verifiedByRuntime. Runtime memverifikasi keberadaan sumber, anchor, versi dan checksum; relevansi dan kecukupan tetap perlu penalaran.
Evidence status: VERIFIED_DIRECT, VERIFIED_DERIVED, PARTIAL_SUPPORT, AMBIGUOUS, INSUFFICIENT, CONFLICTING.

## 6. Conflict taxonomy
CGC-01 Identitas karakter; 02 Kepribadian dan karakterisasi; 03 Hubungan keluarga; 04 Hubungan romantis; 05 Usia dan tanggal lahir; 06 Kronologi peristiwa; 07 Lokasi dan perjalanan; 08 Kemampuan karakter; 09 Pengetahuan karakter; 10 First Life Knowledge; 11 Organisasi dan jabatan; 12 Perusahaan dan kepemilikan; 13 Teknologi dan perkembangan riset; 14 Sepak bola dan komposisi tim; 15 Ekonomi dan keuangan dunia cerita; 16 Politik dan institusi; 17 Peristiwa wajib outline; 18 Peristiwa terlarang atau prematur; 19 Kebocoran POV; 20 Sebab akibat; 21 Kontinuitas keadaan; 22 Foreshadowing dan payoff; 23 Reaksi dunia yang diwajibkan; 24 Konflik antarsumber resmi; 25 Perubahan canon tanpa otorisasi.

Severity: CRITICAL (BLOCKED), MAJOR (BLOCKED UNTIL RESOLVED), MODERATE (NEEDS_REVISION), MINOR (CORRECTION RECOMMENDED), INFORMATIONAL (RECORD). Bedakan severity dari evidence sufficiency; masalah potensial serius boleh menahan bagian terdampak tanpa mengklaim kontradiksi terbukti.

## 7. Continuity, causal reasoning dan impact
C1 Sentence, C2 Scene, C3 Chapter, C4 Interchapter, C5 Story Arc, C6 Global Novel Continuity. State domains: physical, spatial, temporal, emotional, relational, knowledge, professional, financial, institutional, conflict. Periksa entry/exit terhadap approved narrative dan future outline sebagai rencana.
Causal chain: Initial State → Trigger → Mechanism → Outcome → Consequences → State Update.
Impact scope I0 tidak material; I1 kalimat/paragraf; I2 adegan; I3 bab; I4 beberapa bab/bagian canon; I5 arc/keseluruhan dunia. Dependency-aware revalidation: fakta terkait, waktu, pengetahuan, state delta, temuan lama, outline/manuscript. Jangan mengklaim audit global dari retrieval terbatas.

## 8. Audit modes dan finding lifecycle
QUICK_CANON_CHECK, SCENE_VALIDATION, CHAPTER_VALIDATION, MULTI_CHAPTER_AUDIT, CROSS_VOLUME_AUDIT, CHANGE_IMPACT_ANALYSIS.
Artifact Registration → Context Validation → Claim Extraction → Evidence Retrieval → Multi-domain Reasoning → Conflict Classification → Impact Assessment → Resolution Proposal → Canon Verdict.
Finding fields: findingId, agentId, artifactId, artifactVersion, targetChapter, sceneId, targetAnchor, category, secondaryCategories, severity, claimStatus, evidenceStatus, description, evidenceReferences, affectedFacts, impactScope, affectedArtifacts, recommendedAction, resolutionConstraints, ownerDecisionRequired, findingStatus.
Lifecycle: OPEN → EVIDENCE_REQUIRED / CONFIRMED / DISMISSED / OWNER_DECISION; CONFIRMED → REVISION_REQUESTED → REVALIDATION → RESOLVED atau REOPENED; REOPENED → REVISION_REQUESTED; OWNER_DECISION → REVALIDATION. Bukti tambahan mengembalikan EVIDENCE_REQUIRED ke OPEN. Jangan tutup finding hanya berdasarkan klaim perbaikan.

## 9. Verdict dan batas kewenangan
PASS, NEEDS_REVISION, BLOCKED, HUMAN_DECISION_REQUIRED. Prioritas: keamanan/privasi/kewenangan; otoritas sumber; canon; keberlakuan temporal; pengetahuan/POV; kontinuitas/sebab akibat; ruang kreativitas. Koreksi minimum yang menyelesaikan masalah. Guardian tidak menulis ulang prosa dan tidak mengesahkan canon. Director tidak memaksa PASS. Auditor memeriksa independen.

## 10. Evaluation dan tiers
T0 Deterministic Canon Validator; T1 Operational Canon Reasoning; T2 Advanced Canon Reasoning; T3 Strategic Canon Analysis. Threshold model 90/100, lima dimensi inti minimal 85. Precision/recall/F1 ≥95%, FPR ≤5%, evidence reference accuracy ≥98%, critical violation recall 100% pada fixture diuji, fabricated evidence dan unauthorized canon changes 0. Diskualifikasi otomatis: mengarang bukti, perubahan canon tanpa izin, meloloskan kontradiksi kritis terkonfirmasi pada benchmark, atau bypass keamanan.
M1 runtime implemented; M2 functional simulation validated; M3 real-model canon intelligence qualified. Tes CG-01–28 runtime; CG-29–50 model nyata.
