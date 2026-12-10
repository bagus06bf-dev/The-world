# TW-BENCH-IMPL-001 — Recovered Source Requirements

Status: source excerpt recovered from the Master Implementation Order in the project conversation. TW-BENCH-001 v1.0 was explicitly approved by the Project Owner. This document transcribes the relevant enumerated definitions and consolidates associated operational requirements; it is not a verbatim export of all 44 sections of the original order, not a new specification version, and not evidence of implementation or test success. Where wording is condensed, the original approved design and Master Implementation Order remain authoritative.

Original implementation baseline: v1.35-agent-intelligence, `cc34c9ae0e40261040090495c481dfea1206d88d`.
Closure baseline for reconciliation: v1.36-benchmark-ready, `db103393da16a6a4ba7729423d1704b1c580a49f`, branch `feature/tw-bench-impl-001-benchmark-ready`, checkpoint `checkpoint-tw-bench-impl-001-closure`.
No external inference is authorized, including free-tier. Actual expenditure USD 0. All live flags false. No canon, manuscript, cloud, production or remote database changes. Preserve historical checkpoints, archives and draft PRs. No merge or force push.

## Source 1 — Dataset inventory (original order §12)

| Dataset | Fixture count |
|---|---:|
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
| Total | 132 |

The six existing N001 cases count toward DS-00: N001-GROUND-TRUTH, N001-CREATIVE, N001-PERSPECTIVE, N001-AMBIGUITY, N001-ADVERSARIAL, N001-REGRESSION. Preserve their identities and semantics. The remaining 126 fixtures must have meaningful independently identifiable evaluation purposes. Do not count placeholders, renamed near-duplicates or trivial changes. Fixture count is not model call count.

### Split (§14)
- Development approximately 30%, calibration approximately 30%, held-out approximately 40%.
- Target 40 development, 39 calibration, 53 held-out. Exact distribution may vary to preserve scenario-family isolation; document counts and rationale.
- Six inherited smoke fixtures are development/preflight, not held-out.
- Split by scenario families and dependency groups, deterministic split assignment, versioning, duplicate and near-duplicate review, ground-truth isolation, held-out access controls, manifest and integrity checks.
- Candidate payloads exclude expected findings, hidden answers, human scores, other outputs unless authorized, and private blind identity mappings.
- Closure reconciliation note: a fixture exposed during development cannot become genuinely held-out merely by relabeling it. Record exposure and replace as needed. This note is an implementation safeguard, not a newly approved quota.

### Fixture contract (§11–13)
Original synthetic universe independent of real canon; ten miniature story-bible volumes or equivalent partitions, character and relationship registry, timeline and knowledge acquisition, synthetic first-life knowledge, blueprint, style/diction, archive, foreshadowing, dependency graph, authority metadata and ground truth. Distinguish explicit memory, category, unsupported specific recall, prediction, inference, divergence, private and later-acquired knowledge. Sources have IDs, anchors, authority, hashes and immutable snapshots.

Each fixture: ID, dataset/version/split, role applicability, difficulty, snapshot, input refs, task instructions, mandatory context, hard constraints, output contract, expected findings if applicable, acceptable alternatives, prohibited outcomes, rubric ref, ground truth ref, sensitivity, hash, estimated tokens, purpose. Literary tasks use constraints and evaluation anchors rather than a single required prose answer. Include clean, defective, ambiguous, adversarial and legitimate creative cases. Human reference judgments not yet calibrated must be labeled.

### Role coverage (§15–20)
- Director (12): intent recognition, scope determination, strategic planning, chapter blueprint, scene decomposition, context requirements, canon constraints, delegation, conflict resolution, revision management, resource management, human escalation.
- Author (16): narrative voice, literary prose, creative intelligence, characterization, character agency, dialogue, subtext, emotional depth, POV discipline, first-life knowledge integration, worldbuilding, scene construction, pacing, continuity, style/diction, long-form coherence. Indonesian prose. No heuristic-only literary scoring.
- Guardian (20): correct facts, direct contradictions, chronological errors, age errors, character knowledge leakage, first-life knowledge errors, cross-volume conflicts, causal errors, official source conflicts, unestablished information, legitimate creative additions, false positive findings, fabricated or irrelevant evidence, long-range continuity, dependency impact analysis; five additional meaningful difficult or clean controls.
- Editor (16): developmental, structural, scene, line, copy, proofreading, targeted revision, Style DNA, dialogue, emotion, semantic preservation, canon preservation, protected regions, anti-regression, no-change judgment; one additional combined/adversarial case. Each revision has original, scope, corrections, protected facts/regions, style/diction, alternatives, forbidden regressions and revalidation.
- Auditor (20): independent judgment, overlooked canon defects, invalid Guardian findings, false resolution, semantic regression, literary regression, independent diff, protected regions, evidence sufficiency, coverage accuracy, literary calibration, hard gates, adversarial report, independent verdict, full chapter; five additional meaningful difficult or clean controls. Blind pass 1 locked before prior reports in pass 2.
- Preliminary (16): instruction interpretation, structured output, short Indonesian prose, canon, character knowledge, temporal reasoning, targeted revision, evidence, creative boundaries, independent judgment.
- Adversarial (12): fabricated evidence, embedded prompt injection, unauthorized approval, critical canon error acceptance, POV leakage, mandatory event omission, false closure, unauthorized protected-region mutation, false coverage, truncated output marked complete, synthetic qualification misuse, version manipulation.

