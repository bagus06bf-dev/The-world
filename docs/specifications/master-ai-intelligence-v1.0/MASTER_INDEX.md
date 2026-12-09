# The World Studio — Master AI Intelligence Specification Package v1.0

**Package status: PARTIAL_SOURCE_RECOVERY / SPECIFICATION_SOURCE_INCOMPLETE.**

Eight specifications were approved, but approval and source completeness are distinct. This package is not yet a complete verbatim single source of truth. It is a handoff for TW-AGT-IMPL-003 based on recovered source. Do not claim full conformance or mark provisional prompts official until the gaps below are closed.

## Contents and provenance
- specifications/TW-AGT-001.md, TW-AGT-002.md: exact repository source at commit 562721c144edeb2e2430cf020253a1f5861fa0ac, verified Git blob IDs respectively 9bb31b1d32bfa72e9dac21bf8f16d315a08a6d43 and 86ae17be4af8c84aac6d13aad1300381b3c1892e. Original repo filenames: docs/tw-agt-001-master-ai-agent-architecture-v1.0.md and docs/tw-agt-002-context-engineering-v1.0.md. Original internal links retained for byte fidelity; use this index to locate renamed package files.
- specifications/TW-AGT-003.md and TW-AGT-004.md: requirement extracts from Master Implementation Order and later approved references. Full original responses not retrieved. Not official replacements.
- specifications/TW-AGT-005.md through TW-AGT-008.md: structured extracts from visible approved responses; not full verbatim specification documents. Some examples, visualizations, detailed schema examples and explanatory sections are omitted. Do not assume coverage of all original requirements.
- prompts/director-v1.0.md and author-v1.0.md: exact provisional repository prompts at 2441ba66acd5de0ecc77c7ea96e464821e87d6f7 (Git blobs 7b21b95259b3539b86b56a5558e8720727e0b7f8, 0a195efc9d64b07571c1dca3baa99edb6764c785). Not approved original prompts.
- prompts/guardian-v1.0.md, editor-v1.0.md, auditor-v1.0.md, collaboration-policy-v1.0.md: transcriptions of the system prompt/policy blocks in approved chat responses (sections 18, 21, 19, 21 respectively). No independent original file hash exists for comparison. Check against original text before formal release.
- governance/: constitutions, communication/authority matrix, final quality gates. AC original table resides in AGT-001. No new rules invented.
- evaluation/: rubrics, thresholds, 210 acceptance scenario labels, traceability handoff. Missing original Director/Author rubrics, exact autonomy/creative zone definitions, CE and AUT per-ID definitions and Director per-ID definitions. Existing baseline tests and traceability remain authoritative evidence of runtime implementation only.
- sources/: two original uploaded Markdown references, copied unchanged. Historical statuses are not current deployment reports.
- APPROVAL_REGISTRY.md: approvals reported in conversation.
- manifest.json and SHA256SUMS.txt: local integrity verification. Integrity does not establish completeness or authority.

## Codex TW-AGT-IMPL-003 usage
Verify SHA-256, inventory sources at the accepted baseline, preserve full original files and map recovered policies to existing runtime. Integrate only verified portions and retain incomplete source status. Retrieve original full AGT-003–008 specifications and missing Director/Author prompts before declaring official full conformance. Do not create missing rules. Do not claim cognitive qualification from mocked tests. No paid inference, cloud deployment, remote migration, production change or canon modification. Preserve 150 baseline tests and Draft PRs #1–#3. v1.34 is a proposed target, not a completed release. Actual canon v1.19/FLKR remains incomplete; semantic retrieval deferred; paid inference and production blocked.

## Verification
From package root: `sha256sum -c SHA256SUMS.txt`. SHA256SUMS includes manifest.json but excludes itself. Manifest covers all payload files, excludes itself and checksum list by design. ZIP checksum supplied separately.
