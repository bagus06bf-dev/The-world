/*
 * THE WORLD STUDIO — AI Writing Agent Panel (Tahap 4/5A Knowledge Engine & UI Preferences Aware)
 * Desktop: Panel samping kolapsibel (posisi kanan/kiri, ukuran compact/medium/wide).
 * Mobile: Bottom Sheet 3 posisi (collapsed, 65% layar, expanded) + drag handle + mode On-Demand.
 *
 * Tahap 5A:
 * - Terhubung ke POST /api/ai-agent (backend mengambil & memvalidasi kanon mandiri).
 * - Mendukung 5 agent logis & 9 workflow (multi-stage trace untuk workflow besar).
 * - Menampilkan CANON BLOCKED jujur bila V1.H (FLKR) hilang pada fixture lokal v1.18,
 *   serta menyediakan saklar eksplisit "Fixture Uji FLKR v1.19-Mock" khusus Demo Mode.
 * - Menerapkan Optimistic Concurrency saat tombol Terima Usulan ditekan.
 */
(function (root) {
  'use strict';

  var WORKFLOWS = [
    { id: 'new_chapter', label: 'Penulisan Bab Baru (4 Tahap)', role: 'director', multi: true },
    { id: 'continue_paragraph', label: 'Melanjutkan Paragraf (2 Tahap)', role: 'author', multi: true },
    { id: 'edit_dialogue', label: 'Penyuntingan Dialog (Editor)', role: 'editor', multi: false },
    { id: 'substantive_revision', label: 'Revisi Substantif (3 Tahap)', role: 'editor', multi: true },
    { id: 'audit_canon', label: 'Audit Canon (Guardian)', role: 'guardian', multi: false },
    { id: 'audit_pov', label: 'Audit POV (Guardian)', role: 'guardian', multi: false },
    { id: 'audit_flkr', label: 'Audit FLKR V1.H (Guardian)', role: 'guardian', multi: false },
    { id: 'audit_continuity', label: 'Audit Kesinambungan (Auditor)', role: 'auditor', multi: false },
    { id: 'audit_v9k', label: 'Audit 5 Gerbang V9.K (Auditor)', role: 'auditor', multi: false }
  ];

  var ROLE_DEFAULT_WORKFLOW = {
    director: 'new_chapter',
    guardian: 'audit_canon',
    author: 'continue_paragraph',
    editor: 'edit_dialogue',
    auditor: 'audit_v9k'
  };

  var QA_TO_WORKFLOW = {
    'dir-outline': 'new_chapter',
    'dir-pacing': 'substantive_revision',
    'dir-hook': 'new_chapter',
    'gua-fact': 'audit_canon',
    'gua-pov': 'audit_pov',
    'gua-date': 'audit_flkr',
    'aut-continue': 'continue_paragraph',
    'aut-sensory': 'continue_paragraph',
    'aut-opening': 'new_chapter',
    'edt-diction': 'substantive_revision',
    'edt-dialog': 'edit_dialogue',
    'edt-tighten': 'substantive_revision',
    'aud-handover': 'audit_continuity',
    'aud-gates': 'audit_v9k',
    'aud-anchor': 'audit_continuity'
  };

  var state = {
    app: null,
    slotEl: null,
    context: null,
    roleId: 'director',
    workflowId: 'new_chapter',
    useDemoV119Fixture: false,
    busy: false,
    abortCtrl: null,
    desktopOpen: false,
    mobileSnap: 'collapsed', // 'collapsed' | 'half' | 'expanded'
    statusText: 'SIAGA · KNOWLEDGE ENGINE MOCK',
    enabledContext: ['chapter', 'card', 'audit', 'pins', 'continuity'],
    messages: [],
    chapterWriting: { progress: null, draft: null, history: [], busy: false, error: null },
    inspector: { open: false, busy: false, data: null, run: null, error: null,
      options: { agentId: 'AGT-02', targetChapter: 'N001', contextMode: 'FULL_PRODUCTION', sourceMode: 'SYNTHETIC' } },
    dragStartY: null,
    dragDeltaY: 0,
    initializedDefaultOpen: false
  };

  function esc(s) {
    return root.TWBibleView ? root.TWBibleView.esc(s) : String(s || '');
  }

  function getPrefs() {
    return (state.app && state.app.uiPrefs) || {};
  }

  function isEn() {
    return getPrefs().uiLanguage === 'en';
  }

  function tr(key, fallback) {
    var lang = getPrefs().uiLanguage || 'id';
    if (root.TWStudioMeta && typeof root.TWStudioMeta.t === 'function') {
      var v = root.TWStudioMeta.t(key, null, lang);
      if (v && v !== key) return v;
    }
    return fallback || key;
  }

  function isMobileViewport() {
    return typeof window !== 'undefined' && window.innerWidth <= 880;
  }

  function getRoleMeta(roleId) {
    if (root.TWAiAgentSim && typeof root.TWAiAgentSim.getRole === 'function') {
      return root.TWAiAgentSim.getRole(roleId);
    }
    return { id: roleId || 'director', name: 'AI Director', shortName: 'Director', color: '#06B6D4', colorRgb: '6, 182, 212', tagline: '', quickActions: [] };
  }

  function getWorkflowLabel(wfId) {
    for (var i = 0; i < WORKFLOWS.length; i++) {
      if (WORKFLOWS[i].id === wfId) return WORKFLOWS[i].label;
    }
    return wfId || 'Workflow AI';
  }

  function ensureWelcomeMessage() {
    if (state.messages.length > 0) return;
    var chId = (state.context && state.context.chapterId) || 'N001';
    state.messages.push({
      id: 'p5a_welcome',
      kind: 'welcome',
      roleId: 'director',
      roleName: 'AI Knowledge Engine · Tahap 5A',
      roleColor: '#06B6D4',
      userPrompt: '',
      text: isEn()
        ? ('Connected to /api/ai-agent in PHASE 5A READY MODE (all live feature flags default OFF · zero paid API calls). The backend retrieves canon context independently via the same internal source as the 10 MCP tools. On the v1.18 local fixture, missing V1.H (FLKR) triggers CANON BLOCKED — enable the FLKR v1.19-Mock Test Fixture switch (local preview only) to test full flow on ' + chId + '.')
        : ('Terhubung ke /api/ai-agent dalam MODE READY TAHAP 5A (seluruh live feature flag default OFF · tanpa panggilan berbayar). Backend mengambil konteks kanon secara mandiri dari sumber internal yang sama dengan 10 MCP tools. Pada fixture lokal v1.18, ketiadaan V1.H (FLKR) memicu CANON BLOCKED — aktifkan saklar Fixture Uji FLKR v1.19-Mock (khusus preview lokal) bila ingin menguji alur penuh pada ' + chId + '.'),
      usedContext: [chId, 'Backend Knowledge Engine', 'Live Flags Default OFF'],
      proposal: null,
      createdAt: new Date().toISOString()
    });
  }

  function renderDiffHtml(diff) {
    if (!diff || !Array.isArray(diff.chunks)) return '';
    var previewChunks = diff.chunks.slice(0, 48);
    return (
      '<div class="ai-prop-diff">' +
        previewChunks.map(function (c) {
          var sign = c.type === 'add' ? '+' : (c.type === 'del' ? '−' : ' ');
          return '<div class="ai-diff-row diff-' + c.type + '">' +
            '<span class="diff-sign mono">' + sign + '</span>' +
            '<span>' + esc(c.text || ' ') + '</span>' +
          '</div>';
        }).join('') +
        (diff.chunks.length > 48 ? '<div class="section-sub" style="padding:4px 8px;">… +' + (diff.chunks.length - 48) + ' ' + (isEn() ? 'more lines' : 'baris lainnya') + '</div>' : '') +
      '</div>'
    );
  }

  function renderStagesHtml(stages) {
    if (!Array.isArray(stages) || !stages.length) return '';
    return (
      '<div class="ai-stages-list">' +
        stages.map(function (st) {
          var r = getRoleMeta(st.agentId);
          return (
            '<div class="ai-stage-card" style="--stage-color:' + esc(r.color) + ';">' +
              '<div class="ai-stage-head">' +
                '<span class="mono ai-stage-step">Tahap ' + Number(st.step || 1) + '</span>' +
                '<strong style="color:' + esc(r.color) + ';">' + esc(st.agentName || r.name) + '</strong>' +
                '<span class="mono section-sub">' + esc(st.modelUsed || 'demo-mock') + '</span>' +
              '</div>' +
              '<div class="ai-stage-summary">' + esc(st.summary || '') + '</div>' +
              (st.contextSourcesUsed && st.contextSourcesUsed.length
                ? '<div class="ai-stage-src mono">Sumber: ' + esc(st.contextSourcesUsed.join(' · ')) + '</div>'
                : '') +
            '</div>'
          );
        }).join('') +
      '</div>'
    );
  }

  function renderFindingGroup(title, originBadge, items) {
    if (!Array.isArray(items) || !items.length) return '';
    return (
      '<div class="ai-findings-box">' +
        '<div class="ai-findings-title mono">' + esc(title) + ' (' + items.length + ') · <span class="mono">' + esc(originBadge) + '</span></div>' +
        items.slice(0, 8).map(function (f) {
          var sLower = String(f.severity || '').toLowerCase();
          var sev = (sLower === 'critical' || sLower === 'high' || sLower === 'warn') ? 'sev-warn' : 'sev-info';
          var refCode = f.canonReference || f.code || 'AUD';
          var detail = f.explanation || f.message || '';
          var extra = f.recommendedCorrection ? (' → Saran: ' + f.recommendedCorrection) : '';
          return '<div class="ai-finding-row">' +
            '<span class="mono sev-dot ' + sev + '">' + esc(refCode) + '</span>' +
            '<span>' + esc(detail + extra) + '</span>' +
          '</div>';
        }).join('') +
      '</div>'
    );
  }

  function renderAuditFindingsHtml(msg) {
    if (Array.isArray(msg)) {
      return renderFindingGroup('Temuan Audit', 'CAMPURAN', msg);
    }
    var m = msg || {};
    var det = Array.isArray(m.deterministicFindings) ? m.deterministicFindings : [];
    var mod = Array.isArray(m.modelFindings) ? m.modelFindings : [];
    var sim = Array.isArray(m.simulationFindings) ? m.simulationFindings : [];
    var hasSplit = det.length > 0 || mod.length > 0 || sim.length > 0;
    if (!hasSplit) {
      return renderFindingGroup('Temuan Audit', 'LEGACY', m.auditFindings || []);
    }
    return (
      renderFindingGroup('Validasi Kanon Deterministik', 'DETERMINISTIK', det) +
      renderFindingGroup('Temuan Agent AI Live', 'MODEL AI LIVE', mod) +
      renderFindingGroup('Temuan Simulasi Demo', 'SIMULASI DEMO', sim)
    );
  }

  function renderBlockedCardHtml(msg) {
    var b = msg.blocked;
    if (!b) return '';
    var en = isEn();
    var isFlkrMissing = b.flkrStatus === 'MISSING';
    var isControlCenterCode = [
      'EMERGENCY_STOP_ACTIVE',
      'SPEND_LIMIT_EXCEEDED',
      'REQUEST_COST_LIMIT_EXCEEDED',
      'WORKFLOW_CALL_LIMIT_EXCEEDED',
      'LIVE_FEATURE_FLAG_DISABLED',
      'NOT_CONFIGURED',
      'PRIVACY_POLICY_VIOLATION',
      'AI_CONTROL_STORE_UNAVAILABLE'
    ].indexOf(b.code) !== -1;
    var targetTab = b.code === 'PRIVACY_POLICY_VIOLATION' ? 'privacy' : 'provider';
    var costNote = '';
    if (b.reconciliationRequired && b.uncertainCostHeldUsd > 0) {
      costNote = '<div class="section-sub mono" style="margin-top:4px;">Reservasi anggaran ditahan konservatif ($' + Number(b.uncertainCostHeldUsd).toFixed(4) + ') hingga rekonsiliasi selesai.</div>';
    } else if (b.code === 'AUDIT_OUTPUT_INVALID') {
      costNote = '<div class="section-sub mono" style="margin-top:4px;">Keluaran agent audit tidak memenuhi skema JSON terstruktur (canonPassed: false).</div>';
    }
    return (
      '<div class="ai-blocked-card" role="alert">' +
        '<div class="ai-blocked-head">' +
          '<strong class="mono">' + esc(b.code || 'CANON_BLOCKED') + '</strong>' +
          '<span class="mono">' + esc(b.canonVersion || '') + '</span>' +
        '</div>' +
        '<div class="ai-blocked-msg">' + esc(b.error || '') + '</div>' +
        costNote +
        (Array.isArray(b.reasons) && b.reasons.length
          ? '<ul class="ai-blocked-list">' + b.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>'
          : '') +
        (isFlkrMissing && !state.useDemoV119Fixture
          ? '<div class="ai-blocked-actions">' +
              '<button type="button" class="btn btn-primary btn-xs" data-enable-demo-flkr="' + esc(msg.id) + '">' + (en ? 'Enable FLKR v1.19-Mock &amp; Retry' : 'Aktifkan Fixture Uji FLKR v1.19-Mock &amp; Ulangi') + '</button>' +
              '<button type="button" class="btn btn-ghost btn-xs" data-open-aicc-tab="integrity">' + (en ? 'View Integrity Report' : 'Lihat Laporan Integritas') + '</button>' +
            '</div>'
          : (isControlCenterCode
              ? '<div class="ai-blocked-actions">' +
                  '<button type="button" class="btn btn-primary btn-xs" data-open-aicc-tab="' + targetTab + '">' + (en ? 'Open AI Control Center' : 'Buka AI Control Center') + '</button>' +
                '</div>'
              : '')) +
      '</div>'
    );
  }

  function renderProposalHtml(msg) {
    var p = msg.proposal;
    if (!p) return '';
    var en = isEn();
    var prefs = getPrefs();
    var expandDiff = prefs.aiAutoExpandDiff !== false;
    var deltaSign = p.diff && p.diff.deltaWords > 0 ? '+' : '';
    var statusBadge = p.status === 'accepted'
      ? '<span class="ai-prop-status accepted">' + (en ? 'Accepted &amp; Applied' : 'Diterima &amp; Diterapkan') + '</span>'
      : (p.status === 'rejected'
          ? '<span class="ai-prop-status rejected">' + (en ? 'Rejected' : 'Ditolak') + '</span>'
          : (p.status === 'conflict'
              ? '<span class="ai-prop-status conflict">' + (en ? 'REVISION CONFLICT' : 'KONFLIK REVISI') + '</span>'
              : '<span class="ai-prop-status pending">' + (en ? 'Proposal · Unsaved' : 'Usulan · Belum Disimpan') + '</span>'));

    return (
      '<div class="ai-proposal-card" data-proposal-msg="' + esc(msg.id) + '">' +
        '<div class="ai-prop-head">' +
          '<strong>' + esc(p.title) + '</strong>' +
          statusBadge +
        '</div>' +
        '<div class="ai-prop-meta mono">' +
          '<span>' + (en ? 'Ch ' : 'Bab ') + esc(p.chapterId || '') + '</span>' +
          '<span>' + (en ? 'Canon ' : 'Kanon ') + esc(p.canonVersion || '') + '</span>' +
          '<span>Rev ' + esc((p.draftRevisionId || '').slice(0, 14)) + '</span>' +
        '</div>' +
        (p.conflictMessage
          ? '<div class="ai-conflict-alert" role="alert">' +
              '<strong>' + (en ? 'REVISION CONFLICT:' : 'KONFLIK REVISI TERDETEKSI:') + '</strong> ' + esc(p.conflictMessage) +
            '</div>'
          : '') +
        '<div class="ai-prop-metrics mono">' +
          '<span class="diff-stat-add">+' + (p.diff ? p.diff.addedLines : 0) + ' ' + (en ? 'lines' : 'baris') + '</span>' +
          '<span class="diff-stat-del">−' + (p.diff ? p.diff.removedLines : 0) + ' ' + (en ? 'lines' : 'baris') + '</span>' +
          '<span>' + deltaSign + (p.diff ? p.diff.deltaWords : 0) + ' ' + esc(tr('cards.wordsUnit', 'kata')) + '</span>' +
        '</div>' +
        '<details class="ai-prop-details"' + (expandDiff ? ' open' : '') + '>' +
          '<summary>' + (en ? 'Preview &amp; Line Diff (proposalOnly · no auto-save)' : 'Pratinjau &amp; Diff Perubahan (proposalOnly · tidak auto-save)') + '</summary>' +
          renderDiffHtml(p.diff) +
        '</details>' +
        (p.status === 'pending'
          ? '<div class="ai-prop-actions">' +
              '<button type="button" class="btn btn-emerald btn-xs" data-prop-accept="' + esc(msg.id) + '">' + (en ? 'Accept Proposal' : 'Terima Usulan') + '</button>' +
              '<button type="button" class="btn btn-rose btn-xs" data-prop-reject="' + esc(msg.id) + '">' + (en ? 'Reject Proposal' : 'Tolak Usulan') + '</button>' +
            '</div>'
          : '') +
      '</div>'
    );
  }

  function inspectorList(items) {
    return items.length ? '<ul>' + items.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') + '</ul>' :
      '<p>—</p>';
  }

  function renderWorkflowDetails(run, data, busy) {
    if (!run || !run.registry) return '';
    function detail(title, content) {
      return '<details><summary>' + esc(title) + '</summary>' + content + '</details>';
    }
    var button = function (action, label) {
      return '<button type="button" class="btn btn-ghost btn-xs" data-workflow-action="' + action + '"' +
        (busy ? ' disabled' : '') + '>' + esc(label) + '</button>';
    };
    var stateName = run.status;
    var canStep = ['RECEIVED', 'READY', 'REVISING', 'PAUSED'].includes(stateName);
    var canCancel = canStep || stateName === 'AWAITING_HUMAN_APPROVAL';
    var controls = '<div class="ai-inspector-actions">' + button('REFRESH', 'Muat ulang') +
      (canStep ? button('STEP', 'Lanjutkan satu tahap') + button('RESUME', 'Lanjutkan workflow') : '') +
      (canStep && stateName !== 'PAUSED' ? button('PAUSE', 'Jeda') : '') +
      (canCancel ? button('CANCEL', 'Batalkan') : '') + '</div>';
    var latest = function (kind) {
      return run.registry.filter(function (item) { return item.kind === kind; }).at(-1);
    };
    var blueprint = latest('CHAPTER_BLUEPRINT');
    var editorial = latest('EDITORIAL_REPORT');
    var patch = latest('REVISION_PATCH');
    var blind = latest('INDEPENDENT_ASSESSMENT');
    var audit = latest('AUDIT_REPORT');
    var prev = run.artifacts.at(-2);
    var current = run.artifacts.at(-1);
    var versions = '<p>' + esc(run.artifacts.map(function (item) {
      return 'v' + item.version + ' · ' + item.draftStatus;
    }).join(' → ') || 'Belum ada draf') + '</p>';
    if (prev && current) {
      versions += '<div class="ai-version-comparison"><section><strong>v' + esc(prev.version) + '</strong><pre>' +
        esc(prev.text) + '</pre></section><section><strong>v' + esc(current.version) + '</strong><pre>' +
        esc(current.text) + '</pre></section></div>';
    }
    return '<p>Revisi ' + esc(run.revision) + ' / 2 · Workflow v' + esc(run.version) + '</p>' + controls +
      detail('Studio Overview', inspectorList(run.tasks.map(function (task) {
        return task.agent + ' · ' + task.code + ' · ' + task.state;
      }))) +
      detail('Director Center · Chapter Blueprint', blueprint ? '<p>' + esc(blueprint.payload.objective || 'Tujuan tidak tersedia') + '</p>' +
        inspectorList(blueprint.payload.scenes.map(function (scene) {
          return (scene.anchor || 'Bab') + ' · POV ' + scene.pov + ' · ' + (scene.objectives || []).join(', ');
        })) + inspectorList((blueprint.payload.mandatoryEvents || []).map(function (event) {
          return typeof event === 'string' ? event : event.eventId + ' · ' + event.requirement;
        })) : '<p>Blueprint belum tersimpan.</p>') +
      detail('Author Writing Workspace · Versi draf', versions) +
      detail('Editor Revision Workspace', editorial ? inspectorList([editorial.payload.judgment,
        editorial.payload.changeType, editorial.payload.material ? 'Perlu validasi Guardian' : 'Perubahan lokal'].filter(Boolean)
          .concat(patch ? patch.payload.edits.map(function (edit) { return 'Rentang ' + edit.start + '–' + edit.end +
            ' → ' + JSON.stringify(edit.text); }) : [])) : '<p>Belum disunting.</p>') +
      detail('Auditor Quality Workspace', inspectorList([blind ? 'Pass 1 tersimpan · cakupan ' + blind.payload.coverage + '%' : 'Pass 1 menunggu',
        audit ? 'Pass 2 tersimpan · cakupan ' + audit.payload.coverage + '%' : 'Pass 2 menunggu',
        'Kualitas sastra model nyata belum divalidasi.']
        .concat(blind ? blind.payload.assessment.map(function (item) { return item.code + ' · ' + item.verdict; }) : [])
        .concat(audit ? audit.payload.verified.map(function (item) { return item.findingId + ' · ' +
          (item.stillResolved ? 'Tetap terselesaikan' : 'Temuan muncul kembali'); }) : []))) +
      detail('Final Quality Gate', run.quality ? '<p>Verdict runtime ' + esc(run.quality.verdict) + ' · ' +
        esc(run.quality.numericSource) + '</p>' + inspectorList(run.quality.checks.map(function (check) {
          return check.id + ' · ' + check.status;
        })) + (run.quality.narrativeCoverage ? inspectorList(run.quality.narrativeCoverage.events.map(function (event) {
          return event.eventId + ' · ' + event.status + ' · ' + event.evidenceAnchors.map(function (anchor) { return anchor.evidenceRef; }).join(', ');
        })) : '') : '<p>Belum dinilai.</p>') +
      detail('Memory Inspector · Checkpoint', '<p>State naratif sintetis terpin ' + esc(run.approvedNarrativeState.length) +
        '</p>' + inspectorList(run.checkpoints.map(function (checkpoint) {
        return 'v' + checkpoint.version + ' · ' + checkpoint.state + ' · ' + checkpoint.hash.slice(0, 12);
      }))) +
      detail('Resource Center', '<p>Estimasi USD ' + esc(run.estimatedPaidUsd) + ' · Aktual USD ' + esc(run.actualPaidUsd) + '</p>' +
        inspectorList(run.attempts.map(function (attempt) { return attempt.state + ' · ' + (attempt.latency_ms == null ? '—' : attempt.latency_ms + ' ms'); }))) +
      detail('Approval Inbox', run.approval ? '<p>' + esc(run.approval.required ?
        'Review sintetis memerlukan akun pemilik, snapshot aktif, quality gate, dan artifact v' + run.approval.artifactVersion :
        run.approval.decision) + '</p>' + (run.approval.required && run.approval.mode !== 'SIMULATION_PROPOSAL_REVIEW' && data && data.ownerAuthenticated ?
          button('ACCEPT_SIMULATION_REVIEW', 'Sahkan review sintetis') + button('REJECT', 'Tolak hasil simulasi') : '') :
        '<p>Belum ada permintaan review.</p>');
  }

  function renderInspector() {
    if (!root.TWStorage.getServerMeta().intelligenceFoundation) return '';
    var inspector = state.inspector;
    var options = inspector.options;
    var data = inspector.data;
    var pkg = data && data.contextPackage;
    var readiness = data && data.readiness;
    var run = inspector.run;
    function select(name, label, values) {
      return '<label>' + esc(label) + '<select class="select" name="' + name + '" aria-label="' + esc(label) + '"' +
        (inspector.busy ? ' disabled' : '') + '>' + values.map(function (value) {
        return '<option value="' + esc(value[0]) + '"' + (options[name] === value[0] ? ' selected' : '') + '>' +
          esc(value[1]) + '</option>';
      }).join('') + '</select></label>';
    }
    function row(label, value) {
      return '<dt>' + esc(label) + '</dt><dd>' + esc(value == null ? '—' : String(value)) + '</dd>';
    }
    var controlHtml = inspector.open ? '<form class="ai-inspector-form">' +
      select('sourceMode', 'Sumber', [['SYNTHETIC', 'Fixture sintetis'], ['ACTUAL', 'Kesiapan sumber aktual']]) +
      select('agentId', 'Agent', (data ? data.profiles : [[options.agentId, options.agentId]])
        .map(function (role) { return role.agentId ? [role.agentId, role.role] : role; })) +
      '<label>Target bab<input class="input" name="targetChapter" maxlength="4" pattern="N[0-9]{3}" required value="' +
        esc(options.targetChapter) + '"></label>' +
      select('contextMode', 'Mode konteks', ['QUICK_ASSIST', 'STANDARD', 'FULL_PRODUCTION']
        .map(function (mode) { return [mode, mode]; })) +
      '<div class="ai-inspector-actions"><button type="submit" class="btn btn-ghost btn-xs"' +
        (inspector.busy ? ' disabled' : '') + '>Periksa konteks</button>' +
      '<button type="button" class="btn btn-primary btn-xs" data-inspector-run' +
        (options.sourceMode === 'SYNTHETIC' && !inspector.busy ? '' : ' disabled') + '>Jalankan simulasi</button>' +
      '<button type="button" class="btn btn-ghost btn-xs" data-inspector-defer' +
      (options.sourceMode === 'SYNTHETIC' && !inspector.busy ? '' : ' disabled') + '>Mulai bertahap</button></div></form>' : '';
    var contextHtml = data && readiness ? '<dl class="ai-inspector-facts">' +
      row('Agent terpilih', data.profile.role + ' · ' + data.profile.agentId) +
      row('Target bab', data.task.targetChapter) + row('Mode konteks', data.task.contextMode) +
      row('Runtime', data.release || data.runtime) + row('Spesifikasi', data.specificationStatus) + row('Validasi', data.validationStatus) +
      row('Canon wajib', readiness.requiredCanonVersion) + row('Canon terdeteksi', readiness.detectedCanonVersion) +
      row('Snapshot', pkg ? pkg.sourceSnapshot.id : 'Belum aktif') +
      (pkg ? row('Versi snapshot sintetis', pkg.sourceSnapshot.detectedCanonVersion) +
        row('Waktu adegan / POV', [pkg.storyTime, pkg.scenePOV].filter(function (v) { return v != null; }).join(' · ') || '—') +
        row('Verifikasi FLKR', pkg.flkrVerification.status + ' · ' + pkg.flkrVerification.categoriesCovered + ' kategori sampel') +
        row('Paket konteks', pkg.budget.inputTokens + ' / ' + pkg.budget.inputLimit + ' token · ' + pkg.budget.countKind) : '') +
      row('Semantic retrieval', data.semanticRetrieval) + row('Model nyata', data.realModel) +
      row('Inference berbayar', data.paidInference) +
      '</dl><details><summary>Kesiapan sumber aktual · ' + esc(readiness.status) + '</summary><dl class="ai-inspector-facts">' +
      row('Integritas SHA-256', readiness.integrity.status) + row('Otoritas', readiness.integrity.authority) +
      row('Volume terdeteksi', readiness.detectedVolumes.join(', ')) +
      row('Volume resmi diimpor', readiness.importedVolumes.length) +
      row('Volume belum diimpor', readiness.missingVolumes.join(', ')) +
      row('Kartu bab terdeteksi', readiness.outlineCoverage.detectedChapterCards + ' / ' + readiness.outlineCoverage.expected) +
      row('Naskah terdeteksi', readiness.manuscriptCoverage.detectedRecords) +
      row('Naskah disahkan dan diimpor', readiness.manuscriptCoverage.approvedImported) +
      row('FLKR disahkan', readiness.flkrCoverage.approvedCategories + ' / ' + readiness.flkrCoverage.expected) +
      row('Panduan gaya / diksi terdeteksi', [readiness.styleAndDictionCoverage.styleDetected,
        readiness.styleAndDictionCoverage.dictionDetected].map(function (found) { return found ? 'Ada' : 'Belum ada'; }).join(' / ')) +
      row('Konflik sumber aktual', readiness.unresolvedSourceConflicts.status) + '</dl></details>' +
      '<details' + (data.missingContext.length ? ' open' : '') + '><summary>Konteks belum tersedia (' +
      data.missingContext.length + ')</summary>' + inspectorList(data.missingContext.map(function (item) {
        return typeof item === 'string' ? item : item.id + ' · ' + item.reason;
      })) + '</details>' : '';
    if (pkg) {
      contextHtml += '<details open><summary>Sumber dan anchor (' + pkg.retrievedSources.length + ')</summary>' +
        inspectorList(pkg.retrievedSources.map(function (ref) {
          return ref.sourceId + '@' + ref.sourceVersion + '#' + ref.anchor + ' · ' + ref.authorityStatus +
            ' · ' + ref.scope + (ref.mandatory ? ' · WAJIB' : '');
        })) + '</details><details><summary>Konteks wajib (' + pkg.mandatoryRules.length + ')</summary>' +
        inspectorList(pkg.mandatoryRules) + '</details><details><summary>Batas karakter dan POV</summary>' +
        inspectorList([].concat(pkg.creativeBoundaries, pkg.characterKnowledge.map(function (item) { return item.text; }),
          pkg.firstLifeKnowledge.map(function (item) {
            return item.flkr.kind === 'CATEGORY_ONLY' ? item.flkr.category + ' · detail belum diketahui' : item.text;
          }))) + '</details><details' + (pkg.unresolvedConflicts.length ? ' open' : '') + '><summary>Konflik sumber (' +
        pkg.unresolvedConflicts.length + ')</summary>' +
        inspectorList(pkg.unresolvedConflicts.map(function (item) { return item.code + ' · ' + item.evidenceIds.join(', '); })) +
        '</details><details><summary>Context Validation Gate</summary>' + inspectorList(pkg.validationFindings.map(function (check) {
          return check.id + ' · ' + check.status + ' · ' + check.reason;
        })) + '</details>';
    }
    var runHtml = run ? '<div class="ai-inspector-result"><strong>Output simulasi · ' + esc(run.status) + '</strong>' +
      '<p>Biaya aktual USD ' + esc(run.actualPaidUsd) + '</p>' +
      (run.approval ? '<p>Keputusan Project Owner diperlukan.</p>' : '') +
      (run.block ? '<p>' + esc(run.block.code + ' · ' + run.block.reason) + '</p>' : '') +
      inspectorList(run.stages.map(function (stage) { return stage.agentId + ' · ' + stage.status + ' · ' +
        (stage.executionMode || 'tanpa inference') + (stage.artifactVersion == null ? '' : ' · Usulan v' + stage.artifactVersion); })) +
      (run.artifacts.length ? '<details><summary>Usulan draf simulasi</summary><p>' +
        esc(run.artifacts[run.artifacts.length - 1].text).replace(/\n/g, '<br>') + '</p></details>' : '') +
      '<details><summary>Guardian Findings · Temuan (' + run.findings.length + ')</summary>' +
      inspectorList(run.findings.map(function (finding) { return finding.code + ' · ' + finding.message +
        (finding.evidence.length ? ' · ' + finding.evidence.map(function (ref) {
          return ref.sourceId + '#' + ref.anchor;
        }).join(', ') : ''); })) + '</details>' + renderWorkflowDetails(run, data, inspector.busy) + '</div>' : '';

    var history = inspector.open && data && data.recentWorkflows && data.recentWorkflows.length ?
      '<details><summary>Workflow tersimpan</summary>' + data.recentWorkflows.map(function (item) {
        return '<button type="button" class="btn btn-ghost btn-xs" data-workflow-ref="' + esc(item.id) + '">' +
          esc(item.chapter + ' · ' + item.state + ' · ' + item.id.slice(0, 8)) + '</button>';
      }).join('') + '</details>' : '';
    return '<details class="ai-inspector" id="ai-context-inspector"' + (inspector.open ? ' open' : '') +
      '><summary>Context Inspector</summary>' + controlHtml + '<div aria-live="polite">' +
      (inspector.busy ? '<p>Memproses konteks…</p>' : '') +
      (inspector.error ? '<p role="alert">' + esc(inspector.error) + '</p>' : '') + '</div>' +
      runHtml + history + contextHtml + '</details>';
  }

  var chapterTaskLabels = {
    PLAN: 'AI Director · rencana dan konteks', AUTHOR: 'AI Author · draf bab utuh', GUARDIAN: 'Canon Guardian · fakta dan kesinambungan',
    EDITOR: 'AI Editor · suntingan', REVALIDATE: 'Canon Guardian · pemeriksaan ulang', AUDIT_BLIND: 'AI Auditor · audit independen',
    AUDIT_VERIFY: 'AI Auditor · verifikasi revisi', QUALITY: 'Pemeriksaan akhir', RELEASE: 'AI Director · siap ditinjau'
  };
  var chapterTaskStates = { PENDING: 'Menunggu', RUNNING: 'Sedang berjalan', DONE: 'Selesai', SKIPPED: 'Tidak diperlukan', BLOCKED: 'Terhenti', UNCERTAIN: 'Perlu pemulihan' };

  function renderChapterWriting() {
    var chapter = state.chapterWriting;
    var progress = chapter.progress;
    var status = progress ? progress.proposal ? 'Draf usulan tersimpan · ' + progress.proposal.words + ' kata' :
      progress.active ? 'Menulis Bab ' + progress.chapter.slice(1) : 'Alur berhenti · ' + progress.status : '';
    return (progress || chapter.error || chapter.history.length ? '<section class="ai-inspector" aria-label="Penulisan bab">' : '') +
      (progress ? '<div aria-live="polite"><strong>' + esc(status) + '</strong><p>Simulasi · USD 0</p>' +
        '<ol>' + progress.tasks.map(function (task) {
          return '<li>' + esc((chapterTaskLabels[task.code] || task.code) + ' · ' + (chapterTaskStates[task.state] || task.state)) +
            (task.model ? '<br><small>' + esc(task.model + ' · ' + task.endpoint) + '</small>' : '') + '</li>';
        }).join('') + '</ol>' + (progress.block ? '<p>' + esc(progress.block.reason) + '</p>' : '') + '</div>' +
        (progress.canonChecks && progress.canonChecks.length ? '<details><summary>Hasil pemeriksaan kanon</summary>' +
          inspectorList(progress.canonChecks.map(function (check) {
            return check.caseId + ' · ' + check.status + ' · ' + (check.evidenceRef || check.message);
          })) + '</details>' : '') : '') +
      (chapter.error ? '<p role="alert">' + esc(chapter.error) + '</p>' : '') +
      (chapter.draft ? '<section aria-label="Draf usulan bab"><h3>Draf usulan Bab ' + esc(progress.chapter.slice(1)) + '</h3>' +
        '<div class="ai-chapter-prose" data-chapter-draft>' + esc(chapter.draft) + '</div></section>' : '') +
      (chapter.history.length ? '<details' + (!progress ? ' open' : '') + '><summary>Draf usulan tersimpan</summary>' +
        chapter.history.map(function (item) { return '<button type="button" class="btn btn-ghost btn-xs" data-chapter-run="' +
          esc(item.id) + '">Buka draf usulan Bab ' + esc(item.chapter.slice(1)) + '</button>'; }).join('') + '</details>' : '') +
      (progress || chapter.error || chapter.history.length ? '</section>' : '');
  }

  async function refreshChapterHistory() {
    var result = await root.TWStorage.getIntelligenceHistory();
    state.chapterWriting.history = result.workflows.filter(function (run) {
      return run.chapterCommand && run.state === 'AWAITING_HUMAN_APPROVAL';
    });
  }

  async function openChapterProposal(progress) {
    if (!progress.proposal) return;
    var artifact = await root.TWStorage.getIntelligenceArtifact(progress.id, progress.proposal.id);
    state.chapterWriting.draft = artifact.payload.text;
  }

  async function runChapterCommand(command) {
    var chapter = state.chapterWriting;
    if (state.busy || chapter.busy) return;
    if (!root.TWStorage.getServerMeta().intelligenceFoundation) {
      chapter.error = 'Penulisan otomatis lima agen belum tersedia di lingkungan ini.';
      render();
      return;
    }
    Object.assign(chapter, { busy: true, progress: null, draft: null, error: null });
    state.statusText = 'Memulai penulisan bab…';
    render();
    try {
      chapter.progress = await root.TWStorage.runIntelligenceSimulation({ command: command });
      while (chapter.progress.active) {
        render();
        await new Promise(function (resolve) { setTimeout(resolve, 100); });
        chapter.progress = await root.TWStorage.getChapterWritingProgress(chapter.progress.id);
      }
      await openChapterProposal(chapter.progress);
      await refreshChapterHistory();
    } catch (error) {
      chapter.error = error.message;
    } finally {
      chapter.busy = false;
      state.statusText = chapter.progress && chapter.progress.proposal ? 'Draf usulan tersimpan' : 'SIAGA';
      render();
    }
  }

  async function fetchInspector(run, defer) {
    var inspector = state.inspector;
    if (inspector.busy) return;
    inspector.busy = true;
    inspector.error = null;
    render();
    try {
      if (run) {
        inspector.run = await root.TWStorage.runIntelligenceSimulation({
          targetChapter: inspector.options.targetChapter, contextMode: inspector.options.contextMode, defer: !!defer,
          quickAgent: inspector.options.contextMode === 'QUICK_ASSIST'
            ? (inspector.options.agentId === 'AGT-04' ? 'AGT-04' : 'AGT-02') : undefined
        });
      }
      inspector.data = await root.TWStorage.inspectIntelligence(inspector.options);
    } catch (error) {
      inspector.error = error.message;
    } finally {
      inspector.busy = false;
      render();
    }
  }

  function bindInspector(panel) {
    var details = panel.querySelector('#ai-context-inspector');
    if (!details) return;
    details.addEventListener('toggle', function () {
      if (!details.isConnected || state.inspector.open === details.open) return;
      state.inspector.open = details.open;
      if (details.open && !state.inspector.data) fetchInspector(false);
      else if (details.open) render();
    });
    var form = details.querySelector('form');
    if (!form) return;
    function submit(run, defer) {
      state.inspector.options = Object.fromEntries(new FormData(form));
      state.inspector.run = null;
      fetchInspector(run, defer);
    }
    form.addEventListener('submit', function (event) { event.preventDefault(); submit(false); });
    form.querySelectorAll('select').forEach(function (field) {
      field.addEventListener('change', function () { if (form.checkValidity()) submit(false); });
    });
    form.querySelector('[data-inspector-run]').addEventListener('click', function () {
      if (form.reportValidity()) submit(true);
    });
    form.querySelector('[data-inspector-defer]').addEventListener('click', function () {
      if (form.reportValidity()) submit(true, true);
    });
    details.querySelectorAll('[data-workflow-ref], [data-workflow-action]').forEach(function (button) {
      button.addEventListener('click', async function () {
        var inspector = state.inspector;
        if (inspector.busy) return;
        var run = inspector.run;
        var ref = button.getAttribute('data-workflow-ref');
        var action = button.getAttribute('data-workflow-action');
        inspector.busy = true;
        inspector.error = null;
        render();
        try {
          if (ref || action === 'REFRESH') inspector.run = await root.TWStorage.getIntelligenceWorkflow(ref || run.id);
          else if (action === 'ACCEPT_SIMULATION_REVIEW' || action === 'REJECT') {
            inspector.run = await root.TWStorage.reviewIntelligence(Object.assign({}, run.approval, {
              runId: run.id, expectedVersion: run.version, decision: action
            }));
          } else inspector.run = await root.TWStorage.controlIntelligence({
            runId: run.id, expectedVersion: run.version, action: action
          });
          inspector.data = await root.TWStorage.inspectIntelligence(inspector.options);
        } catch (error) {
          inspector.error = error.message;
        } finally {
          inspector.busy = false;
          render();
        }
      });
    });
  }

  function render() {
    if (!state.slotEl) return;
    var previousStream = state.slotEl.querySelector('#ai-chat-stream');
    var scrollPosition = previousStream ? previousStream.scrollTop : 0;
    var previousInput = state.slotEl.querySelector('#ai-chat-input');
    var inputText = previousInput ? previousInput.value : '';
    var keepInputFocus = previousInput && document.activeElement === previousInput;
    ensureWelcomeMessage();

    var sim = root.TWAiAgentSim;
    var role = getRoleMeta(state.roleId);
    var chId = (state.context && state.context.chapterId) || 'N001';
    var prefs = getPrefs();
    var en = isEn();

    var aiPos = prefs.aiPanelPosition === 'left' ? 'left' : 'right';
    var aiSize = (prefs.aiPanelSize === 'compact' || prefs.aiPanelSize === 'wide') ? prefs.aiPanelSize : 'medium';
    var showContextTags = prefs.aiShowContextTags !== false;
    var responseStyle = prefs.aiResponseStyle === 'detailed' ? 'detailed' : 'concise';
    var onDemand = prefs.onDemandAiPanel !== false;

    var roleTabsHtml = (sim && Array.isArray(sim.ROLES) ? sim.ROLES : []).map(function (r) {
      var active = r.id === state.roleId;
      return '<button type="button" class="ai-role-btn' + (active ? ' active' : '') + '" data-ai-role="' + r.id + '" ' +
        'style="--role-color:' + r.color + ';--role-rgb:' + r.colorRgb + ';" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="ai-role-dot"></span>' +
        '<span>' + esc(r.shortName) + '</span>' +
      '</button>';
    }).join('');

    var workflowOptsHtml = WORKFLOWS.map(function (w) {
      return '<option value="' + esc(w.id) + '"' + (w.id === state.workflowId ? ' selected' : '') + '>' + esc(w.label) + '</option>';
    }).join('');

    var quickActionsHtml = (role.quickActions || []).map(function (qa) {
      return '<button type="button" class="btn btn-ghost btn-xs ai-qa-btn" data-ai-qa="' + esc(qa.id) + '"' + (state.busy ? ' disabled' : '') + '>' + esc(qa.label) + '</button>';
    }).join('');

    var messagesHtml = state.messages.map(function (m) {
      var minBadge = (showContextTags && m.contextMinimization)
        ? '<span class="mono ai-min-pill" title="Minimalisasi konteks kanon">' + esc((m.contextMinimization.reductionPercent || 0) + '% lebih ringkas · ' + (m.contextMinimization.packagedTokens || 0) + ' tok') + '</span>'
        : '';
      var injBadge = m.promptInjection && m.promptInjection.detected
        ? '<div class="ai-sec-alert mono">PERISAI INJEKSI: ' + Number(m.promptInjection.count) + ' pola prompt injection dinetralkan sebagai data teks tak tepercaya.</div>'
        : '';
      return (
        '<div class="ai-msg-block">' +
          (m.userPrompt ? '<div class="ai-msg-user">' + esc(m.userPrompt) + '</div>' : '') +
          '<div class="ai-msg-agent" style="--role-color:' + esc(m.roleColor || '#06B6D4') + ';">' +
            '<div class="ai-msg-agent-head">' +
              '<strong style="color:' + esc(m.roleColor || '#06B6D4') + ';">' + esc(m.roleName) + '</strong>' +
              '<span class="mono ai-sim-tag">' + esc(m.tagLabel || 'TAHAP 4 · MOCK') + '</span>' +
            '</div>' +
            (m.text ? '<div class="ai-msg-text">' + esc(m.text).replace(/\n/g, '<br />') + '</div>' : '') +
            injBadge +
            renderBlockedCardHtml(m) +
            renderStagesHtml(m.stages) +
            renderAuditFindingsHtml(m) +
            (showContextTags && m.usedContext && m.usedContext.length
              ? '<div class="ai-msg-ctx mono">' + (en ? 'Canon Sources: ' : 'Sumber Kanon: ') + esc(m.usedContext.join(' · ')) + ' ' + minBadge + '</div>'
              : '') +
            renderProposalHtml(m) +
          '</div>' +
        '</div>'
      );
    }).join('');

    var panelCls = 'ai-agent-panel' +
      (state.desktopOpen ? ' desktop-open' : ' desktop-collapsed') +
      ' snap-' + state.mobileSnap +
      ' ai-size-' + aiSize +
      ' ai-style-' + responseStyle +
      (onDemand && state.mobileSnap === 'collapsed' ? ' mobile-ondemand-hidden' : '');

    state.slotEl.setAttribute('data-ai-pos', aiPos);
    state.slotEl.classList.toggle('ai-pos-left', aiPos === 'left');
    state.slotEl.classList.toggle('sheet-active', state.mobileSnap !== 'collapsed');
    document.body.classList.toggle('ai-sheet-open', isMobileViewport() && state.mobileSnap !== 'collapsed');
    var wsRow = state.slotEl.closest ? state.slotEl.closest('.writer-workspace-row') : null;
    if (wsRow) {
      wsRow.classList.toggle('ai-dock-open', !!state.desktopOpen);
      wsRow.classList.toggle('ai-dock-left', aiPos === 'left');
    }

    state.slotEl.innerHTML =
      '<aside class="' + panelCls + '" id="ai-agent-panel" data-snap="' + state.mobileSnap + '" aria-label="Panel AI Writing Agent Tahap 4">' +
        /* Mobile Drag Handle & 3-Snap Header */
        '<div class="ai-sheet-handle-bar" id="ai-sheet-handle">' +
          '<div class="ai-sheet-grab" aria-hidden="true"></div>' +
          '<div class="ai-sheet-bar-row">' +
            '<div class="ai-sheet-bar-title">' +
              '<span class="ai-live-dot" style="background:' + role.color + ';"></span>' +
              '<strong>' + esc(tr('ai.title', 'AI Agent')) + '</strong>' +
              '<span class="sim-chip">T5A · READY</span>' +
              '<span class="mono section-sub ai-agent-status-mini">' + esc(role.shortName) + '</span>' +
            '</div>' +
            '<div class="ai-sheet-snaps" role="group" aria-label="Ukuran Panel Mobile">' +
              '<button type="button" class="btn btn-ghost btn-xs" data-open-aicc-tab="provider" title="Buka AI Control Center">Kontrol</button>' +
              '<button type="button" class="btn btn-ghost btn-xs' + (state.mobileSnap === 'collapsed' ? ' active-snap' : '') + '" data-ai-snap="collapsed">' + esc(tr('ai.snapClose', 'Tutup')) + '</button>' +
              '<button type="button" class="btn btn-ghost btn-xs' + (state.mobileSnap === 'half' ? ' active-snap' : '') + '" data-ai-snap="half">' + esc(tr('ai.snapHalf', '65%')) + '</button>' +
              '<button type="button" class="btn btn-ghost btn-xs' + (state.mobileSnap === 'expanded' ? ' active-snap' : '') + '" data-ai-snap="expanded">' + esc(tr('ai.snapFull', 'Penuh')) + '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        /* Desktop Header */
        '<div class="ai-panel-header">' +
          '<div style="min-width:0;">' +
            '<div class="ai-panel-title-row">' +
              '<strong>' + esc(tr('ai.title', 'AI Agent')) + '</strong>' +
              '<span class="sim-chip">T5A · READY</span>' +
            '</div>' +
            '<div class="mono ai-status-line" id="ai-agent-status">' + esc(state.statusText) + '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">' +
            '<button type="button" class="btn btn-ghost btn-xs" id="ai-open-control-center" title="Buka AI Control Center">Kontrol AI</button>' +
            '<button type="button" class="icon-btn" id="ai-desktop-close" aria-label="' + esc(tr('ai.collapse', 'Ciutkan')) + '" title="' + esc(tr('ai.collapse', 'Ciutkan')) + '">✕</button>' +
          '</div>' +
        '</div>' +

        /* Explicit Non-Production Simulation Banner */
        '<div class="ai-sim-banner" role="note">' +
          '<strong>TAHAP 5A · KNOWLEDGE ENGINE &amp; LIVE READINESS (LIVE FLAGS DEFAULT OFF)</strong>' +
          (responseStyle === 'detailed'
            ? '<span>Konteks kanon diambil mandiri oleh server <code>/api/ai-agent</code>. Seluruh provider live nonaktif secara default; usulan tidak pernah auto-save atau mengubah kanon.</span>'
            : '') +
        '</div>' +

        /* 5 Agent Role Selector */
        '<div class="ai-role-strip" role="tablist" aria-label="Pilih 5 Peran AI Agent">' +
          roleTabsHtml +
        '</div>' +
        (responseStyle === 'detailed' && role.tagline ? '<div class="ai-role-tagline">' + esc(role.tagline) + '</div>' : '') +

        /* Workflow Router + Demo v1.19 FLKR Fixture Switch */
        '<div class="ai-controls-block">' +
          '<div class="ai-wf-row">' +
            '<select id="ai-workflow-select" class="select" aria-label="Pilih Workflow AI">' + workflowOptsHtml + '</select>' +
            '<button type="button" class="btn btn-primary btn-xs" id="ai-run-workflow-btn"' + (state.busy ? ' disabled' : '') + '>' + (state.busy ? (en ? 'Running…' : 'Berjalan…') : (en ? 'Run' : 'Jalankan')) + '</button>' +
          '</div>' +
          '<label class="ai-demo-fixture-toggle" title="Khusus Demo Mode pada fixture lokal v1.18 agar dapat menguji alur penuh tanpa mengubah data/bible.md">' +
            '<input type="checkbox" id="ai-demo-v119-toggle"' + (state.useDemoV119Fixture ? ' checked' : '') + ' />' +
            '<span>Fixture Uji FLKR v1.19-Mock (Demo Lokal · ' + esc(chId) + ')</span>' +
          '</label>' +
          '<div class="ai-qa-strip" aria-label="Aksi Cepat Agent">' + quickActionsHtml + '</div>' +
        '</div>' +

        /* Chat Stream */
        '<div class="ai-chat-stream" id="ai-chat-stream">' +
          renderChapterWriting() + renderInspector() + messagesHtml +
        '</div>' +

        /* Chat Input */
        '<form class="ai-chat-form" id="ai-chat-form">' +
          '<input type="text" id="ai-chat-input" class="input" placeholder="' + (en ? ('Instruction for ' + esc(role.name) + ' or Mulai menulis Bab 30') : ('Mulai menulis Bab 30 / instruksi ' + esc(role.name))) + '" autocomplete="off"' + (state.busy || state.chapterWriting.busy ? ' disabled' : '') + ' />' +
          (state.busy
            ? '<button type="button" class="btn btn-rose btn-sm" id="ai-chat-cancel">' + (en ? 'Cancel' : 'Batal') + '</button>'
            : '<button type="submit" class="btn btn-primary btn-sm" id="ai-chat-send"' + (state.chapterWriting.busy ? ' disabled' : '') + '>' + esc(tr('ai.send', 'Kirim')) + '</button>') +
        '</form>' +
      '</aside>';

    bindEvents();
    var chatInput = state.slotEl.querySelector('#ai-chat-input');
    if (chatInput && !chatInput.disabled) {
      chatInput.value = inputText;
      if (keepInputFocus) {
        chatInput.focus();
        chatInput.setSelectionRange(previousInput.selectionStart, previousInput.selectionEnd);
      }
    }
    var stream = state.slotEl.querySelector('#ai-chat-stream');
    if (stream) stream.scrollTop = state.inspector.open ? scrollPosition : stream.scrollHeight;
  }

  async function executeWorkflow(promptText, workflowOverride) {
    if (state.busy) return;
    var freshCtx = (root.TWWriterView && root.TWWriterView.getActiveContext)
      ? root.TWWriterView.getActiveContext()
      : state.context;
    state.context = freshCtx;

    var chId = (freshCtx && freshCtx.chapterId) || 'N001';
    var wfId = workflowOverride || state.workflowId;
    var role = getRoleMeta(state.roleId);
    var sentFingerprint = (root.TWWriterView && typeof root.TWWriterView.getDraftFingerprint === 'function')
      ? root.TWWriterView.getDraftFingerprint()
      : String((freshCtx && freshCtx.chapter && freshCtx.chapter.content) || '').length;

    state.busy = true;
    state.abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    state.statusText = 'MEMUAT KANON DI SERVER (' + chId + ')…';
    if (isMobileViewport() && state.mobileSnap === 'collapsed') {
      state.mobileSnap = 'half';
    }
    render();

    try {
      var res = await TWStorage.runAiAgent({
        chapterId: chId,
        workflow: wfId,
        roleId: state.roleId,
        prompt: promptText || getWorkflowLabel(wfId),
        workingDraftText: (freshCtx && freshCtx.chapter && freshCtx.chapter.content) || '',
        useDemoV119Fixture: Boolean(state.useDemoV119Fixture),
        bypassDedup: true
      }, state.abortCtrl ? state.abortCtrl.signal : undefined);

      var data = res.data || {};
      var formattedSources = Array.isArray(data.sources)
        ? data.sources.slice(0, 8).map(function (s) {
            return typeof s === 'string' ? s : ((s.code || s.id || '') + (s.tier ? ' (' + s.tier + ')' : ''));
          })
        : [];
      if (!res.ok || !data.ok) {
        state.messages.push({
          id: 'ai_err_' + Date.now(),
          roleId: state.roleId,
          roleName: role.name + ' · ' + getWorkflowLabel(wfId),
          roleColor: '#F43F5E',
          tagLabel: data.code || ('HTTP ' + res.status),
          userPrompt: promptText || getWorkflowLabel(wfId),
          text: '',
          blocked: {
            code: data.code || 'CANON_BLOCKED',
            error: data.error || 'Permintaan AI diblokir oleh backend.',
            reasons: data.blockedReasons || data.violations || data.validationErrors || [],
            canonVersion: data.canonVersion || '',
            flkrStatus: data.flkrStatus || '',
            reconciliationRequired: Boolean(data.reconciliationRequired),
            uncertainCostHeldUsd: Number(data.uncertainCostHeldUsd || 0)
          },
          deterministicFindings: data.deterministicFindings || [],
          modelFindings: data.modelFindings || [],
          simulationFindings: data.simulationFindings || [],
          retryMeta: { prompt: promptText, workflow: wfId },
          usedContext: formattedSources,
          proposal: null,
          createdAt: new Date().toISOString()
        });
        state.statusText = (data.code || 'BLOCKED') + ' · ' + chId;
      } else {
        var proposalObj = data.proposedText !== null && data.proposedText !== undefined
          ? {
              title: 'Usulan ' + (data.workflow && data.workflow.label ? data.workflow.label : wfId),
              chapterId: data.chapterId,
              canonVersion: data.canonVersion,
              draftRevisionId: data.draftRevisionId,
              clientFingerprintAtRequest: sentFingerprint,
              afterText: data.proposedText,
              diff: data.diff,
              status: 'pending',
              conflictMessage: ''
            }
          : null;

        var summaryText = (data.workflow && data.workflow.multiStage)
          ? ('Alur ' + data.workflow.label + ' selesai dalam ' + (data.stages ? data.stages.length : 1) + ' tahap agent pada ' + data.chapterId + ' (' + data.canonVersion + ').')
          : ((data.stages && data.stages[0] && data.stages[0].summary) || 'Analisis selesai.');

        state.messages.push({
          id: 'ai_ok_' + Date.now(),
          roleId: state.roleId,
          roleName: (data.workflow && data.workflow.label) || role.name,
          roleColor: role.color,
          tagLabel: (data.providerId || 'demo').toUpperCase() + ' · ' + (data.canonVersion || ''),
          userPrompt: promptText || getWorkflowLabel(wfId),
          text: summaryText + (data.manuscriptStatus === 'BELUM_TERSEDIA' ? '\nCatatan: ' + data.manuscriptNotice : ''),
          stages: data.stages || [],
          auditFindings: data.auditFindings || [],
          deterministicFindings: data.deterministicFindings || [],
          modelFindings: data.modelFindings || [],
          simulationFindings: data.simulationFindings || [],
          promptInjection: data.promptInjection || null,
          contextMinimization: data.contextMinimization || null,
          usedContext: formattedSources.length ? formattedSources : [chId],
          proposal: proposalObj,
          createdAt: new Date().toISOString()
        });
        state.statusText = proposalObj ? 'USULAN SIAP (BELUM DISIMPAN)' : 'AUDIT SELESAI · MOCK';
      }
    } catch (err) {
      if (state.app && state.app.handleCloudAuthError && state.app.handleCloudAuthError(err)) {
        state.busy = false;
        return;
      }
      var cancelled = err && err.name === 'AbortError';
      state.messages.push({
        id: 'ai_net_' + Date.now(),
        roleId: state.roleId,
        roleName: role.name,
        roleColor: '#F43F5E',
        tagLabel: cancelled ? 'DIBATALKAN' : 'GALAT',
        userPrompt: promptText || getWorkflowLabel(wfId),
        text: cancelled ? 'Permintaan AI dibatalkan oleh pengarang.' : ('Gagal menghubungi /api/ai-agent: ' + ((err && err.message) || 'kesalahan jaringan.')),
        proposal: null,
        createdAt: new Date().toISOString()
      });
      state.statusText = cancelled ? 'DIBATALKAN' : 'GALAT KONEKSI';
    } finally {
      state.busy = false;
      state.abortCtrl = null;
      if (state.messages.length > 24) state.messages = state.messages.slice(-24);
      render();
    }
  }

  function handleProposalDecision(msgId, decision) {
    var target = null;
    for (var i = 0; i < state.messages.length; i++) {
      if (state.messages[i].id === msgId) { target = state.messages[i]; break; }
    }
    if (!target || !target.proposal || target.proposal.status !== 'pending') return;

    if (decision === 'accept') {
      /* Optimistic Concurrency Check — blokir penerapan otomatis jika bab atau isi naskah telah berubah */
      var curCtx = (root.TWWriterView && root.TWWriterView.getActiveContext) ? root.TWWriterView.getActiveContext() : null;
      var curChId = curCtx && curCtx.chapterId;
      var curFingerprint = (root.TWWriterView && typeof root.TWWriterView.getDraftFingerprint === 'function')
        ? root.TWWriterView.getDraftFingerprint()
        : null;

      if (curChId && target.proposal.chapterId && curChId !== target.proposal.chapterId) {
        target.proposal.status = 'conflict';
        target.proposal.conflictMessage = 'Bab aktif sekarang (' + curChId + ') berbeda dengan bab asal usulan (' + target.proposal.chapterId + '). Buka kembali ' + target.proposal.chapterId + ' atau jalankan ulang permintaan.';
        state.statusText = 'KONFLIK BAB · DIBLOKIR';
        if (state.app) state.app.toast('Penerapan diblokir: bab aktif berubah sejak usulan dibuat.');
        render();
        return;
      }

      if (curFingerprint !== null && target.proposal.clientFingerprintAtRequest !== undefined && curFingerprint !== target.proposal.clientFingerprintAtRequest) {
        target.proposal.status = 'conflict';
        target.proposal.conflictMessage = 'Naskah pada ' + target.proposal.chapterId + ' telah disunting sejak usulan dibuat (optimistic concurrency). Jalankan ulang permintaan AI agar tidak menimpa suntingan terbaru Anda.';
        state.statusText = 'KONFLIK REVISI · DIBLOKIR';
        if (state.app) state.app.toast('Konflik revisi terdeteksi: usulan diblokir agar suntingan terbaru tidak tertimpa.');
        render();
        return;
      }

      if (root.TWWriterView && typeof root.TWWriterView.applyExternalRevision === 'function') {
        root.TWWriterView.applyExternalRevision(
          target.proposal.afterText,
          'Sebelum ' + target.roleName + ' (Usulan AI Tahap 4)'
        );
      }
      target.proposal.status = 'accepted';
      state.statusText = 'USULAN DITERAPKAN (DAPAT DI-UNDO)';
      if (state.app) state.app.toast('Usulan diterapkan ke editor ' + target.proposal.chapterId + ' (snapshot cadangan tersimpan).');
    } else {
      target.proposal.status = 'rejected';
      state.statusText = 'USULAN DITOLAK';
      if (state.app) state.app.toast('Usulan AI ditolak; naskah tetap utuh.');
    }
    render();
  }

  function setMobileSnap(snap) {
    if (['collapsed', 'half', 'expanded'].indexOf(snap) === -1) return;
    state.mobileSnap = snap;
    if (snap !== 'collapsed' && root.TWRadialNav) {
      root.TWRadialNav.close(false);
    }
    render();
  }

  function bindEvents() {
    var panel = state.slotEl && state.slotEl.querySelector('#ai-agent-panel');
    if (!panel) return;
    bindInspector(panel);

    var closeBtn = panel.querySelector('#ai-desktop-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        state.desktopOpen = false;
        var shell = document.querySelector('.writer-shell');
        if (shell) shell.classList.remove('has-ai-dock');
        var hdrBtn = document.getElementById('wr-ai-toggle-btn');
        if (hdrBtn) {
          hdrBtn.classList.remove('btn-primary');
          hdrBtn.classList.add('btn-ai-toggle');
        }
        render();
      });
    }

    var ctrlBtn = panel.querySelector('#ai-open-control-center');
    if (ctrlBtn) {
      ctrlBtn.addEventListener('click', function () {
        if (root.TWAiControlCenter) root.TWAiControlCenter.open('provider');
      });
    }

    panel.querySelectorAll('[data-open-aicc-tab]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (root.TWAiControlCenter) root.TWAiControlCenter.open(btn.getAttribute('data-open-aicc-tab'));
      });
    });

    panel.querySelectorAll('[data-ai-snap]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        setMobileSnap(btn.getAttribute('data-ai-snap'));
      });
    });

    var handle = panel.querySelector('#ai-sheet-handle');
    if (handle) {
      handle.addEventListener('pointerdown', function (e) {
        if (e.target.closest('button')) return;
        state.dragStartY = e.clientY;
        state.dragDeltaY = 0;
      });
      handle.addEventListener('pointermove', function (e) {
        if (state.dragStartY === null) return;
        state.dragDeltaY = e.clientY - state.dragStartY;
      });
      handle.addEventListener('pointerup', function (e) {
        if (state.dragStartY === null) return;
        var dy = state.dragDeltaY;
        state.dragStartY = null;
        state.dragDeltaY = 0;
        if (Math.abs(dy) < 18) {
          if (!e.target.closest('button')) {
            setMobileSnap(state.mobileSnap === 'collapsed' ? 'half' : (state.mobileSnap === 'half' ? 'expanded' : 'collapsed'));
          }
          return;
        }
        if (dy < -30 && root.TWAiAgentSim) {
          setMobileSnap(root.TWAiAgentSim.nextSheetSnap(state.mobileSnap, 'up'));
        } else if (dy > 30 && root.TWAiAgentSim) {
          setMobileSnap(root.TWAiAgentSim.nextSheetSnap(state.mobileSnap, 'down'));
        }
      });
    }

    panel.querySelectorAll('[data-ai-role]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.roleId = btn.getAttribute('data-ai-role');
        if (ROLE_DEFAULT_WORKFLOW[state.roleId]) {
          state.workflowId = ROLE_DEFAULT_WORKFLOW[state.roleId];
        }
        state.statusText = 'SIAGA · ' + getRoleMeta(state.roleId).shortName.toUpperCase();
        render();
      });
    });

    var wfSel = panel.querySelector('#ai-workflow-select');
    if (wfSel) {
      wfSel.addEventListener('change', function () {
        state.workflowId = wfSel.value;
        for (var i = 0; i < WORKFLOWS.length; i++) {
          if (WORKFLOWS[i].id === state.workflowId) {
            state.roleId = WORKFLOWS[i].role;
            break;
          }
        }
        render();
      });
    }

    var runWfBtn = panel.querySelector('#ai-run-workflow-btn');
    if (runWfBtn) {
      runWfBtn.addEventListener('click', function () {
        executeWorkflow(getWorkflowLabel(state.workflowId), state.workflowId);
      });
    }

    var demoToggle = panel.querySelector('#ai-demo-v119-toggle');
    if (demoToggle) {
      demoToggle.addEventListener('change', function () {
        state.useDemoV119Fixture = demoToggle.checked;
        state.statusText = state.useDemoV119Fixture ? 'FIXTURE UJI v1.19-MOCK AKTIF' : 'MODE KETAT v1.18 (CANON BLOCKED)';
        render();
      });
    }

    panel.querySelectorAll('[data-enable-demo-flkr]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mid = btn.getAttribute('data-enable-demo-flkr');
        var retry = null;
        for (var i = 0; i < state.messages.length; i++) {
          if (state.messages[i].id === mid && state.messages[i].retryMeta) {
            retry = state.messages[i].retryMeta;
            break;
          }
        }
        state.useDemoV119Fixture = true;
        executeWorkflow(retry ? retry.prompt : getWorkflowLabel(state.workflowId), retry ? retry.workflow : state.workflowId);
      });
    });

    panel.querySelectorAll('[data-ai-qa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var qaId = btn.getAttribute('data-ai-qa');
        var mappedWf = QA_TO_WORKFLOW[qaId] || state.workflowId;
        state.workflowId = mappedWf;
        executeWorkflow(btn.textContent, mappedWf);
      });
    });

    panel.querySelectorAll('[data-prop-accept]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleProposalDecision(btn.getAttribute('data-prop-accept'), 'accept');
      });
    });
    panel.querySelectorAll('[data-prop-reject]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleProposalDecision(btn.getAttribute('data-prop-reject'), 'reject');
      });
    });

    var cancelBtn = panel.querySelector('#ai-chat-cancel');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        if (state.abortCtrl) state.abortCtrl.abort();
      });
    }

    var form = panel.querySelector('#ai-chat-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var inp = panel.querySelector('#ai-chat-input');
        var val = inp ? inp.value.trim() : '';
        if (!val) return;
        inp.value = '';
        if (/^mulai\s+menulis\s+bab\b/iu.test(val)) runChapterCommand(val);
        else executeWorkflow(val, state.workflowId);
      });
    }
    panel.querySelectorAll('[data-chapter-run]').forEach(function (button) {
      button.addEventListener('click', async function () {
        var chapter = state.chapterWriting;
        if (chapter.busy) return;
        Object.assign(chapter, { busy: true, error: null, draft: null });
        try {
          chapter.progress = await root.TWStorage.getChapterWritingProgress(button.getAttribute('data-chapter-run'));
          await openChapterProposal(chapter.progress);
        } catch (error) {
          chapter.error = error.message;
        } finally {
          chapter.busy = false;
          render();
        }
      });
    });
  }

  function syncBodyState() {
    var mounted = !!(state.slotEl && document.body.contains(state.slotEl));
    document.body.classList.toggle('ai-sheet-open', mounted && isMobileViewport() && state.mobileSnap !== 'collapsed');
  }

  root.TWAiAgentPanel = {
    init: function (app) {
      state.app = app;
      if (!state.initializedDefaultOpen && app && app.uiPrefs) {
        state.desktopOpen = Boolean(app.uiPrefs.aiPanelDefaultOpen);
        state.initializedDefaultOpen = true;
      }
      if (typeof window !== 'undefined' && !state._resizeBound) {
        state._resizeBound = true;
        window.addEventListener('resize', syncBodyState, { passive: true });
      }
    },
    mount: function (slotEl, ctx) {
      state.slotEl = slotEl;
      state.context = ctx;
      render();
      if (root.TWStorage.getServerMeta().intelligenceFoundation && !state.chapterWriting.busy) {
        refreshChapterHistory().then(function () { if (state.chapterWriting.history.length) render(); }).catch(function () {});
      }
    },
    onChapterChanged: function (ctx) {
      state.context = ctx;
      if (state.slotEl) render();
    },
    onLeaveWriter: function () {
      document.body.classList.remove('ai-sheet-open');
    },
    refreshPreferences: function () {
      if (state.slotEl) render();
    },
    toggle: function () {
      if (isMobileViewport()) {
        setMobileSnap(state.mobileSnap === 'collapsed' ? 'half' : 'collapsed');
      } else {
        state.desktopOpen = !state.desktopOpen;
        render();
      }
    },
    setMobileSnap: setMobileSnap,
    isDesktopOpen: function () { return state.desktopOpen; }
  };
})(typeof self !== 'undefined' ? self : this);
