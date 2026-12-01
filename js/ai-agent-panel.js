/*
 * THE WORLD STUDIO — AI Writing Agent Demo Panel (Tahap 3 · UI Preferences Aware)
 * Desktop: Panel samping kolapsibel (posisi kanan/kiri, ukuran compact/medium/wide).
 * Mobile: Bottom Sheet 3 posisi (collapsed, 65% layar, expanded) + mode On-Demand.
 * SELALU berjalan dalam MODE SIMULASI OFFLINE (BUKAN AI PRODUKSI).
 */
(function (root) {
  'use strict';

  var state = {
    app: null,
    slotEl: null,
    context: null,
    roleId: 'director',
    desktopOpen: false,
    mobileSnap: 'collapsed', // 'collapsed' | 'half' | 'expanded'
    statusText: 'SIAGA · SIMULASI',
    enabledContext: ['chapter', 'card', 'audit', 'pins', 'continuity'],
    messages: [],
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

  function ensureWelcomeMessage() {
    if (state.messages.length > 0 || !root.TWAiAgentSim) return;
    var chId = (state.context && state.context.chapterId) || 'N001';
    state.messages.push({
      id: 'sim_welcome',
      isSimulation: true,
      simulationNotice: root.TWAiAgentSim.SIMULATION_NOTICE,
      roleId: 'director',
      roleName: 'AI Director',
      roleColor: '#06B6D4',
      userPrompt: '',
      text: isEn()
        ? ('AI Writing Agent runs in OFFLINE SIMULATION MODE (local demo without paid AI APIs). Pick one of 5 roles or run a quick action to preview revisions & diff for ' + chId + '.')
        : ('Panel AI Writing Agent berjalan dalam MODE SIMULASI OFFLINE (demo lokal tanpa API AI berbayar). Pilih salah satu dari 5 peran agent atau jalankan aksi cepat untuk menguji pratinjau revisi & diff pada ' + chId + '.'),
      usedContext: [chId, 'Kartu Bab V8'],
      proposal: null,
      createdAt: new Date().toISOString()
    });
  }

  function renderDiffHtml(diff) {
    if (!diff || !Array.isArray(diff.chunks)) return '';
    var previewChunks = diff.chunks.slice(0, 40);
    return (
      '<div class="ai-prop-diff">' +
        previewChunks.map(function (c) {
          var sign = c.type === 'add' ? '+' : (c.type === 'del' ? '−' : ' ');
          return '<div class="ai-diff-row diff-' + c.type + '">' +
            '<span class="diff-sign mono">' + sign + '</span>' +
            '<span>' + esc(c.text || ' ') + '</span>' +
          '</div>';
        }).join('') +
        (diff.chunks.length > 40 ? '<div class="section-sub" style="padding:4px 8px;">… +' + (diff.chunks.length - 40) + ' lines</div>' : '') +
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
      ? '<span class="ai-prop-status accepted">' + (en ? 'Accepted & Applied' : 'Diterima &amp; Diterapkan') + '</span>'
      : (p.status === 'rejected'
          ? '<span class="ai-prop-status rejected">' + (en ? 'Rejected' : 'Ditolak') + '</span>'
          : '<span class="ai-prop-status pending">' + (en ? 'Pending Author Review' : 'Menunggu Persetujuan Penulis') + '</span>');

    return (
      '<div class="ai-proposal-card" data-proposal-msg="' + esc(msg.id) + '">' +
        '<div class="ai-prop-head">' +
          '<strong>' + esc(p.title) + '</strong>' +
          statusBadge +
        '</div>' +
        '<div class="section-sub">' + esc(p.summary) + '</div>' +
        '<div class="ai-prop-metrics mono">' +
          '<span class="diff-stat-add">+' + (p.diff ? p.diff.addedLines : 0) + '</span>' +
          '<span class="diff-stat-del">−' + (p.diff ? p.diff.removedLines : 0) + '</span>' +
          '<span>' + deltaSign + (p.diff ? p.diff.deltaWords : 0) + ' ' + esc(tr('cards.wordsUnit', 'kata')) + '</span>' +
        '</div>' +
        '<details class="ai-prop-details"' + (expandDiff ? ' open' : '') + '>' +
          '<summary>' + (en ? 'Preview &amp; Line Diff' : 'Pratinjau &amp; Diff Perubahan') + '</summary>' +
          renderDiffHtml(p.diff) +
        '</details>' +
        (p.status === 'pending'
          ? '<div class="ai-prop-actions">' +
              '<button type="button" class="btn btn-emerald btn-xs" data-prop-accept="' + esc(msg.id) + '">' + (en ? 'Accept Proposal' : 'Terima Usulan') + '</button>' +
              '<button type="button" class="btn btn-rose btn-xs" data-prop-reject="' + esc(msg.id) + '">' + (en ? 'Reject' : 'Tolak Usulan') + '</button>' +
            '</div>'
          : '') +
      '</div>'
    );
  }

  function render() {
    if (!state.slotEl || !root.TWAiAgentSim) return;
    ensureWelcomeMessage();

    var sim = root.TWAiAgentSim;
    var role = sim.getRole(state.roleId);
    var chId = (state.context && state.context.chapterId) || 'N001';
    var prefs = getPrefs();
    var en = isEn();

    var aiPos = prefs.aiPanelPosition === 'left' ? 'left' : 'right';
    var aiSize = (prefs.aiPanelSize === 'compact' || prefs.aiPanelSize === 'wide') ? prefs.aiPanelSize : 'medium';
    var showContextTags = prefs.aiShowContextTags !== false;
    var responseStyle = prefs.aiResponseStyle === 'detailed' ? 'detailed' : 'concise';
    var onDemand = prefs.onDemandAiPanel !== false;

    var roleTabsHtml = sim.ROLES.map(function (r) {
      var active = r.id === state.roleId;
      return '<button type="button" class="ai-role-btn' + (active ? ' active' : '') + '" data-ai-role="' + r.id + '" ' +
        'style="--role-color:' + r.color + ';--role-rgb:' + r.colorRgb + ';" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="ai-role-dot"></span>' +
        '<span>' + esc(r.shortName) + '</span>' +
      '</button>';
    }).join('');

    var contextPillsHtml = showContextTags
      ? sim.DEFAULT_CONTEXT_PILLS.map(function (p) {
          var active = state.enabledContext.indexOf(p.id) !== -1;
          var lbl = p.id === 'chapter' ? chId : p.label;
          return '<button type="button" class="ai-ctx-pill' + (active ? ' active' : '') + '" data-ai-ctx="' + p.id + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
            (active ? '✓ ' : '') + esc(lbl) +
          '</button>';
        }).join('')
      : '';

    var quickActionsHtml = role.quickActions.map(function (qa) {
      return '<button type="button" class="btn btn-ghost btn-xs ai-qa-btn" data-ai-qa="' + esc(qa.id) + '">' + esc(qa.label) + '</button>';
    }).join('');

    var messagesHtml = state.messages.map(function (m) {
      return (
        '<div class="ai-msg-block">' +
          (m.userPrompt
            ? '<div class="ai-msg-user">' + esc(m.userPrompt) + '</div>'
            : '') +
          '<div class="ai-msg-agent" style="--role-color:' + esc(m.roleColor) + ';">' +
            '<div class="ai-msg-agent-head">' +
              '<strong style="color:' + esc(m.roleColor) + ';">' + esc(m.roleName) + '</strong>' +
              '<span class="mono ai-sim-tag">' + esc(tr('ai.demoBadge', 'SIMULASI')) + '</span>' +
            '</div>' +
            '<div class="ai-msg-text">' + esc(m.text).replace(/\n/g, '<br />') + '</div>' +
            (showContextTags && m.usedContext && m.usedContext.length
              ? '<div class="ai-msg-ctx mono">' + (en ? 'Context: ' : 'Konteks: ') + esc(m.usedContext.join(' · ')) + '</div>'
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
      '<aside class="' + panelCls + '" id="ai-agent-panel" data-snap="' + state.mobileSnap + '" aria-label="Panel AI Writing Agent Demo">' +
        /* Mobile Drag Handle & 3-Snap Header */
        '<div class="ai-sheet-handle-bar" id="ai-sheet-handle">' +
          '<div class="ai-sheet-grab" aria-hidden="true"></div>' +
          '<div class="ai-sheet-bar-row">' +
            '<div class="ai-sheet-bar-title">' +
              '<span class="ai-live-dot" style="background:' + role.color + ';"></span>' +
              '<strong>' + esc(tr('ai.title', 'AI Agent')) + '</strong>' +
              '<span class="sim-chip">' + esc(tr('ai.demoBadge', 'SIMULASI')) + '</span>' +
              '<span class="mono section-sub ai-agent-status-mini">' + esc(role.shortName) + '</span>' +
            '</div>' +
            '<div class="ai-sheet-snaps" role="group" aria-label="Ukuran Panel Mobile">' +
              '<button type="button" class="btn btn-ghost btn-xs' + (state.mobileSnap === 'collapsed' ? ' active-snap' : '') + '" data-ai-snap="collapsed">' + esc(tr('ai.snapClose', 'Tutup')) + '</button>' +
              '<button type="button" class="btn btn-ghost btn-xs' + (state.mobileSnap === 'half' ? ' active-snap' : '') + '" data-ai-snap="half">' + esc(tr('ai.snapHalf', '65%')) + '</button>' +
              '<button type="button" class="btn btn-ghost btn-xs' + (state.mobileSnap === 'expanded' ? ' active-snap' : '') + '" data-ai-snap="expanded">' + esc(tr('ai.snapFull', 'Penuh')) + '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        /* Desktop Header */
        '<div class="ai-panel-header">' +
          '<div>' +
            '<div class="ai-panel-title-row">' +
              '<strong>' + esc(tr('ai.title', 'AI Writing Agent')) + '</strong>' +
              '<span class="sim-chip">' + esc(tr('ai.demoBadge', 'MODE SIMULASI')) + '</span>' +
            '</div>' +
            '<div class="mono ai-status-line" id="ai-agent-status">' + esc(state.statusText) + '</div>' +
          '</div>' +
          '<button type="button" class="icon-btn" id="ai-desktop-close" aria-label="' + esc(tr('ai.collapse', 'Ciutkan')) + '" title="' + esc(tr('ai.collapse', 'Ciutkan')) + '">✕</button>' +
        '</div>' +

        /* Explicit Non-Production Simulation Banner */
        '<div class="ai-sim-banner" role="note">' +
          '<strong>' + esc(sim.SIMULATION_NOTICE) + '</strong>' +
          (responseStyle === 'detailed'
            ? '<span>' + (en ? 'Offline deterministic simulation for workflow preview; zero external API inference.' : 'Simulasi lokal deterministik untuk pratinjau alur kerja; tanpa panggilan API AI eksternal.') + '</span>'
            : '') +
        '</div>' +

        /* 5 Agent Role Selector */
        '<div class="ai-role-strip" role="tablist" aria-label="Pilih 5 Peran AI Agent">' +
          roleTabsHtml +
        '</div>' +
        (responseStyle === 'detailed' ? '<div class="ai-role-tagline">' + esc(role.tagline) + '</div>' : '') +

        /* Context Pills & Quick Actions */
        '<div class="ai-controls-block">' +
          (contextPillsHtml ? '<div class="ai-ctx-strip" aria-label="Context Pills">' + contextPillsHtml + '</div>' : '') +
          '<div class="ai-qa-strip" aria-label="Aksi Cepat Agent">' + quickActionsHtml + '</div>' +
        '</div>' +

        /* Chat Stream */
        '<div class="ai-chat-stream" id="ai-chat-stream">' +
          messagesHtml +
        '</div>' +

        /* Chat Input */
        '<form class="ai-chat-form" id="ai-chat-form">' +
          '<input type="text" id="ai-chat-input" class="input" placeholder="' + (en ? ('Send simulation prompt to ' + esc(role.name) + '…') : ('Kirim instruksi simulasi ke ' + esc(role.name) + '…')) + '" autocomplete="off" />' +
          '<button type="submit" class="btn btn-primary btn-sm" id="ai-chat-send">' + esc(tr('ai.send', 'Kirim')) + '</button>' +
        '</form>' +
      '</aside>';

    bindEvents();
    var stream = state.slotEl.querySelector('#ai-chat-stream');
    if (stream) stream.scrollTop = stream.scrollHeight;
  }

  function runSimulation(promptText, actionId) {
    if (!root.TWAiAgentSim) return;
    state.statusText = 'MEMINDAI KANON (' + ((state.context && state.context.chapterId) || 'N001') + ')…';
    var stEl = document.getElementById('ai-agent-status');
    if (stEl) stEl.textContent = state.statusText;

    var freshCtx = (root.TWWriterView && root.TWWriterView.getActiveContext)
      ? root.TWWriterView.getActiveContext()
      : state.context;
    state.context = freshCtx;

    var turn = root.TWAiAgentSim.simulateAgentTurn({
      roleId: state.roleId,
      prompt: promptText,
      actionId: actionId,
      context: freshCtx,
      enabledContext: state.enabledContext
    });

    state.messages.push(turn);
    if (state.messages.length > 24) state.messages = state.messages.slice(-24);
    state.statusText = turn.proposal ? 'USULAN REVISI SIAP · SIMULASI' : 'SIAGA · SIMULASI';

    if (isMobileViewport() && state.mobileSnap === 'collapsed') {
      state.mobileSnap = 'half';
    }
    render();
  }

  function handleProposalDecision(msgId, decision) {
    var target = null;
    for (var i = 0; i < state.messages.length; i++) {
      if (state.messages[i].id === msgId) { target = state.messages[i]; break; }
    }
    if (!target || !target.proposal || target.proposal.status !== 'pending') return;

    if (decision === 'accept') {
      if (root.TWWriterView && typeof root.TWWriterView.applyExternalRevision === 'function') {
        root.TWWriterView.applyExternalRevision(
          target.proposal.afterText,
          'Sebelum ' + target.roleName + ' (Simulasi)'
        );
      }
      target.proposal.status = 'accepted';
      state.statusText = 'USULAN DITERIMA · SIMULASI';
      if (state.app) state.app.toast(isEn()
        ? ('Simulation proposal from ' + target.roleName + ' applied (Undo supported).')
        : ('Usulan simulasi ' + target.roleName + ' diterapkan ke naskah (dapat di-Undo).'));
    } else {
      target.proposal.status = 'rejected';
      state.statusText = 'USULAN DITOLAK · SIMULASI';
      if (state.app) state.app.toast(isEn()
        ? 'Simulation proposal rejected; manuscript unchanged.'
        : 'Usulan simulasi ditolak; naskah tetap utuh.');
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
        if (dy < -30) {
          setMobileSnap(root.TWAiAgentSim.nextSheetSnap(state.mobileSnap, 'up'));
        } else if (dy > 30) {
          setMobileSnap(root.TWAiAgentSim.nextSheetSnap(state.mobileSnap, 'down'));
        }
      });
    }

    panel.querySelectorAll('[data-ai-role]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.roleId = btn.getAttribute('data-ai-role');
        state.statusText = 'SIAGA · SIMULASI';
        render();
      });
    });

    panel.querySelectorAll('[data-ai-ctx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-ai-ctx');
        var idx = state.enabledContext.indexOf(id);
        if (idx === -1) state.enabledContext.push(id);
        else if (state.enabledContext.length > 1) state.enabledContext.splice(idx, 1);
        render();
      });
    });

    panel.querySelectorAll('[data-ai-qa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        runSimulation(btn.textContent, btn.getAttribute('data-ai-qa'));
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

    var form = panel.querySelector('#ai-chat-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var inp = panel.querySelector('#ai-chat-input');
        var val = inp ? inp.value.trim() : '';
        if (!val) return;
        inp.value = '';
        runSimulation(val, '');
      });
    }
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
