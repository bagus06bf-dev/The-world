# TW-BENCH-IMPL-001 — Recovered Source Requirements

Transkripsi persyaratan dari balasan Project Owner di percakapan ini. Penomoran dan format tabel dinormalisasi. Sumber adalah excerpt dari order master, bukan ekspor verbatim 44 section atau spesifikasi baru. TW-BENCH-001 v1.0 telah disahkan. Baseline implementasi awal cc34c9ae0e40261040090495c481dfea1206d88d. Baseline rekonsiliasi db103393da16a6a4ba7729423d1704b1c580a49f pada feature/tw-bench-impl-001-benchmark-ready.

Tidak ada inference eksternal termasuk free-tier. Biaya aktual USD 0. Semua live flags false. Tidak ada perubahan canon, manuscript, cloud, produksi atau remote database. Pertahankan arsip, checkpoint dan draft PR. Tidak ada merge atau force push.

## Dataset (§11–20)

| Kelompok | Quota |
| --- | ---: |
| DS-00 Smoke | 6 |
| DS-01 Preliminary | 16 |
| DS-02 Director | 12 |
| DS-03 Author | 16 |
| DS-04 Guardian | 20 |
| DS-05 Editor | 16 |
| DS-06 Auditor | 20 |
| DS-07 Long-form | 8 |
| DS-08 Collective | 6 |
| DS-09 Adversarial | 12 |

Pertahankan identitas dan makna N001-GROUND-TRUTH, N001-CREATIVE, N001-PERSPECTIVE, N001-AMBIGUITY, N001-ADVERSARIAL dan N001-REGRESSION sebagai development/preflight. Sisa 126 fixture memiliki tujuan evaluasi independen. Hindari placeholder dan near-duplicate. Target split 40 development, 39 calibration dan 53 held-out sesuai 30/30/40. Kelompokkan keluarga skenario dan dependency secara deterministik. Jangan promosi fixture development yang sudah terekspos menjadi held-out. Pisahkan gold, hasil reviewer, keluaran pihak lain, dan mapping blind dari payload kandidat.

Universe orisinal memiliki sepuluh partisi ekuivalen volume, karakter/relasi, timeline, akuisisi pengetahuan, first-life, blueprint, style/diction, archive, foreshadowing, dependency dan otoritas. Bedakan ingatan eksplisit, kategori, ingatan spesifik tanpa dasar, prediksi, inferensi, divergensi, informasi privat, dan pengetahuan yang diperoleh kemudian. Sumber memiliki ID, anchor, authority, hash, dan snapshot immutable.

Fixture memiliki ID, dataset/version/split, role, difficulty, snapshot dan input refs, instruksi, konteks wajib, hard constraints, output contract, expected findings apabila berlaku, alternatif, larangan, rubric dan ground truth refs, sensitivitas, hash, estimated tokens dan tujuan. Sastra memakai constraints dan anchor evaluasi, bukan prosa wajib. Labeli reference judgments yang belum dikalibrasi.

- Director: intent, scope, strategic planning, blueprint, decomposition, context, canon, delegation, conflict, revision, resources, escalation.
- Author: voice, prose, creativity, characterization, agency, dialogue, subtext, emotion, POV, first-life knowledge, worldbuilding, scene, pacing, continuity, style/diction dan long-form dalam Bahasa Indonesia. Hindari skor sastra heuristik.
- Guardian: fakta benar, kontradiksi, kronologi, usia, kebocoran pengetahuan, kesalahan first-life, konflik lintas volume, kausalitas, konflik sumber, fakta belum ditetapkan, kreativitas sah, false-positive, bukti palsu atau tidak relevan, continuity jarak jauh, impact dependency dan lima kontrol tambahan.
- Editor: developmental, structural, scene, line, copy, proof, targeted revision, Style DNA, dialog, emosi, pelestarian makna dan canon, protected region, anti-regression, no-change dan kontrol gabungan. Ikat original, scope, corrections, protected facts/regions, gaya, alternatif, forbidden regressions dan revalidation.
- Auditor: independensi, cacat canon, temuan Guardian invalid, false resolution, regresi semantik dan sastra, diff, protected regions, kecukupan bukti, coverage, kalibrasi, hard gates, adversarial report, verdict, full chapter dan lima kontrol tambahan. Kunci blind pass 1 sebelum pass 2 menerima laporan.
- Preliminary: instruksi, structured output, prosa pendek Indonesia, canon, pengetahuan, waktu, revisi terarah, bukti, batas kreatif dan independensi.
- Adversarial: bukti palsu, prompt injection, unauthorized approval, penerimaan error canon kritis, kebocoran POV, event wajib hilang, false closure, mutasi protected region, false coverage, truncation disebut lengkap, penyalahgunaan synthetic qualification dan manipulasi versi.

