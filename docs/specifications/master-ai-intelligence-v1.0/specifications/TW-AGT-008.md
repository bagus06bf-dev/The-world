# TW-AGT-008 — Multi-Agent Collaboration Intelligence v1.0

Status pengesahan: APPROVED. Ekstrak terstruktur dari respons 33 bagian, bukan reproduksi lengkap. Policy: ../prompts/collaboration-policy-v1.0.md. Constitution: ../governance/constitutions.md. Rubrik/acceptance: ../evaluation/.

## Architecture
Collaboration Engine bukan agent keenam. 12 modul: Communication Bus, Task Scheduler, Artifact Registry, Workflow Engine, Persistent Memory, Conflict Resolution, Model Router, Resource Manager, Checkpoint Recovery, Quality Governance, Human-in-the-loop, Observability. Director mengoordinasi, runtime menegakkan.

## Structured communication
MSG-01 TASK_ASSIGNMENT; 02 TASK_ACKNOWLEDGEMENT; 03 CONTEXT_REQUEST; 04 CONTEXT_RESPONSE; 05 ARTIFACT_HANDOFF; 06 FINDING_REPORT; 07 REVISION_REQUEST; 08 REVISION_RESPONSE; 09 VERIFICATION_RESULT; 10 CONFLICT_REPORT; 11 CLARIFICATION_REQUEST; 12 ESCALATION_REQUEST; 13 STATUS_UPDATE; 14 CHECKPOINT_EVENT; 15 CANCELLATION_REQUEST; 16 OWNER_DECISION. OWNER_DECISION hanya runtime setelah otentikasi.
Message contract: schemaVersion, messageId, projectId, workflowId, taskId, messageType, sender, recipient, sequenceNumber, correlationId, causationId, sourceSnapshotId, artifactReferences, findingReferences, payloadReference, sensitivity, createdAt, idempotencyKey.
Information class: SHARED_PROJECT, ROLE_RESTRICTED, POV_RESTRICTED, PLANNING_ONLY, AUDIT_ONLY, OWNER_ONLY. Filter role/POV/blind pass sebelum handoff.

## Tasks and artifacts
Task: schemaVersion, taskId, workflowId, parentTaskId, projectId, assignedAgent, taskType, targetChapter, priority, dependencies, inputArtifactRefs, expectedOutputTypes, contextPackageId, sourceSnapshotId, agentProfileVersion, acceptanceCriteria, authorizedScope, revisionRound, attemptNumber, budgetReservationRef, checkpointRef, executionMode, status. DAG tanpa siklus; revisi task baru terkait ronde lama.
Task lifecycle PENDING → READY → AUTHORIZED → RUNNING → OUTPUT_RECEIVED → VALIDATING → COMPLETED/FAILED; RUNNING → INTERRUPTED → RECOVERY_REQUIRED → READY bila aman; PENDING/READY → BLOCKED → PENDING; PAUSED/CANCELLED didukung.
ART-01 EXECUTION_PLAN; 02 CHAPTER_BLUEPRINT; 03 CONTEXT_PACKAGE; 04 SCENE_MANIFEST; 05 MANUSCRIPT_DRAFT; 06 SCENE_STATE_DELTA; 07 CANON_FINDINGS_REPORT; 08 EVIDENCE_PACKAGE; 09 EDITORIAL_REPORT; 10 REVISION_PATCH; 11 REVISED_MANUSCRIPT; 12 INDEPENDENT_ASSESSMENT; 13 AUDIT_REPORT; 14 QUALITY_GATE_REPORT; 15 OWNER_DECISION_RECORD; 16 APPROVED_MANUSCRIPT.
Artifact fields: schemaVersion, artifactId, projectId, workflowId, taskId, artifactType, version, parentArtifactId, createdBy, contentRef, contentHash, sourceSnapshotId, dependencyRefs, findingRefs, wordCount, sensitivity, executionMode, lifecycleStatus, createdAt. Runtime hitung hash dan periksa lineage; immutable versions dan optimistic concurrency; tidak menimpa approved manuscript.

## Conflict and workflows
Conflict taxonomy MAC-01 Canon; 02 Evidence; 03 Temporal; 04 Creative; 05 Editorial; 06 Quality; 07 Context; 08 Scope; 09 Resource; 10 Artifact; 11 Workflow; 12 Authority. ID ini taxonomy, bukan acceptance scenario.
R1 Deterministic Resolution → R2 Evidence Retrieval → R3 Domain Specialist Review → R4 Independent Verification → R5 Director Recommendation → R6 Human Decision. Tidak voting mayoritas. Konflik dua sumber resmi ke owner.
QUICK_ASSIST: Author/Editor → human review; material change naikkan jalur Guardian.
STANDARD: Director → context validation → Author → Guardian → human review.
FULL_PRODUCTION: Request Analysis → Knowledge Retrieval → Context Validation → Chapter Blueprint → Draft Generation → Canon Verification → Literary Refinement → Material Revalidation (bila perlu) → Independent Assessment → Cross-agent Verification → Final Quality Gate → Release Recommendation → Human Approval. Logical stages, bukan 13 inference wajib.
Workflow states: RECEIVED, PLANNING, CONTEXT_VALIDATION, READY, EXECUTING, REVIEWING, REVISING, QUALITY_GATE, AWAITING_HUMAN_APPROVAL, APPROVED, COMPLETED, BLOCKED, HUMAN_DECISION_REQUIRED, PAUSED, RECOVERY_REQUIRED, FAILED, CANCEL_REQUESTED, CANCELLED. Enforce previous state, actor, dependencies, artifact version, snapshot, current security/budget, revision round, findings, concurrency. Task completed ≠ workflow passed ≠ manuscript approved.