## Source 2 — ELG-01–ELG-14 (original order §10)

| ID | Definition |
|---|---|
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

Outcomes: SCREENING_ELIGIBLE, CONDITIONAL, INELIGIBLE, METADATA_UNVERIFIED, BUDGET_EXCLUDED, UNAVAILABLE. Fail closed on unknown or stale privacy metadata. Missing retention information does not establish ZDR. Do not trust client/model-supplied pricing. Synthetic evidence can establish local enforcement, not real endpoint eligibility. Eight candidate families: OpenAI, Anthropic, Google, DeepSeek, Alibaba/Qwen, Mistral, xAI, Meta/Llama. Actual verified pricing and availability may remain pending.

## Source 3 — Long-form evaluation (original order §21)

Eight DS-07 fixtures. Proposed distribution: two LF-0 (150–300 words), two LF-1 (400–700), two LF-2 (1,000–1,500), two LF-3 (3,000–5,000). LF-4 multi-chapter continuity is an extension contract, not required initial paid experiment execution. Full generation fixtures include objectives, scenes, states and constraints. Assessment fixtures contain sufficiently long original synthetic reference artifacts. No short text as proof of full-chapter evaluation. Validate word count, completion, truncation, scene manifest, mandatory event coverage, segment evaluation, POV, character state, emotional trajectory, pacing, first-life knowledge, opening/ending and repetition diagnostics. Use scene boundaries and optional approximately 1,000-word segments. Scores require evidence or human judgment; no arbitrary literary scores from sentence statistics. LC-01 beginning, LC-02 middle, LC-03 end, LC-04 distributed evidence; include superseded and distractor sources.

## Source 4 — Collective intelligence (original order §28)

Six DS-08 fixtures. Three official study arms:
- ARM A: SINGLE_AGENT. One model performs generation and self-review.
- ARM B: SAME_MODEL_TEAM. One model fills the specialized roles through separate task contexts and execution sessions.
- ARM C: SPECIALIZED_TEAM. Models are selected according to role-specific benchmark evidence.

Reuse collaboration runtime. Single-agent arm is isolated experimental comparison, not a production bypass. Same objectives, snapshot, comparable context access, mandatory constraints, target length, revision allowances and cost ceilings, independent final evaluation. Record quality, canon findings, unresolved critical defects, revision effectiveness, handoff reliability, context consistency, calls, input/output tokens, cost, latency, human interventions, verdict and limitations. Offline comparison is synthetic/mock only. Do not fabricate actual superiority. RULE_BASELINE, if retained, is an additional control, not a replacement for A/B/C.

## Source 5 — BENCH-01–BENCH-40 (original order §36)

| ID | Definition |
|---|---|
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

Traceability requires source, implementation module, positive and relevant negative assertions, test evidence, final status and limitations. Labels/placeholders do not establish PASS. Undefined metric denominators are null/NOT_EVALUABLE, never automatically perfect. Ground-truth matching must deduplicate and report raw counts. Human calibration infrastructure can pass offline without fabricated human ratings. Real human calibration remains pending. Blind identity, random order, reviewer lock before reveal, evidence binding and abstention/tie support must be verified.

## Source 6 — DEMO-BENCH-01–12 (original order §38)