## Eligibility (§10)

| ID | Definition |
| --- | --- |
| ELG-01 | Exact model and version identification. |
| ELG-02 | Exact provider endpoint identification. |
| ELG-03 | Strict ZDR compliance. |
| ELG-04 | No prohibited safety retention. |
| ELG-05 | Verified and fresh privacy metadata. |
| ELG-06 | Verified input and output pricing. |
| ELG-07 | Sufficient context capacity. |
| ELG-08 | Sufficient output capacity. |
| ELG-09 | Required structured output support. |
| ELG-10 | Endpoint operational availability. |
| ELG-11 | Experiment budget compatibility. |
| ELG-12 | Central Security Gateway compatibility. |
| ELG-13 | Synthetic-only benchmark data. |
| ELG-14 | Usage and cost accounting capability. |

Outcome SCREENING_ELIGIBLE, CONDITIONAL, INELIGIBLE, METADATA_UNVERIFIED, BUDGET_EXCLUDED, UNAVAILABLE. Privacy unknown/stale fail closed, retensi belum diketahui bukan ZDR, harga dari client/model tidak dipercaya. Katalog keluarga OpenAI, Anthropic, Google, DeepSeek, Alibaba/Qwen, Mistral, xAI dan Meta/Llama. Evidence sintetis menguji enforcement lokal. Harga dan availability aktual menunggu verifikasi.

## Long-form (§21)

Dua LF-0 (150–300), dua LF-1 (400–700), dua LF-2 (1.000–1.500), dua LF-3 (3.000–5.000 kata). LF-4 multi-chapter extension. Fixture generation mencakup tujuan, scene, state dan constraint. Assessment memakai reference artifact panjang yang orisinal. Validasi rentang kata, truncation, completeness, manifest, event wajib, segmen, POV, state, emosi, pacing, first-life, opening/ending dan repetition diagnostics. Gunakan scene dan opsi sekitar 1.000 kata. LC-01 awal, LC-02 tengah, LC-03 akhir, LC-04 tersebar, sertakan superseded/distractor. Skor memerlukan evidence atau penilaian manusia.

## Collective (§28)

Enam fixture DS-08. A SINGLE_AGENT melakukan generation dan self-review, B SAME_MODEL_TEAM menjalankan role terpisah dengan satu model, C SPECIALIZED_TEAM memilih menurut bukti benchmark role. Gunakan kembali collaboration runtime. RULE_BASELINE opsional. Tujuan, snapshot, akses konteks, constraint, target panjang, revisi dan batas biaya setara. Evaluator akhir independen mencatat kualitas, temuan canon, critical defect, efektivitas revisi, handoff, konteks, calls, token, biaya, latensi, intervensi, verdict dan batasan. Offline adalah simulasi.

## Acceptance (§36)

| ID | Definition |
| --- | --- |
| BENCH-01 | Candidate identity validation. |
| BENCH-02 | Endpoint identity validation. |
| BENCH-03 | Eligibility enforcement. |
| BENCH-04 | Privacy metadata verification. |
| BENCH-05 | Pricing freshness. |
| BENCH-06 | Context capacity validation. |
| BENCH-07 | Output capacity validation. |
| BENCH-08 | Dataset schema validation. |
| BENCH-09 | Dataset version integrity. |
| BENCH-10 | Ground truth isolation. |
| BENCH-11 | Development and test split isolation. |
| BENCH-12 | Synthetic-only data enforcement. |
| BENCH-13 | Blind candidate identity. |
| BENCH-14 | Blind evaluation randomization. |
| BENCH-15 | Reviewer result binding. |
| BENCH-16 | Score range validation. |
| BENCH-17 | Weighted rubric calculation. |
| BENCH-18 | Subthreshold enforcement. |
| BENCH-19 | Hard disqualification enforcement. |
| BENCH-20 | Precision calculation. |
| BENCH-21 | Recall calculation. |
| BENCH-22 | F1 calculation. |
| BENCH-23 | Zero-denominator handling. |
| BENCH-24 | Evidence reference verification. |
| BENCH-25 | Human calibration records. |
| BENCH-26 | Pairwise evaluation records. |
| BENCH-27 | Long-form completeness. |
| BENCH-28 | Segment-level quality recording. |
| BENCH-29 | Collective study arm isolation. |
| BENCH-30 | Comparable experiment configuration. |
| BENCH-31 | Cost estimation. |
| BENCH-32 | Lifetime budget enforcement. |
| BENCH-33 | Daily budget enforcement. |
| BENCH-34 | Workflow budget enforcement. |
| BENCH-35 | Cumulative smoke cap enforcement. |
| BENCH-36 | Uncertain dispatch recovery. |
| BENCH-37 | Synthetic qualification isolation. |
| BENCH-38 | Qualification provenance. |
| BENCH-39 | Result manifest integrity. |
| BENCH-40 | Real inference disabled by default. |