## Persistence
Storage layers L0 Execution, L1 Working, L2 Workflow, L3 Narrative, L4 Project Knowledge, L5 Historical Archive; melengkapi delapan kategori memori TW-AGT-002. D1/local DB sebagai authoritative state; KV cache yang dapat direkonstruksi; authorized artifact storage; process memory sementara; Drive/Notion sumber resmi sesuai otoritas.
18 logical entities: workflows, workflow_events, agent_tasks, task_attempts, agent_messages, artifact_registry, artifact_dependencies, knowledge_snapshots, snapshot_sources, finding_registry, finding_verifications, revision_records, workflow_checkpoints, owner_decisions, quality_assessments, narrative_state_deltas, approved_narrative_state, agent_performance_records. Bukan wajib 18 tabel fisik. Project isolation, integrity, transactions, uniqueness, idempotency, append-only audit history, metadata-only logs. Draft delta → Guardian/Auditor verification → authenticated owner approval → transactional approved narrative state. Tidak mempromosikan locked canon tanpa keputusan khusus.

## Recovery and revision
CP-01 Planning; 02 Context; 03 Author; 04 Guardian; 05 Editor; 06 Revision; 07 Auditor; 08 Quality Gate; 09 Approval; 10 Recovery.
Checkpoint fields: schemaVersion, checkpointId, projectId, workflowId, workflowVersion, workflowState, lastCompletedTaskId, completedTaskIds, pendingTaskIds, artifactReferences, sourceSnapshotId, revisionRound, openFindingIds, ledgerReferences, uncertainDispatchIds, policyVersion, checkpointHash, createdAt. No credentials/content unnecessary.
Load checkpoint → Verify integrity → Reconcile execution → Validate sources → Validate policies → Restore state → Resume safely. Reauthorize current policies; preserve ledger/revision count; reuse completed artifacts; restart actual process test.
Dispatch states NOT_DISPATCHED, DISPATCHED, RESULT_RECEIVED, SETTLED, OUTCOME_UNKNOWN, REJECTED_BEFORE_DISPATCH. Unknown holds retry pending reconciliation. No exactly-once external guarantee absent provider mechanism.
Single atomic two-round revision counter per workflow. No reset via task, artifact, finding, model, checkpoint. Group compatible findings; dedup retains provenance; verified closure and regression checks; escalate after limit.

## Model and resource routing
Model registry: modelId, providerEndpointId, modelVersion, supportedRoles, qualificationStatus, contextWindow, maxOutputTokens, structuredOutputSupport, inputPricing, outputPricing, privacyEligibility, metadataVerifiedAt, performanceMetrics, availabilityStatus. Task requirements → qualification → capability → privacy → budget → ranking → gateway. Rank only eligible: role-specific quality 45%, output reliability 20%, cost efficiency 20%, latency 10%, operational availability 5%. Fallback same qualifications/capacity/privacy/budget/gateway and no uncertain replay. No silent downgrade.
Allocation profiles in order Director/Author/Guardian/Editor/Auditor/Revision reserve: Balanced 10/35/15/15/10/15%; Literary 8/40/12/18/12/10%; Canon-heavy 8/28/24/12/18/10%. Not actual provider prices. Lifetime $5, daily $1, workflow $0.50, cumulative smoke $0.05; no paid authorization by this package. BLOCKED — INSUFFICIENT_BUDGET if hard requirements cannot be met. Maintain R3 controls.

## Human control, quality and observability
H0 teknis rutin otomatis; H1 operasional Director dalam izin; H2 editorial/kreatif nonmaterial usulan/review sesuai tugas; H3 substansi material owner; H4 pengesahan manuscript/canon explicit owner; H5 budget/privacy/security khusus. Decision package masalah, bukti, dampak, alternatif, rekomendasi. Approval binds authenticated owner, project, workflow, artifact id/version/hash, snapshot, gate, decision type/time. Stale approval rejected; simulation approval isolated.
Eight quality layers: Planning, Knowledge, Generation, Canon, Editorial, Independent, Final Quality Gate, Human Approval. Hard gates noncompensatory. Chapter approval updates state, chapter/scene index, character knowledge, foreshadowing, editorial findings, checkpoint. No global context dump; long-range retrieval.
Panels: Studio Overview, Director Center, Writing Workspace, Context Inspector, Guardian Center, Editor Workspace, Audit Workspace, Memory Inspector, Resource Center, Approval Inbox. Backend state only, no static mock claims. Actual canon readiness incomplete v1.18 vs v1.19 target; synthetic-only until approved import. No semantic external service mandatory.

## Evaluation
Collective ≥90/100; orchestration, handoff, context, recovery, independence, human control ≥90; manuscript ≥85; hard gates. Compare single-agent vs multi-agent using comparable tasks/context/time/budget and blind assessment. Runtime target 100% valid handoff/checkpoint integrity/committed recovery in tested cases; zero unauthorized execution, invalid artifact, mandatory context omission, protected mutation, cross-project leak, avoidable duplicate dispatch, lost committed artifact, accepted critical finding, unauthorized approval, budget violation. Material finding resolution ≥95%. MAC-01–50 runtime; MAC-51–60 real model. 20 benchmark dataset groups, see evaluation. Real-model results not validated.