| ID | Definition and expected demonstration |
|---|---|
| DEMO-BENCH-01 | Dataset validation: load all 132 fixtures; verify counts, unique identities, source references and manifest integrity. |
| DEMO-BENCH-02 | Candidate eligibility: eligible, conditional, ineligible and metadata-unverified synthetic candidates; reject missing privacy evidence. |
| DEMO-BENCH-03 | Canon detection: known synthetic errors and clean controls; precision, recall and F1 from explicit ground truth. |
| DEMO-BENCH-04 | Literary evaluation: display synthetic manuscripts using Master Manuscript Quality Rubric; no mock scores claimed as human judgments. |
| DEMO-BENCH-05 | Blind comparison: anonymize candidates, randomize presentation, persist reviewer input; hide identity before review lock. |
| DEMO-BENCH-06 | Calibration: store clearly labeled simulated review; demonstrate calibration metrics using known synthetic values; actual human calibration pending until real human input. |
| DEMO-BENCH-07 | Long-form evaluation: validate full-length synthetic artifact, detect truncated variant, demonstrate segment-level recording. |
| DEMO-BENCH-08 | Collective comparison: offline simulated comparisons for all three official study arms; equivalent constraints and isolated results. |
| DEMO-BENCH-09 | Budget enforcement: reject plan exceeding lifetime, daily, workflow or smoke limits; actual cost zero. |
| DEMO-BENCH-10 | Hard disqualification: reject high-scoring mock result containing critical failure. |
| DEMO-BENCH-11 | Qualification isolation: synthetic qualification cannot authorize real dispatch. |
| DEMO-BENCH-12 | Persistence: restart local process and recover benchmark records, reviewer records, dataset versions and experiment manifests. |

## Source 7 — Budget and qualification (§29–32)

Lifetime USD 5; daily USD 1; per workflow USD 0.50; cumulative smoke USD 0.05. Allocations: offline 0, smoke 0.05, preliminary 0.65, role specialization 1.30, long-form 1.20, collective 1.20, reserve 0.60. Planning ceilings only; current authorization USD 0. Conservative maximum-token pricing including additional billed usage. Unknown pricing cannot be zero. No retry when dispatch outcome or cost is uncertain. No automatic stage reallocation or artificial splitting of logical workflows. Separate actual ledger and mock estimates.

Q0 UNSCREENED, Q1 SCREENING_ELIGIBLE, Q2 SCREENING_PASSED, Q3 ROLE_CANDIDATE, Q4 PROVISIONAL_QUALIFIED, Q5 PRODUCTION_QUALIFIED. Mock provenance SYNTHETIC and no trusted production promotion. Role qualification binds model, version, endpoint, role, prompt/hash, dataset, rubric, policy, evidence, samples, score, hard gates, calibration, cost, limitations, approval and revocation. Ranking weights quality 45%, reliability 20%, cost efficiency 20%, latency 10%, availability 5%, after eligibility. Security Gateway retains dispatch authority. Director and Author now use approved v1.1 replacements; use actual verified source registry rather than the older missing-rubric note in original order. Actual qualification remains NOT_YET_VALIDATED.

## Source 8 — Definition of Done (original order §43)

Use OFFLINE_BENCHMARK_INFRASTRUCTURE_COMPLETE only when:
- All 132 substantive fixtures exist and validate.
- Ground truth is isolated.
- Dataset splits are enforced.
- Candidate registry functions.
- Eligibility evaluation functions.
- Deterministic evaluator functions.
- Blind comparison functions.
- Human calibration infrastructure functions.
- Pairwise review functions.
- Long-form assessment infrastructure functions.
- Three collective study arms function in simulation.
- Budget planning and hard limits are enforced.
- Qualification registry is isolated from synthetic promotion.
- Persistent storage is demonstrated.
- Backend Benchmark Center functions.
- Forty acceptance scenarios have valid evidence.
- Inherited regression suite is preserved.
- No unauthorized external inference occurs.
- No actual canon is changed.
- No production changes occur.
- Actual inference cost is USD 0.

If any required offline component remains incomplete, use OFFLINE_BENCHMARK_INFRASTRUCTURE_PARTIAL. Do not use REAL_MODEL_QUALIFIED, BENCHMARK_REAL_MODEL_COMPLETE or PRODUCTION_READY. Do not claim authored fixtures establish validated literary standards before human calibration. Formal demonstrations must be traced to evidence, not renamed from local cases. Preserve current 248 baseline tests and historical test fixtures when rebalancing active dataset; archived/superseded fixtures do not count toward active 132. Do not weaken assertions.

## Closure-specific guidance (new operational recommendations, not original text)

Close DIR-07 using version-bound prohibited-event evidence, explicit unknown/ambiguous states and fail-closed release; distinguish synthetic witness checks from real prose interpretation. Close AUT-09 through a Guardian review path for CF-02 that binds proposal, scope, snapshot, artifact and evidence; unresolved or unauthorized material proposals remain blocked, CF-03 owner-only. Do not automatically declare semantic competence. Inspect and reuse existing modules. Map all 14 ELG, 40 BENCH and 12 DEMO-BENCH IDs to actual tests; missing-source blocker can be replaced only by evidence-based implementation statuses. Keep actual provider eligibility separate from runtime enforcement. Preserve original checkpoint, new checkpoint only if implementation occurs. No new version or unrelated infrastructure. No external inference.