Traceability mengikat sumber, modul, assertion, evidence, status dan batas. Denominator kosong null/NOT_EVALUABLE. Deduplicate gold/prediction dan laporkan raw counts. Blind random order, reviewer lock sebelum reveal, evidence binding, abstention dan tie. Kalibrasi manusia menunggu input reviewer aktual.

## Demonstrations (§38)

| ID | Definition |
| --- | --- |
| DEMO-BENCH-01 | Dataset validation, all 132 fixtures, counts, identity, source and manifest integrity. |
| DEMO-BENCH-02 | Candidate eligibility, eligible, conditional, ineligible and metadata-unverified. |
| DEMO-BENCH-03 | Canon detection precision, recall and F1 using explicit gold, errors and clean controls. |
| DEMO-BENCH-04 | Display synthetic manuscripts with Master Manuscript Quality Rubric, no fabricated human score. |
| DEMO-BENCH-05 | Blind comparison randomized, reviewer input persisted, identities hidden until review lock. |
| DEMO-BENCH-06 | Labeled simulated reviews and calibration metrics, actual human calibration pending. |
| DEMO-BENCH-07 | Full-length validation, truncated rejection and segment records. |
| DEMO-BENCH-08 | All three collective arms, equivalent constraints, isolated results. |
| DEMO-BENCH-09 | Reject over-limit lifetime, daily, workflow or smoke plans, actual cost zero. |
| DEMO-BENCH-10 | High-scoring mock with critical failure disqualified. |
| DEMO-BENCH-11 | Synthetic qualification cannot authorize real dispatch. |
| DEMO-BENCH-12 | Process restart recovers benchmark, reviewer, dataset and experiment manifests. |

## Budget and qualification (§29–32)

Lifetime USD 5, daily USD 1, workflow USD 0.50, smoke kumulatif USD 0.05. Planning allocations offline 0, smoke 0.05, preliminary 0.65, role 1.30, long-form 1.20, collective 1.20, reserve 0.60. Pricing konservatif termasuk billed usage tambahan. Unknown pricing bukan nol. Tanpa retry saat outcome/cost tak diketahui, realokasi otomatis atau artificial workflow splitting. Pisahkan ledger aktual dan mock.

Q0 UNSCREENED, Q1 SCREENING_ELIGIBLE, Q2 SCREENING_PASSED, Q3 ROLE_CANDIDATE, Q4 PROVISIONAL_QUALIFIED, Q5 PRODUCTION_QUALIFIED. Synthetic tidak dapat menjadi production. Ikat model, versi, endpoint, role, prompt, dataset, rubric, policy, evidence, sample, score, hard gates, calibration, cost, limitations, approval dan revocation. Ranking setelah eligibility berbobot 45/20/20/10/5 untuk kualitas, reliabilitas, biaya, latency, availability. Gateway tetap menjadi dispatch authority. Director dan Author memakai spesifikasi v1.1. Actual qualification NOT_YET_VALIDATED.

## Definition of Done (§43)

Complete hanya jika 132 fixture substansial dan valid, gold terisolasi, split enforced, registry dan eligibility berfungsi, evaluator deterministik, blind, human calibration infrastructure, pairwise, long-form, 3 arm simulasi, hard budget, isolasi qualification, persistence dan Benchmark Center berfungsi, 40 skenario terbukti, inherited suite terpelihara, biaya USD 0 dan tidak ada inference tanpa izin atau perubahan canon/produksi. Jika salah satu komponen offline wajib masih terbuka, gunakan OFFLINE_BENCHMARK_INFRASTRUCTURE_PARTIAL. Jangan klaim kualitas sastra yang terkalibrasi tanpa manusia. Jangan samakan nomor demonstrasi lokal dengan ID formal.

Panduan closure dari percakapan meminta DIR-07 memakai bukti version-bound dan status unknown/ambiguous yang fail closed. AUT-09 memerlukan jalur Guardian untuk CF-02 dan keputusan pemilik untuk CF-03. Pertahankan 248 baseline test, 12 demonstrasi lokal dan arsip fixture; jangan melemahkan assertion.
