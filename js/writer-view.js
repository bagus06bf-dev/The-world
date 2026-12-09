/*
 * The World Studio — Ruang Kerja Penulisan Modern Editorial (TW-UX-002)
 * Manuscript-First IDE Bab N001–N550, Contextual Tools, Collapsible Side Panes,
 * Undo/Redo, Version History & Snapshots, Line Diff, Autosave & Recovery, Focus Mode, Co-Pilot & Audit V9.
 */
(function (root) {
  'use strict';

  var GATES = [
    { key: 'k1', code: 'V9.K.1', title: 'Kebenaran Dunia & Tanggal Kanon', desc: 'Fakta, usia, skor, dan tanggal sesuai pemilik fakta V1–V7.' },
    { key: 'k2', code: 'V9.K.2', title: 'Bobot Satu Pengalaman Utama (≥ 3.000 kata)', desc: 'Satu peristiwa sentral jelas dan memenuhi batas minimal 3.000 kata.' },
    { key: 'k3', code: 'V9.K.3', title: 'Disiplin POV Terbatas & Batas Informasi', desc: 'Tokoh hanya mengetahui hal yang dialami/diterima pada tanggal adegan.' },
    { key: 'k4', code: 'V9.K.4', title: 'Mutu Bahasa & Kendali Diksi D-01–D-28', desc: 'Bebas klise/pleonasme berlebih, dialog alami, dan sapaan tepat.' },
    { key: 'k5', code: 'V9.K.5', title: 'Serah Terima & Kesinambungan Antarbab', desc: 'Menyambung ending N-1 dan meninggalkan jangkar jelas untuk N+1.' }
  ];

  var LINE_HEIGHT_OPTIONS = [
    { value: 1.5, label: 'Spasi 1.5 (Rapat)', labelEn: '1.5 (Tight)' },
    { value: 1.7, label: 'Spasi 1.7 (Standar)', labelEn: '1.7 (Standard)' },
    { value: 1.85, label: 'Spasi 1.85 (Novel)', labelEn: '1.85 (Novel)' },
    { value: 2.05, label: 'Spasi 2.05 (Lega)', labelEn: '2.05 (Relaxed)' },
    { value: 2.2, label: 'Spasi 2.2 (Editorial)', labelEn: '2.2 (Editorial)' }
  ];

  var state = {
    app: null,
    activeId: 'N001',
    chapter: null,
    prevHandover: '',
    copilotTab: 'card', // 'card' | 'research' | 'audit' | 'history'
    canvasMode: 'edit', // 'edit' | 'preview' | 'diff'
    zenMode: false,
    toolsMenuOpen: false,
    mobileFmtOpen: false,
    mobilePanelOpen: null, // null | 'left' | 'right'
    researchQuery: '',
    saveTimer: null,
    historyTimer: null,
    auditTimer: null,
    autoVersionTimer: null,
    dirty: false,
    saveStatusText: 'Siap menulis',
    history: null,
    recoveryDraft: null,
    diffTargetId: null,
    lastAutoSnapshotContent: ''
  };

  function esc(s) { return TWBibleView.esc(s); }

  function padN(n) { return 'N' + String(n).padStart(3, '0'); }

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

  function formatTimeShort(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleTimeString(isEn() ? 'en-US' : 'id-ID', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  function formatDateTimeShort(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString(isEn() ? 'en-US' : 'id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return iso;
    }
  }

  function computeDraftStats(text, card) {
    var content = String(text || '');
    var words = TWParser.countWords(content);
    var paras = content.split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean);
    var lines = content.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var dialogLines = lines.filter(function (l) { return /^[“"«—]/.test(l) || /[”"]/.test(l); }).length;
    var dialogPct = lines.length ? Math.round((dialogLines / lines.length) * 100) : 0;
    var minRead = Math.max(1, Math.round(words / 220));
    var target = (card && card.target) ? card.target : { min: 3000, max: 5000 };
    var pct = Math.min(100, Math.round((words / Math.max(1, target.min)) * 100));
    return {
      words: words,
      paras: paras.length,
      dialogPct: dialogPct,
      minRead: minRead,
      target: target,
      pct: pct
    };
  }

  function extractScenes(text) {
    var lines = String(text || '').split('\n');
    var scenes = [];
    var cur = { label: isEn() ? 'Opening' : 'Pembuka Bab', offset: 0, words: 0 };
    var charPos = 0;
    var buf = [];
    var sceneCount = 1;

    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      var trimmed = l.trim();
      var isHeading = /^#{1,3}\s+(.+)$/.exec(trimmed);
      var isBreak = /^\*\s*\*\s*\*$/.test(trimmed) || /^---+$/.test(trimmed);
      if (isHeading || isBreak) {
        cur.words = TWParser.countWords(buf.join('\n'));
        if (cur.words > 0 || scenes.length > 0) scenes.push(cur);
        sceneCount++;
        cur = {
          label: isHeading ? isHeading[1] : ((isEn() ? 'Scene ' : 'Adegan ') + sceneCount),
          offset: charPos,
          words: 0
        };
        buf = [];
      } else {
        buf.push(l);
      }
      charPos += l.length + 1;
    }
    cur.words = TWParser.countWords(buf.join('\n'));
    scenes.push(cur);
    return scenes;
  }

  function analyzeDiction(text) {
    var t = String(text || '');
    var findings = [];

    function scanPattern(code, label, re, desc) {
      re.lastIndex = 0;
      var matches = [];
      var m;
      while ((m = re.exec(t)) && matches.length < 25) {
        var start = Math.max(0, m.index - 24);
        var end = Math.min(t.length, m.index + m[0].length + 24);
        matches.push({ term: m[0], snippet: t.slice(start, end).replace(/\s+/g, ' ') });
      }
      if (matches.length) {
        findings.push({ code: code, label: label, count: matches.length, desc: desc, matches: matches, sev: 'warn' });
      }
    }

    scanPattern('D-11', 'Pembuka Birokratis / Administratif',
      /\b(sehubungan dengan hal tersebut|dalam rangka|oleh karena itu dapat disimpulkan|pada kesempatan kali ini|berkenaan dengan hal itu)\b/gi,
      'Hindari pembuka bergaya surat resmi di dalam narasi novel.');

    scanPattern('D-14', 'Pleonasme Emosi & Gestur',
      /\b(menatap dengan tatapan|tersenyum dengan senyuman|melangkah dengan langkah|berkata dengan suara yang|tertawa dengan tawa)\b/gi,
      'Jangan ulangi keterangan emosi atau tindakan yang sudah terlihat dari kata kerja.');

    scanPattern('D-15', 'Hiperbola & Klise Kosong',
      /\b(tatapan sarat makna|aura yang menggetarkan|keheningan yang mencekam|bak dewa|seakan dunia berhenti berputar|mengumumkan kedahsyatan)\b/gi,
      'Ganti abstraksi dramatis dengan detail konkret gerak, jarak, bunyi, atau benda.');

    var passiveChecks = [
      { word: 'menghela napas', re: /\bmenghela napas\b/gi },
      { word: 'mengangguk pelan', re: /\bmengangguk pelan\b/gi },
      { word: 'terdiam sejenak', re: /\bterdiam sejenak\b/gi }
    ];
    passiveChecks.forEach(function (pc) {
      var hits = t.match(pc.re);
      if (hits && hits.length >= 3) {
        findings.push({
          code: 'D-21',
          label: 'Pengulangan Gestur Pasif (“' + pc.word + '”)',
          count: hits.length,
          desc: 'Muncul ' + hits.length + '× dalam bab ini; hindari pengulangan gestur tanpa perubahan keadaan.',
          matches: [{ term: pc.word, snippet: 'Terdeteksi ' + hits.length + ' kemunculan di naskah.' }],
          sev: 'warn'
        });
      }
    });

    var formalWords = t.match(/\b(tersebut|merupakan|secara|guna)\b/gi) || [];
    var totalWords = Math.max(1, TWParser.countWords(t));
    var formalPct = ((formalWords.length / totalWords) * 100).toFixed(1);
    if (formalWords.length >= 8 && (formalWords.length / totalWords) > 0.025) {
      findings.push({
        code: 'D-13',
        label: 'Kepadatan Kata Formal Tinggi',
        count: formalWords.length,
        desc: 'Kata “tersebut/merupakan/secara/guna” mencapai ' + formalPct + '% dari naskah; pertimbangkan kata kerja konkret.',
        matches: [{ term: formalWords.length + ' kata (' + formalPct + '%)', snippet: 'Periksa kalimat dengan kata penghubung administratif.' }],
        sev: 'info'
      });
    }

    return findings;
  }

  function getAllRevisions(ch) {
    if (!ch) return [];
    var snaps = Array.isArray(ch.snapshots) ? ch.snapshots : [];
    var hist = Array.isArray(ch.versionHistory) ? ch.versionHistory : [];
    var combined = [];
    snaps.forEach(function (sn, idx) {
      combined.push({
        id: sn.id || ('snap_' + idx),
        label: sn.label || ('Snapshot #' + (idx + 1)),
        kind: sn.kind || 'snapshot',
        words: Number(sn.words) || TWParser.countWords(sn.content || ''),
        content: String(sn.content || ''),
        createdAt: sn.createdAt || ''
      });
    });
    hist.forEach(function (vh, idx) {
      combined.push({
        id: vh.id || ('hist_' + idx),
        label: vh.label || ('Riwayat #' + (idx + 1)),
        kind: vh.kind || 'auto',
        words: Number(vh.words) || TWParser.countWords(vh.content || ''),
        content: String(vh.content || ''),
        createdAt: vh.createdAt || ''
      });
    });
    return combined;
  }

  function findRevisionById(ch, revId) {
    var all = getAllRevisions(ch);
    if (!all.length) return null;
    if (!revId) return all[0];
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === revId) return all[i];
    }
    return all[0];
  }

  function updateUndoRedoButtons() {
    var btnUndo = document.getElementById('wr-undo-btn');
    var btnRedo = document.getElementById('wr-redo-btn');
    if (btnUndo) btnUndo.disabled = !(state.history && state.history.canUndo());
    if (btnRedo) btnRedo.disabled = !(state.history && state.history.canRedo());
  }

  function updateSaveStatusDisplay(text) {
    state.saveStatusText = text;
    var ind = document.getElementById('wr-save-indicator');
    if (ind) ind.textContent = text;
    var zenSave = document.getElementById('wr-zen-save');
    if (zenSave) zenSave.textContent = text;
  }

  function recordAutoVersionIfChanged(reasonLabel) {
    if (!state.chapter || !root.TWWriterEngine) return;
    var cur = String(state.chapter.content || '');
    if (!cur.trim() || cur === state.lastAutoSnapshotContent) return;
    state.chapter.versionHistory = root.TWWriterEngine.addRevisionEntry(
      state.chapter.versionHistory,
      {
        label: reasonLabel || ((isEn() ? 'Auto Save · ' : 'Riwayat Otomatis · ') + formatTimeShort(new Date().toISOString())),
        kind: 'auto',
        content: cur
      },
      20
    );
    state.lastAutoSnapshotContent = cur;
  }

  async function openChapter(cardId) {
    var doc = state.app.doc;
    if (!doc.cardMap[cardId]) cardId = (doc.cards[0] && doc.cards[0].id) || 'N001';
    state.activeId = cardId;
    state.app.workspace.lastChapter = cardId;
    state.app.pushRecentChapter(cardId);
    state.app.saveWorkspace();

    var badge = document.getElementById('badge-active-ch');
    if (badge) badge.textContent = cardId;

    var ch = await TWStorage.loadChapter(cardId);
    var card = doc.cardMap[cardId];
    if (!ch.title && card) ch.title = card.title;
    if (!ch.timelineNote && card && card.fields.waktu) ch.timelineNote = card.fields.waktu;
    if (!Array.isArray(ch.snapshots)) ch.snapshots = [];
    if (!Array.isArray(ch.versionHistory)) ch.versionHistory = [];

    state.chapter = ch;
    state.lastAutoSnapshotContent = String(ch.content || '');
    state.history = root.TWWriterEngine
      ? root.TWWriterEngine.createHistoryStack(ch.content || '', 80)
      : null;

    var rec = root.TWWriterEngine ? root.TWWriterEngine.loadLocalRecovery(cardId) : null;
    state.recoveryDraft = (root.TWWriterEngine && root.TWWriterEngine.hasRecoverableDraft(ch, rec)) ? rec : null;
    state.diffTargetId = null;
    state.saveStatusText = ch.updatedAt
      ? ((isEn() ? 'Saved · ' : 'Tersimpan · ') + formatTimeShort(ch.updatedAt))
      : (isEn() ? 'Ready' : 'Siap menulis');

    state.prevHandover = '';
    if (card && card.num > 1) {
      var prevId = padN(card.num - 1);
      try {
        var prevCh = await TWStorage.loadChapter(prevId);
        state.prevHandover = prevCh.handoverNote || '';
      } catch (e) { /* abaikan */ }
    }

    renderWriterView();
    if (TWStorage.getServerMeta().experimentalAiEnabled !== false && root.TWAiAgentPanel && typeof root.TWAiAgentPanel.onChapterChanged === 'function') {
      root.TWAiAgentPanel.onChapterChanged(getActiveContext());
    }
  }

  function setZenMode(enabled) {
    state.zenMode = Boolean(enabled);
    if (state.app && state.app.uiPrefs) {
      state.app.uiPrefs.focusMode = state.zenMode;
      TWStorage.saveUiPrefs(state.app.uiPrefs);
    }
    var shellEl = document.getElementById('app-shell');
    if (shellEl) shellEl.classList.toggle('zen-mode', state.zenMode);
    document.body.classList.toggle('zen-active', state.zenMode);
    if (state.zenMode && root.TWRadialNav) {
      root.TWRadialNav.close(false);
    }
    try {
      if (state.zenMode && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        var p = document.documentElement.requestFullscreen();
        if (p && typeof p.catch === 'function') p.catch(function () { /* fallback CSS Zen */ });
      } else if (!state.zenMode && document.fullscreenElement && document.exitFullscreen) {
        var p2 = document.exitFullscreen();
        if (p2 && typeof p2.catch === 'function') p2.catch(function () { /* abaikan */ });
      }
    } catch (e) { /* iframe fullscreen fallback ke CSS Zen */ }
    renderWriterView();
  }

  function getDraftFingerprint() {
    var txt = String(state.activeId || '') + '\n' + String((state.chapter && state.chapter.content) || '');
    var h = 2166136261;
    for (var i = 0; i < txt.length; i++) {
      h ^= txt.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'fp_' + (h >>> 0).toString(16).padStart(8, '0') + '_' + txt.length;
  }

  function getActiveContext() {
    var doc = state.app && state.app.doc;
    var card = doc && doc.cardMap ? (doc.cardMap[state.activeId] || doc.cards[0]) : null;
    var meta = (state.app && state.app.workspace && state.app.workspace.chapterMeta && state.app.workspace.chapterMeta[state.activeId]) || { status: 'belum', gates: {} };
    var ch = state.chapter || { title: '', content: '', timelineNote: '', handoverNote: '', authorNote: '' };
    return {
      chapterId: state.activeId,
      chapter: ch,
      card: card,
      meta: meta,
      doc: doc,
      prevHandover: state.prevHandover,
      draftFingerprint: getDraftFingerprint(),
      dictionFindings: analyzeDiction(ch.content || ''),
      stats: computeDraftStats(ch.content || '', card),
      gates: GATES,
      pinnedRefs: (state.app && state.app.workspace && state.app.workspace.pinnedRefs) || []
    };
  }

  function applyExternalRevision(newContent, label) {
    if (!state.chapter) return false;
    var before = String(state.chapter.content || '');
    var after = String(newContent || '');
    if (before === after) return false;

    if (root.TWWriterEngine) {
      state.chapter.versionHistory = root.TWWriterEngine.addRevisionEntry(
        state.chapter.versionHistory,
        {
          label: label || ('Sebelum Usulan · ' + formatTimeShort(new Date().toISOString())),
          kind: 'ai-sim',
          content: before
        },
        20
      );
      state.lastAutoSnapshotContent = after;
    }

    if (state.history) state.history.push(after);
    state.chapter.content = after;
    if (root.TWWriterEngine) root.TWWriterEngine.saveLocalRecovery(state.activeId, state.chapter);
    state.canvasMode = 'edit';
    scheduleSave();
    renderWriterView();
    if (TWStorage.getServerMeta().experimentalAiEnabled !== false && root.TWAiAgentPanel && typeof root.TWAiAgentPanel.onChapterChanged === 'function') {
      root.TWAiAgentPanel.onChapterChanged(getActiveContext());
    }
    return true;
  }

  function renderDiffCanvasHtml(ch) {
    var en = isEn();
    var revisions = getAllRevisions(ch);
    if (!revisions.length) {
      return '<div class="diff-empty-box">' +
        '<h4>' + (en ? 'No Snapshots or History Available Yet' : 'Belum Ada Snapshot atau Riwayat Versi untuk Dibandingkan') + '</h4>' +
        '<p class="section-sub">' + (en ? 'Save a snapshot from the Tools menu to inspect line-by-line diffs.' : 'Klik <strong>Simpan Snapshot</strong> di menu Alat agar Anda dapat meninjau pratinjau diff baris-per-baris.') + '</p>' +
      '</div>';
    }
    var target = findRevisionById(ch, state.diffTargetId);
    state.diffTargetId = target.id;
    var diff = root.TWWriterEngine.computeLineDiff(target.content, ch.content || '');
    var opts = revisions.map(function (r) {
      var kindTag = r.kind === 'snapshot' ? 'Snapshot' : (r.kind === 'ai-sim' ? 'Pra-Simulasi' : (en ? 'History' : 'Riwayat'));
      return '<option value="' + esc(r.id) + '"' + (r.id === target.id ? ' selected' : '') + '>' +
        esc('[' + kindTag + '] ' + r.label + ' (' + r.words + ' ' + tr('cards.wordsUnit', 'kata') + ')') +
      '</option>';
    }).join('');

    var rowsHtml = diff.chunks.length
      ? diff.chunks.map(function (c, i) {
          var prefix = c.type === 'add' ? '+' : (c.type === 'del' ? '−' : ' ');
          return '<div class="diff-line diff-' + c.type + '">' +
            '<span class="diff-ln mono">' + (i + 1) + '</span>' +
            '<span class="diff-sign mono">' + prefix + '</span>' +
            '<span class="diff-text">' + esc(c.text || ' ') + '</span>' +
          '</div>';
        }).join('')
      : '<div class="section-sub" style="padding:14px;">' + (en ? 'Both versions are empty.' : 'Kedua versi kosong.') + '</div>';

    var deltaSign = diff.deltaWords > 0 ? '+' : '';
    return (
      '<div class="diff-panel">' +
        '<div class="diff-toolbar">' +
          '<div class="diff-toolbar-left">' +
            '<label for="wr-diff-target" class="section-sub">' + (en ? 'Compare against:' : 'Bandingkan terhadap:') + '</label>' +
            '<select id="wr-diff-target" class="select">' + opts + '</select>' +
          '</div>' +
          '<div class="diff-metrics mono">' +
            '<span class="diff-stat-add">+' + diff.addedLines + '</span>' +
            '<span class="diff-stat-del">−' + diff.removedLines + '</span>' +
            '<span>' + deltaSign + diff.deltaWords + ' ' + esc(tr('cards.wordsUnit', 'kata')) + '</span>' +
            '<button type="button" class="btn btn-ghost btn-xs" id="wr-diff-restore-btn" data-restore-rev="' + esc(target.id) + '">' + (en ? 'Restore Version' : 'Pulihkan Versi Ini') + '</button>' +
          '</div>' +
        '</div>' +
        (diff.hasChanges
          ? '<div class="diff-body">' + rowsHtml + '</div>'
          : '<div class="diff-empty-box"><p class="section-sub" style="color:var(--accent-emerald);">' + (en ? 'Current draft matches “' : 'Naskah saat ini identik dengan versi “') + esc(target.label) + '”.</p></div>') +
      '</div>'
    );
  }

  function renderWriterView() {
    var container = document.getElementById('view-writer');
    var app = state.app;
    var doc = app.doc;
    if (!state.chapter) {
      openChapter(app.workspace.lastChapter || 'N001');
      return;
    }

    var en = isEn();
    var locale = en ? 'en-US' : 'id-ID';
    var prefs = getPrefs();
    var card = doc.cardMap[state.activeId] || doc.cards[0];
    var ch = state.chapter;
    var meta = (app.workspace.chapterMeta && app.workspace.chapterMeta[state.activeId]) || { status: 'belum', gates: {} };
    var prevCard = card && card.num > 1 ? doc.cardMap[padN(card.num - 1)] : null;
    var nextCard = card && card.num < 550 ? doc.cardMap[padN(card.num + 1)] : null;

    var edFont = (root.TWStudioMeta && root.TWStudioMeta.normalizeEditorFont)
      ? root.TWStudioMeta.normalizeEditorFont(prefs.editorFont || app.workspace.settings.editorFont)
      : 'serif';
    var fontCls = 'font-' + edFont;
    var fontSize = Number(prefs.fontSize) || 18;
    var lineHeight = (root.TWStudioMeta && root.TWStudioMeta.normalizeLineHeight)
      ? root.TWStudioMeta.normalizeLineHeight(prefs.lineHeight)
      : 1.85;
    var manuscriptLang = prefs.manuscriptLanguage === 'en' ? 'en' : 'id';
    var spellcheckAttr = prefs.spellcheckEnabled !== false ? 'true' : 'false';

    var showOutline = prefs.showSceneOutline !== false;
    var showCopilot = prefs.showCopilotSidebar !== false;
    var showMeter = prefs.showWordTargetMeter !== false && !prefs.distractionFree;
    var toolbarVis = prefs.toolbarVisibility || 'contextual';
    var contextualToolbars = prefs.contextualToolbars !== false;
    var showFormatBar = toolbarVis !== 'hidden' && !prefs.distractionFree;

    var chapterOpts = doc.cards.map(function (c) {
      return '<option value="' + c.id + '"' + (c.id === state.activeId ? ' selected' : '') + '>' + c.id + ' — ' + esc(c.title.slice(0, 40)) + '</option>';
    }).join('');

    var statusOpts = TWCardsView.STATUS_LIST.map(function (st) {
      return '<option value="' + st.key + '"' + (meta.status === st.key ? ' selected' : '') + '>' + esc(en ? st.labelEn : st.label) + '</option>';
    }).join('');

    var lhOpts = LINE_HEIGHT_OPTIONS.map(function (o) {
      return '<option value="' + o.value + '"' + (Math.abs(lineHeight - o.value) < 0.03 ? ' selected' : '') + '>' + esc(en ? o.labelEn : o.label) + '</option>';
    }).join('');

    var fontOpts = (root.TWStudioMeta && root.TWStudioMeta.MANUSCRIPT_FONTS ? root.TWStudioMeta.MANUSCRIPT_FONTS : [])
      .map(function (f) {
        return '<option value="' + f.id + '"' + (edFont === f.id ? ' selected' : '') + '>' + esc(f.label) + '</option>';
      }).join('');

    var scenes = extractScenes(ch.content);
    var stats = computeDraftStats(ch.content, card);
    var gaugeCls = stats.words > stats.target.max ? 'over-target' : (stats.words >= stats.target.min ? 'in-target' : '');
    var revisionsCount = getAllRevisions(ch).length;
    var aiEnabled = TWStorage.getServerMeta().experimentalAiEnabled !== false;
    var agentOpen = aiEnabled && root.TWAiAgentPanel && root.TWAiAgentPanel.isDesktopOpen && root.TWAiAgentPanel.isDesktopOpen();

    var shellEl = document.getElementById('app-shell');
    if (shellEl) shellEl.classList.toggle('zen-mode', state.zenMode);
    document.body.classList.toggle('zen-active', state.zenMode);

    var recoveryBannerHtml = state.recoveryDraft
      ? '<div class="recovery-banner" id="wr-recovery-banner" role="status">' +
          '<div class="recovery-copy">' +
            '<strong>' + (en ? 'Local draft recovery found' : 'Draf pemulihan lokal ditemukan') + '</strong>' +
            '<span class="section-sub">' + (en ? 'Saved ' : 'Tersimpan ') + esc(formatDateTimeShort(state.recoveryDraft.savedAt)) + ' · ' + (state.recoveryDraft.words || 0).toLocaleString(locale) + ' ' + esc(tr('cards.wordsUnit', 'kata')) + '</span>' +
          '</div>' +
          '<div class="recovery-actions">' +
            '<button type="button" class="btn btn-primary btn-xs" id="wr-recover-accept">' + (en ? 'Recover' : 'Pulihkan') + '</button>' +
            '<button type="button" class="btn btn-ghost btn-xs" id="wr-recover-dismiss">' + (en ? 'Dismiss' : 'Abaikan') + '</button>' +
          '</div>' +
        '</div>'
      : '';

    var zenHudHtml = state.zenMode
      ? '<div class="zen-floating-hud" id="wr-zen-hud">' +
          '<div class="zen-hud-meta">' +
            '<span class="mono zen-hud-id">' + esc(state.activeId) + '</span>' +
            '<span class="mono" id="wr-zen-words">' + stats.words.toLocaleString(locale) + ' / ' + stats.target.min.toLocaleString(locale) + ' ' + esc(tr('cards.wordsUnit', 'kata')) + '</span>' +
            '<span class="mono section-sub" id="wr-zen-save">' + esc(state.saveStatusText) + '</span>' +
          '</div>' +
          '<div class="zen-hud-actions">' +
            '<button type="button" class="btn btn-ghost btn-xs" id="wr-zen-radial-toggle">' +
              ((prefs.hideRadialInZen !== false) ? (en ? 'Nav: Hidden' : 'Nav: Tersembunyi') : (en ? 'Nav: Visible' : 'Nav: Tampil')) +
            '</button>' +
            '<button type="button" class="btn btn-primary btn-xs" id="wr-zen-exit">' + esc(tr('writer.focusExit', 'Keluar Fokus')) + '</button>' +
          '</div>' +
        '</div>'
      : '';

    var canvasBodyHtml;
    if (state.canvasMode === 'preview') {
      canvasBodyHtml = '<div class="writer-preview ' + fontCls + '" lang="' + manuscriptLang + '">' + renderPreviewHtml(ch.content) + '</div>';
    } else if (state.canvasMode === 'diff') {
      canvasBodyHtml = renderDiffCanvasHtml(ch);
    } else {
      canvasBodyHtml = '<textarea id="wr-editor" class="writer-textarea ' + fontCls + (prefs.typewriterScrolling ? ' typewriter-pad' : '') + '" lang="' + manuscriptLang + '" spellcheck="' + spellcheckAttr + '" placeholder="' + esc(tr('writer.bodyPlaceholder')) + '">' + esc(ch.content || '') + '</textarea>';
    }

    /* Inline secondary controls ONLY when contextualToolbars is disabled; otherwise inside clean popover */
    var inlineSecondaryHtml = !contextualToolbars
      ? '<select id="wr-font-select" class="select wr-compact-select" aria-label="' + esc(tr('writer.fontLabel')) + '">' + fontOpts + '</select>' +
        '<select id="wr-lh-select" class="select wr-compact-select" aria-label="' + esc(tr('writer.lineHeightLabel')) + '">' + lhOpts + '</select>' +
        '<button type="button" class="btn btn-ghost btn-xs" id="wr-font-dec">A-</button>' +
        '<span class="mono wr-size-chip">' + fontSize + 'px</span>' +
        '<button type="button" class="btn btn-ghost btn-xs" id="wr-font-inc">A+</button>' +
        '<button type="button" class="btn btn-emerald btn-sm" id="wr-snap-btn">' + esc(tr('writer.snapshot', 'Snapshot')) + '</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="wr-export-btn">' + esc(tr('writer.exportMd', 'Ekspor .md')) + '</button>'
      : '';

    var toolsPopoverHtml = contextualToolbars
      ? '<div class="popover-anchor wr-tools-anchor">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="wr-tools-btn" aria-haspopup="menu" aria-expanded="' + (state.toolsMenuOpen ? 'true' : 'false') + '" title="' + esc(tr('writer.toolsMenu', 'Alat')) + '">' +
            '<span>⋯</span><span class="btn-label-hide-sm">' + esc(tr('writer.toolsMenu', 'Alat')) + '</span>' +
          '</button>' +
          '<div class="popover-menu wr-tools-popover' + (state.toolsMenuOpen ? '' : ' hidden') + '" id="wr-tools-popover" role="menu">' +
            '<div class="wr-pop-section">' +
              '<label class="wr-pop-label" for="wr-font-select">' + esc(tr('writer.fontLabel', 'Font Naskah')) + '</label>' +
              '<select id="wr-font-select" class="select">' + fontOpts + '</select>' +
            '</div>' +
            '<div class="wr-pop-row">' +
              '<div>' +
                '<div class="wr-pop-label">' + esc(tr('writer.sizeLabel', 'Ukuran Teks')) + '</div>' +
                '<div class="wr-stepper">' +
                  '<button type="button" class="btn btn-ghost btn-xs" id="wr-font-dec">A-</button>' +
                  '<span class="mono wr-size-chip">' + fontSize + 'px</span>' +
                  '<button type="button" class="btn btn-ghost btn-xs" id="wr-font-inc">A+</button>' +
                '</div>' +
              '</div>' +
              '<div>' +
                '<label class="wr-pop-label" for="wr-lh-select">' + esc(tr('writer.lineHeightLabel', 'Spasi Baris')) + '</label>' +
                '<select id="wr-lh-select" class="select">' + lhOpts + '</select>' +
              '</div>' +
            '</div>' +
            '<div class="wr-pop-row wr-pop-toggles">' +
              '<button type="button" class="btn ' + (prefs.manuscriptAlign === 'justify' ? 'btn-primary' : 'btn-ghost') + ' btn-xs" id="wr-toggle-align">' +
                (prefs.manuscriptAlign === 'justify' ? (en ? 'Align: Justify' : 'Rata: Kiri-Kanan') : (en ? 'Align: Left' : 'Rata: Kiri')) +
              '</button>' +
              '<button type="button" class="btn ' + (prefs.distractionFree ? 'btn-primary' : 'btn-ghost') + ' btn-xs" id="wr-toggle-df">' +
                esc(tr('writer.distractionFree', 'Bebas Gangguan')) +
              '</button>' +
            '</div>' +
            '<div class="popover-divider"></div>' +
            '<button type="button" class="popover-item" id="wr-snap-btn" role="menuitem">📌 ' + esc(tr('writer.snapshot', 'Simpan Snapshot')) + '</button>' +
            '<button type="button" class="popover-item" id="wr-export-btn" role="menuitem">↓ ' + esc(tr('writer.exportMd', 'Ekspor .md')) + '</button>' +
            '<button type="button" class="popover-item" id="wr-open-typo-settings" role="menuitem">⚙ ' + esc(tr('writer.settingsShortcut', 'Pengaturan Tipografi & Menulis…')) + '</button>' +
          '</div>' +
        '</div>'
      : '';

    var writerShellCls = 'writer-shell' +
      (agentOpen ? ' has-ai-dock' : '') +
      (!showOutline ? ' hide-left-pane' : '') +
      (!showCopilot ? ' hide-right-pane' : '') +
      (prefs.distractionFree ? ' is-distraction-free' : '') +
      (state.mobilePanelOpen === 'left' ? ' mobile-show-left' : '') +
      (state.mobilePanelOpen === 'right' ? ' mobile-show-right' : '');

    var formatBarHtml = showFormatBar
      ? '<div class="writer-format-bar' + (toolbarVis === 'contextual' ? ' is-contextual' : '') + (state.mobileFmtOpen ? ' mobile-fmt-open' : '') + '">' +
          '<button type="button" class="btn btn-ghost btn-xs" id="wr-undo-btn" title="Undo (Ctrl+Z)" ' + ((state.history && state.history.canUndo()) ? '' : 'disabled') + '>↶</button>' +
          '<button type="button" class="btn btn-ghost btn-xs" id="wr-redo-btn" title="Redo (Ctrl+Y)" ' + ((state.history && state.history.canRedo()) ? '' : 'disabled') + '>↷</button>' +
          '<span class="toolbar-sep" aria-hidden="true"></span>' +
          '<button type="button" class="btn btn-ghost btn-xs" data-fmt="bold" title="Bold (Ctrl+B)"><strong>B</strong></button>' +
          '<button type="button" class="btn btn-ghost btn-xs" data-fmt="italic" title="Italic (Ctrl+I)"><em>I</em></button>' +
          '<button type="button" class="btn btn-ghost btn-xs" data-fmt="dialog" title="Dialog">“ ”</button>' +
          '<button type="button" class="btn btn-ghost btn-xs" data-fmt="break" title="Scene Break">* * *</button>' +
          '<button type="button" class="btn btn-ghost btn-xs" data-fmt="scene" title="Scene Heading">##</button>' +
        '</div>'
      : '';

    container.innerHTML =
      '<div class="' + writerShellCls + '">' +
        zenHudHtml +
        '<div class="writer-header">' +
          '<div class="writer-header-group wr-nav-group">' +
            '<button type="button" class="btn btn-ghost btn-sm" id="wr-prev-ch" ' + (prevCard ? '' : 'disabled') + ' aria-label="' + esc(tr('writer.prevCh', 'Bab sebelumnya')) + '">←' + (prevCard ? (' <span class="btn-label-hide-sm">' + prevCard.id + '</span>') : '') + '</button>' +
            '<select id="wr-ch-select" class="select wr-ch-select" aria-label="Pilih bab N001 sampai N550">' + chapterOpts + '</select>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="wr-next-ch" ' + (nextCard ? '' : 'disabled') + ' aria-label="' + esc(tr('writer.nextCh', 'Bab berikutnya')) + '">' + (nextCard ? ('<span class="btn-label-hide-sm">' + nextCard.id + '</span> ') : '') + '→</button>' +
            '<select id="wr-status-select" class="select wr-status-select" aria-label="Status penulisan bab">' + statusOpts + '</select>' +
          '</div>' +
          '<div class="writer-header-group wr-actions-group">' +
            '<div class="canvas-mode-switch" role="tablist" aria-label="Mode Kanvas Naskah">' +
              '<button type="button" class="btn ' + (state.canvasMode === 'edit' ? 'btn-primary' : 'btn-ghost') + ' btn-xs" data-canvas-mode="edit">' + esc(tr('writer.modeEdit', 'Tulis')) + '</button>' +
              '<button type="button" class="btn ' + (state.canvasMode === 'preview' ? 'btn-primary' : 'btn-ghost') + ' btn-xs" data-canvas-mode="preview">' + esc(tr('writer.modePreview', 'Pratinjau')) + '</button>' +
              '<button type="button" class="btn ' + (state.canvasMode === 'diff' ? 'btn-primary' : 'btn-ghost') + ' btn-xs" data-canvas-mode="diff">' + esc(tr('writer.modeDiff', 'Diff')) + ' (' + revisionsCount + ')</button>' +
            '</div>' +
            (showFormatBar ? '<button type="button" class="btn btn-ghost btn-xs mobile-only-btn" id="wr-fmt-mobile-toggle" title="Format Teks">Aa</button>' : '') +
            '<button type="button" class="btn ' + (showOutline || state.mobilePanelOpen === 'left' ? 'btn-subtle-active' : 'btn-ghost') + ' btn-xs" id="wr-toggle-left-pane" title="Outline &amp; Handover">' + esc(tr('writer.outlineToggle', 'Outline')) + '</button>' +
            '<button type="button" class="btn ' + (showCopilot || state.mobilePanelOpen === 'right' ? 'btn-subtle-active' : 'btn-ghost') + ' btn-xs" id="wr-toggle-right-pane" title="Co-Pilot &amp; Audit V9">' + esc(tr('writer.copilotToggle', 'Co-Pilot')) + '</button>' +
            inlineSecondaryHtml +
            toolsPopoverHtml +
            '<button type="button" class="btn ' + (state.zenMode ? 'btn-primary' : 'btn-ghost') + ' btn-sm" id="wr-zen-btn">' + esc(state.zenMode ? tr('writer.focusExit', 'Keluar Fokus') : tr('writer.focusEnter', 'Fokus')) + '</button>' +
            (aiEnabled
              ? '<button type="button" class="btn btn-ghost btn-xs" id="wr-ai-control-btn" title="Buka AI Control Center (Provider, Model, Privasi ZDR &amp; Integritas Kanon)">Kontrol AI</button>' +
                '<button type="button" class="btn ' + (agentOpen ? 'btn-primary' : 'btn-ai-toggle') + ' btn-sm" id="wr-ai-toggle-btn" title="Buka/Tutup Panel AI Writing Agent (Tahap 5A)">' +
                  '<span>AI</span><span class="sim-chip">MOCK</span>' +
                '</button>'
              : '') +
          '</div>' +
        '</div>' +

        recoveryBannerHtml +

        '<div class="writer-workspace-row">' +
          '<div class="writer-columns">' +
            /* Left Pane: Scene Outline, Continuity & Author Notes */
            '<aside class="writer-left" aria-label="Outline &amp; Kesinambungan">' +
              '<div class="insp-card">' +
                '<div class="insp-title">' + esc(tr('writer.sceneStructure', 'Struktur Adegan')) + ' (' + scenes.length + ')</div>' +
                '<div id="wr-scene-list" style="display:flex;flex-direction:column;gap:4px;">' +
                  scenes.map(function (sc) {
                    return '<button type="button" class="btn btn-ghost btn-xs" data-scene-offset="' + sc.offset + '" style="justify-content:space-between;">' +
                      '<span style="overflow:hidden;text-overflow:ellipsis;">' + esc(sc.label) + '</span>' +
                      '<span class="mono" style="color:var(--accent-primary);">' + sc.words + '</span>' +
                    '</button>';
                  }).join('') +
                '</div>' +
              '</div>' +

              (prevCard
                ? '<div class="insp-card">' +
                    '<div class="insp-title">' + esc(tr('writer.continuityFrom', 'Kesinambungan dari')) + ' ' + prevCard.id + '</div>' +
                    '<div style="font-size:12px;color:var(--text-secondary);">' + esc(prevCard.fields.ending || '—') + '</div>' +
                    (state.prevHandover
                      ? '<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border-subtle);font-size:12px;color:var(--accent-emerald);"><strong>' + prevCard.id + ':</strong> ' + esc(state.prevHandover) + '</div>'
                      : '') +
                  '</div>'
                : '') +

              '<div class="insp-card">' +
                '<div class="insp-title">' + esc(tr('writer.continuityTo', 'Kesinambungan ke')) + ' ' + (nextCard ? nextCard.id : 'End') + ' (V8.E.3)</div>' +
                '<textarea id="wr-handover" class="textarea" rows="3" placeholder="' + (en ? 'Note ending state or continuity anchor for next chapter…' : 'Catat keadaan akhir tokoh atau jangkar kesinambungan…') + '">' + esc(ch.handoverNote || '') + '</textarea>' +
              '</div>' +

              '<div class="insp-card">' +
                '<div class="insp-title">' + esc(tr('writer.authorNotes', 'Catatan Pengarang')) + '</div>' +
                '<textarea id="wr-author-note" class="textarea" rows="3" placeholder="' + (en ? 'Research notes, atmosphere, revision reminders…' : 'Catatan riset, atmosfer, atau pengingat revisi…') + '">' + esc(ch.authorNote || '') + '</textarea>' +
              '</div>' +
            '</aside>' +

            /* Center Pane: Manuscript-First Canvas */
            '<section class="writer-center">' +
              formatBarHtml +
              '<div class="writer-canvas-scroll">' +
                '<div class="writer-paper">' +
                  '<input id="wr-title" type="text" class="writer-title-input" value="' + esc(ch.title || '') + '" placeholder="' + esc(tr('writer.titlePlaceholder', 'Judul Bab…')) + '" />' +
                  '<input id="wr-timeline" type="text" class="writer-meta-input" value="' + esc(ch.timelineNote || '') + '" placeholder="' + esc(tr('writer.timelinePlaceholder')) + '" />' +
                  canvasBodyHtml +
                '</div>' +
              '</div>' +
              (showMeter
                ? '<div class="writer-bottom-bar">' +
                    '<div class="gauge-wrap">' +
                      '<div class="gauge-bar"><div class="gauge-fill ' + gaugeCls + '" id="wr-gauge-fill" style="width:' + stats.pct + '%;"></div></div>' +
                      '<span class="mono" id="wr-word-counter"><strong>' + stats.words.toLocaleString(locale) + '</strong> / ' + stats.target.min.toLocaleString(locale) + '–' + stats.target.max.toLocaleString(locale) + ' ' + esc(tr('cards.wordsUnit', 'kata')) + '</span>' +
                    '</div>' +
                    '<div class="wr-sub-metrics" id="wr-sub-metrics">' +
                      '<span>' + stats.paras + (en ? ' paras' : ' paragraf') + '</span>' +
                      '<span>' + (en ? 'Dialog ~' : 'Dialog ~') + stats.dialogPct + '%</span>' +
                      '<span>~' + stats.minRead + (en ? ' min read' : ' mnt baca') + '</span>' +
                      '<span id="wr-save-indicator" class="mono save-state-text">' + esc(state.saveStatusText) + '</span>' +
                    '</div>' +
                  '</div>'
                : '') +
            '</section>' +

            /* Right Pane: Co-Pilot Kanon, Audit V9 & Version History */
            '<aside class="writer-right" aria-label="Co-Pilot Kanon &amp; Audit">' +
              '<div class="copilot-tabs">' +
                '<button type="button" class="copilot-tab ' + (state.copilotTab === 'card' ? 'active' : '') + '" data-cp-tab="card">' + esc(tr('writer.tabCard', 'Kartu Bab')) + '</button>' +
                '<button type="button" class="copilot-tab ' + (state.copilotTab === 'research' ? 'active' : '') + '" data-cp-tab="research">' + esc(tr('writer.tabResearch', 'Rujukan')) + '</button>' +
                '<button type="button" class="copilot-tab ' + (state.copilotTab === 'audit' ? 'active' : '') + '" data-cp-tab="audit">' + esc(tr('writer.tabAudit', 'Audit V9')) + '</button>' +
                '<button type="button" class="copilot-tab ' + (state.copilotTab === 'history' ? 'active' : '') + '" data-cp-tab="history">' + esc(tr('writer.tabHistory', 'Riwayat')) + ' (' + revisionsCount + ')</button>' +
              '</div>' +
              '<div class="copilot-body" id="wr-copilot-body">' +
                renderCopilotBody(card, doc, ch, meta) +
              '</div>' +
            '</aside>' +
          '</div>' +

          '<div id="wr-ai-agent-slot" class="ai-agent-slot"></div>' +
        '</div>' +
      '</div>';

    bindWriterEvents(container, card, doc, prevCard, nextCard);

    if (aiEnabled && root.TWAiAgentPanel && typeof root.TWAiAgentPanel.mount === 'function') {
      root.TWAiAgentPanel.mount(container.querySelector('#wr-ai-agent-slot'), getActiveContext());
    }
  }

  function renderPreviewHtml(text) {
    var paras = String(text || '').split('\n');
    return paras.map(function (line) {
      var t = line.trim();
      if (!t) return '<div class="preview-gap" aria-hidden="true"></div>';
      if (/^##\s+(.+)$/.test(t)) return '<h3 class="preview-h3">' + esc(t.replace(/^##\s+/, '')) + '</h3>';
      if (/^#\s+(.+)$/.test(t)) return '<h2 class="preview-h2">' + esc(t.replace(/^#\s+/, '')) + '</h2>';
      if (/^\*\s*\*\s*\*$/.test(t)) return '<p class="preview-break">* * *</p>';
      var safe = esc(t).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>');
      return '<p class="preview-para">' + safe + '</p>';
    }).join('');
  }

  function renderCopilotBody(card, doc, ch, meta) {
    var en = isEn();
    var locale = en ? 'en-US' : 'id-ID';

    if (state.copilotTab === 'card') {
      if (!card) return '<p class="section-sub">' + (en ? 'Chapter card not found.' : 'Kartu bab tidak ditemukan.') + '</p>';
      return TWParser.CARD_FIELD_ORDER.map(function (k) {
        var metaF = TWParser.CARD_FIELDS.filter(function (f) { return f.key === k; })[0];
        var val = card.fields[k];
        if (!val) return '';
        return '<div class="field-box">' +
          '<div class="field-box-label">' + esc(metaF.label) + '</div>' +
          '<div class="field-box-val">' + TWBibleView.renderRichText(val, doc) + '</div>' +
        '</div>';
      }).join('');
    }

    if (state.copilotTab === 'research') {
      var pins = state.app.workspace.pinnedRefs || [];
      var q = state.researchQuery.trim().toLowerCase();
      var resultsHtml = '';
      if (q.length >= 2) {
        var hits = [];
        for (var i = 0; i < doc.order.length && hits.length < 18; i++) {
          var nid = doc.order[i];
          var n = doc.nodes[nid];
          var matchTitle = (n.title || '').toLowerCase().indexOf(q) !== -1;
          var matchLine = '';
          if (!matchTitle) {
            for (var j = 0; j < n.lines.length; j++) {
              var plain = TWParser.unescapeMd(n.lines[j]);
              if (plain.toLowerCase().indexOf(q) !== -1) { matchLine = plain; break; }
            }
          }
          if (matchTitle || matchLine) hits.push({ node: n, snippet: matchLine });
        }
        resultsHtml = hits.length
          ? hits.map(function (h) {
              return '<div class="field-box" style="cursor:pointer;" data-lore-node="' + esc(h.node.id) + '">' +
                '<div style="display:flex;justify-content:space-between;gap:6px;">' +
                  '<strong style="font-size:12.5px;color:var(--accent-primary);">' + esc((h.node.volNum ? 'V' + h.node.volNum + ' · ' : '') + h.node.title) + '</strong>' +
                '</div>' +
                (h.snippet ? '<div class="section-sub" style="margin-top:4px;">' + esc(h.snippet.slice(0, 120)) + '…</div>' : '') +
              '</div>';
            }).join('')
          : '<p class="section-sub">' + (en ? 'No results in Story Bible.' : 'Tidak ditemukan di Story Bible.') + '</p>';
      }

      var pinsHtml = pins.map(function (pid) {
        var pn = doc.nodes[pid];
        if (!pn) return '';
        return '<div style="display:flex;align-items:center;gap:6px;">' +
          '<button type="button" class="btn btn-ghost btn-xs" style="flex:1;justify-content:flex-start;overflow:hidden;" data-lore-node="' + esc(pid) + '">' +
            '<span style="overflow:hidden;text-overflow:ellipsis;">' + esc((pn.volNum ? 'V' + pn.volNum + ' · ' : '') + pn.title) + '</span>' +
          '</button>' +
          '<button type="button" class="icon-btn" style="width:26px;height:26px;font-size:11px;" data-unpin="' + esc(pid) + '" title="Unpin">✕</button>' +
        '</div>';
      }).join('');

      return (
        '<input id="wr-research-input" type="search" class="input" placeholder="' + (en ? 'Search V1–V10 facts (min 2 chars)…' : 'Cari fakta di V1–V10 (min 2 huruf)…') + '" value="' + esc(state.researchQuery) + '" />' +
        (resultsHtml ? '<div class="insp-title" style="margin-top:4px;">' + (en ? 'Search Results' : 'Hasil Pencarian') + '</div>' + resultsHtml : '') +
        '<div class="insp-title" style="margin-top:8px;">' + (en ? 'Pinned References' : 'Rujukan Kanon Tersemat') + ' (' + pins.length + ')</div>' +
        (pinsHtml || '<p class="section-sub">' + (en ? 'Pin sections from Story Bible for quick access.' : 'Sematkan bagian dari Story Bible untuk akses cepat di sini.') + '</p>')
      );
    }

    if (state.copilotTab === 'history') {
      var revisions = getAllRevisions(ch);
      return (
        '<div class="field-box">' +
          '<div class="field-box-label">' + (en ? 'Create Revision Snapshot' : 'Buat Snapshot Revisi Baru') + '</div>' +
          '<div style="display:flex;gap:6px;margin-top:6px;">' +
            '<input id="wr-snap-label-input" type="text" class="input" placeholder="' + (en ? 'Optional label…' : 'Label opsional…') + '" />' +
            '<button type="button" class="btn btn-emerald btn-xs" id="wr-snap-create-inline">' + (en ? 'Save' : 'Simpan') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="insp-title" style="margin-top:4px;">' + (en ? 'Version History & Snapshots' : 'Riwayat Versi &amp; Snapshot') + ' (' + revisions.length + ')</div>' +
        (revisions.length
          ? revisions.map(function (r) {
              var kindLbl = r.kind === 'snapshot' ? 'Snapshot' : (r.kind === 'ai-sim' ? 'Pra-Simulasi' : (en ? 'Auto' : 'Otomatis'));
              return '<div class="history-card">' +
                '<div class="history-card-head">' +
                  '<strong>' + esc(r.label) + '</strong>' +
                  '<span class="mono section-sub">' + esc(kindLbl) + '</span>' +
                '</div>' +
                '<div class="history-card-meta mono">' +
                  '<span>' + r.words.toLocaleString(locale) + ' ' + esc(tr('cards.wordsUnit', 'kata')) + '</span>' +
                  (r.createdAt ? '<span>' + esc(formatDateTimeShort(r.createdAt)) + '</span>' : '') +
                '</div>' +
                '<div class="history-card-actions">' +
                  '<button type="button" class="btn btn-ghost btn-xs" data-diff-rev="' + esc(r.id) + '">' + (en ? 'View Diff' : 'Lihat Diff') + '</button>' +
                  '<button type="button" class="btn btn-ghost btn-xs" data-restore-rev="' + esc(r.id) + '">' + (en ? 'Restore' : 'Pulihkan') + '</button>' +
                '</div>' +
              '</div>';
            }).join('')
          : '<p class="section-sub">' + (en ? 'No snapshots yet. Save a snapshot to enable diffs.' : 'Belum ada snapshot atau riwayat versi.') + '</p>')
      );
    }

    var findings = analyzeDiction(ch.content);
    var gates = meta.gates || {};
    var gatesDone = GATES.filter(function (g) { return !!gates[g.key]; }).length;

    return (
      '<div class="field-box">' +
        '<div class="field-box-label">' + (en ? 'Diction Control V9.M' : 'Pemindai Kendali Diksi V9.M') + ' (' + findings.length + ')</div>' +
        (findings.length
          ? findings.map(function (f) {
              return '<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border-subtle);">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
                  '<strong style="font-size:12px;color:var(--accent-gold);">' + esc(f.code + ' · ' + f.label) + '</strong>' +
                  '<span class="mono sev-dot sev-' + f.sev + '">' + f.count + '×</span>' +
                '</div>' +
                '<div class="section-sub" style="margin:3px 0;">' + esc(f.desc) + '</div>' +
                f.matches.slice(0, 3).map(function (m) {
                  return '<div class="mono" style="font-size:11px;color:var(--text-secondary);background:var(--bg-abyss);padding:3px 6px;border-radius:4px;margin-top:3px;">“…' + esc(m.snippet) + '…”</div>';
                }).join('') +
              '</div>';
            }).join('')
          : '<div class="section-sub" style="color:var(--accent-emerald);">' + (en ? 'Clean! No V9.M bureaucratic or cliché patterns found.' : 'Bersih! Tidak ada frasa birokratis, pleonasme, atau klise V9.M yang terdeteksi.') + '</div>') +
      '</div>' +
      '<div class="insp-title" style="margin-top:6px;" id="wr-gates-heading">' + (en ? '5 Editorial Gates V9.K' : '5 Gerbang Editorial V9.K') + ' (' + gatesDone + '/5)</div>' +
      GATES.map(function (g) {
        return '<label class="gate-item">' +
          '<input type="checkbox" data-gate="' + g.key + '" ' + (gates[g.key] ? 'checked' : '') + ' />' +
          '<div><strong>' + esc(g.code + ' — ' + g.title) + '</strong><div class="section-sub">' + esc(g.desc) + '</div></div>' +
        '</label>';
      }).join('')
    );
  }

  function scheduleSave() {
    state.dirty = true;
    updateSaveStatusDisplay(isEn() ? 'Saving…' : 'Menyimpan…');
    state.app.setSavePill('saving', isEn() ? 'Saving chapter…' : 'Menyimpan bab…');

    if (root.TWWriterEngine && state.chapter) {
      root.TWWriterEngine.saveLocalRecovery(state.activeId, state.chapter);
    }

    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async function () {
      if (!state.chapter) return;
      var id = state.activeId;
      var meta = (state.app.workspace.chapterMeta && state.app.workspace.chapterMeta[id]) || { status: 'belum', gates: {} };
      if (meta.status === 'belum' && state.chapter.content && state.chapter.content.trim()) {
        meta.status = 'draf';
        var stSel = document.getElementById('wr-status-select');
        if (stSel) stSel.value = 'draf';
      }
      state.chapter.status = meta.status;
      var res = null;
      try {
        res = await TWStorage.saveChapter(id, state.chapter);
      } catch (err) {
        if (state.app.handleCloudAuthError(err, function () { scheduleSave(); }, null, true)) {
          if (!state.app.workspace.chapterMeta) state.app.workspace.chapterMeta = {};
          state.app.workspace.chapterMeta[id] = {
            status: meta.status,
            gates: meta.gates || {},
            wordCount: TWParser.countWords(state.chapter.content),
            updatedAt: new Date().toISOString()
          };
          state.app.refreshProgressBadges();
          updateSaveStatusDisplay(isEn() ? 'Locked' : 'Terkunci (Mode Baca)');
          return;
        }
        updateSaveStatusDisplay(isEn() ? 'Local Recovery' : 'Pemulihan Lokal');
        state.app.refreshCloudAuthUi();
        state.app.toast(err.message || 'Gagal menyimpan bab ' + id);
        return;
      }
      var savedIso = (res && res.savedAt) || new Date().toISOString();
      state.chapter.updatedAt = savedIso;
      if (root.TWWriterEngine) root.TWWriterEngine.clearLocalRecovery(id);

      if (!state.app.workspace.chapterMeta) state.app.workspace.chapterMeta = {};
      state.app.workspace.chapterMeta[id] = {
        status: meta.status,
        gates: meta.gates || {},
        wordCount: TWParser.countWords(state.chapter.content),
        updatedAt: savedIso
      };
      if (!TWStorage.isDiskMode()) await state.app.saveWorkspace();
      state.app.refreshProgressBadges();
      state.dirty = false;
      updateSaveStatusDisplay((isEn() ? 'Saved · ' : 'Tersimpan · ') + formatTimeShort(savedIso));
      state.app.refreshCloudAuthUi();
    }, 550);

    clearTimeout(state.autoVersionTimer);
    state.autoVersionTimer = setTimeout(function () {
      recordAutoVersionIfChanged();
    }, 18000);
  }

  async function saveNamedSnapshot(customLabel) {
    if (!state.chapter) return;
    var words = TWParser.countWords(state.chapter.content);
    var nowIso = new Date().toISOString();
    var lbl = (customLabel && customLabel.trim())
      ? customLabel.trim()
      : (formatTimeShort(nowIso) + ' · ' + new Date(nowIso).toLocaleDateString(isEn() ? 'en-US' : 'id-ID'));

    state.chapter.snapshots = root.TWWriterEngine
      ? root.TWWriterEngine.addRevisionEntry(state.chapter.snapshots, {
          label: lbl,
          kind: 'snapshot',
          content: state.chapter.content || '',
          createdAt: nowIso
        }, 15)
      : [{ id: 'snap_' + Date.now(), label: lbl, kind: 'snapshot', words: words, content: state.chapter.content || '', createdAt: nowIso }].concat(state.chapter.snapshots || []).slice(0, 15);

    try {
      await TWStorage.saveChapter(state.activeId, state.chapter);
      state.app.refreshCloudAuthUi();
      state.app.toast((isEn() ? 'Snapshot saved: ' : 'Snapshot ' + state.activeId + ' disimpan: ') + '“' + lbl + '”');
    } catch (err) {
      if (!state.app.handleCloudAuthError(err, async function () {
        await TWStorage.saveChapter(state.activeId, state.chapter);
        state.app.refreshCloudAuthUi();
      }, null, false)) {
        state.app.toast(err.message || 'Gagal menyimpan snapshot.');
      }
    }
    state.toolsMenuOpen = false;
    renderWriterView();
  }

  function restoreRevisionById(revId) {
    var target = findRevisionById(state.chapter, revId);
    if (!target) return;
    recordAutoVersionIfChanged('Sebelum Pulihkan (' + target.label + ')');
    if (state.history) state.history.push(target.content);
    state.chapter.content = target.content;
    state.canvasMode = 'edit';
    scheduleSave();
    state.app.toast((isEn() ? 'Restored: ' : 'Versi dipulihkan: ') + '“' + target.label + '”');
    renderWriterView();
  }

  function performUndo() {
    if (!state.history || !state.history.canUndo()) return;
    var prev = state.history.undo();
    if (prev === null) return;
    state.chapter.content = prev;
    var editor = document.getElementById('wr-editor');
    if (editor) {
      editor.value = prev;
      refreshLiveMetrics(prev);
    } else {
      renderWriterView();
    }
    updateUndoRedoButtons();
    scheduleSave();
  }

  function performRedo() {
    if (!state.history || !state.history.canRedo()) return;
    var next = state.history.redo();
    if (next === null) return;
    state.chapter.content = next;
    var editor = document.getElementById('wr-editor');
    if (editor) {
      editor.value = next;
      refreshLiveMetrics(next);
    } else {
      renderWriterView();
    }
    updateUndoRedoButtons();
    scheduleSave();
  }

  function refreshLiveMetrics(text) {
    var en = isEn();
    var locale = en ? 'en-US' : 'id-ID';
    var doc = state.app && state.app.doc;
    var card = doc && doc.cardMap ? (doc.cardMap[state.activeId] || doc.cards[0]) : null;
    var st = computeDraftStats(text, card);
    var wc = document.getElementById('wr-word-counter');
    if (wc) wc.innerHTML = '<strong>' + st.words.toLocaleString(locale) + '</strong> / ' + st.target.min.toLocaleString(locale) + '–' + st.target.max.toLocaleString(locale) + ' ' + esc(tr('cards.wordsUnit', 'kata'));
    var zw = document.getElementById('wr-zen-words');
    if (zw) zw.textContent = st.words.toLocaleString(locale) + ' / ' + st.target.min.toLocaleString(locale) + ' ' + tr('cards.wordsUnit', 'kata');
    var gf = document.getElementById('wr-gauge-fill');
    if (gf) {
      gf.style.width = st.pct + '%';
      gf.className = 'gauge-fill ' + (st.words > st.target.max ? 'over-target' : (st.words >= st.target.min ? 'in-target' : ''));
    }
    var sm = document.getElementById('wr-sub-metrics');
    if (sm) {
      var spans = sm.querySelectorAll('span');
      if (spans[0]) spans[0].textContent = st.paras + (en ? ' paras' : ' paragraf');
      if (spans[1]) spans[1].textContent = 'Dialog ~' + st.dialogPct + '%';
      if (spans[2]) spans[2].textContent = '~' + st.minRead + (en ? ' min read' : ' mnt baca');
    }
    var scenes = extractScenes(text);
    var sl = document.getElementById('wr-scene-list');
    if (sl) {
      sl.innerHTML = scenes.map(function (sc) {
        return '<button type="button" class="btn btn-ghost btn-xs" data-scene-offset="' + sc.offset + '" style="justify-content:space-between;">' +
          '<span style="overflow:hidden;text-overflow:ellipsis;">' + esc(sc.label) + '</span>' +
          '<span class="mono" style="color:var(--accent-primary);">' + sc.words + '</span>' +
        '</button>';
      }).join('');
    }
  }

  function applyFormat(textarea, kind) {
    if (!textarea) return;
    if (state.history) state.history.push(textarea.value);
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var val = textarea.value;
    var sel = val.slice(start, end);
    var rep = '';
    if (kind === 'bold') rep = '**' + (sel || 'teks tebal') + '**';
    else if (kind === 'italic') rep = '*' + (sel || 'teks miring') + '*';
    else if (kind === 'dialog') rep = '“' + (sel || '') + '”';
    else if (kind === 'break') rep = '\n\n* * *\n\n';
    else if (kind === 'scene') rep = '\n## ' + (sel || 'Adegan Baru') + '\n';

    textarea.value = val.slice(0, start) + rep + val.slice(end);
    var cursor = (kind === 'dialog' && !sel) ? start + 1 : start + rep.length;
    textarea.focus();
    textarea.setSelectionRange(cursor, cursor);
    if (state.history) state.history.push(textarea.value);
    updateUndoRedoButtons();
    textarea.dispatchEvent(new Event('input'));
  }

  function bindWriterEvents(container, card, doc, prevCard, nextCard) {
    var selCh = container.querySelector('#wr-ch-select');
    if (selCh) selCh.addEventListener('change', function () { openChapter(selCh.value); });

    var btnPrev = container.querySelector('#wr-prev-ch');
    if (btnPrev && prevCard) btnPrev.addEventListener('click', function () { openChapter(prevCard.id); });
    var btnNext = container.querySelector('#wr-next-ch');
    if (btnNext && nextCard) btnNext.addEventListener('click', function () { openChapter(nextCard.id); });

    var stSel = container.querySelector('#wr-status-select');
    if (stSel) stSel.addEventListener('change', function () {
      state.app.setChapterStatus(state.activeId, stSel.value);
    });

    /* Contextual Tools Popover */
    var toolsBtn = container.querySelector('#wr-tools-btn');
    var toolsPop = container.querySelector('#wr-tools-popover');
    if (toolsBtn && toolsPop) {
      toolsBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        state.toolsMenuOpen = !state.toolsMenuOpen;
        toolsPop.classList.toggle('hidden', !state.toolsMenuOpen);
        toolsBtn.setAttribute('aria-expanded', state.toolsMenuOpen ? 'true' : 'false');
      });
      toolsPop.addEventListener('click', function (e) {
        e.stopPropagation();
      });
    }

    var mobileFmtBtn = container.querySelector('#wr-fmt-mobile-toggle');
    if (mobileFmtBtn) {
      mobileFmtBtn.addEventListener('click', function () {
        state.mobileFmtOpen = !state.mobileFmtOpen;
        var bar = container.querySelector('.writer-format-bar');
        if (bar) bar.classList.toggle('mobile-fmt-open', state.mobileFmtOpen);
      });
    }

    var togLeft = container.querySelector('#wr-toggle-left-pane');
    if (togLeft) {
      togLeft.addEventListener('click', function () {
        if (window.innerWidth <= 880) {
          state.mobilePanelOpen = state.mobilePanelOpen === 'left' ? null : 'left';
          renderWriterView();
        } else {
          var cur = getPrefs().showSceneOutline !== false;
          state.app.updateUiPref('showSceneOutline', !cur);
        }
      });
    }

    var togRight = container.querySelector('#wr-toggle-right-pane');
    if (togRight) {
      togRight.addEventListener('click', function () {
        if (window.innerWidth <= 880) {
          state.mobilePanelOpen = state.mobilePanelOpen === 'right' ? null : 'right';
          renderWriterView();
        } else {
          var cur = getPrefs().showCopilotSidebar !== false;
          state.app.updateUiPref('showCopilotSidebar', !cur);
        }
      });
    }

    var fontSel = container.querySelector('#wr-font-select');
    if (fontSel) fontSel.addEventListener('change', function () {
      state.app.updateUiPref('editorFont', fontSel.value);
    });
    var lhSel = container.querySelector('#wr-lh-select');
    if (lhSel) lhSel.addEventListener('change', function () {
      state.app.updateUiPref('lineHeight', Number(lhSel.value));
    });
    var dec = container.querySelector('#wr-font-dec');
    if (dec) dec.addEventListener('click', function () {
      var nextSize = Math.max(14, (Number(getPrefs().fontSize) || 18) - 1);
      state.app.updateUiPref('fontSize', nextSize);
    });
    var inc = container.querySelector('#wr-font-inc');
    if (inc) inc.addEventListener('click', function () {
      var nextSize = Math.min(26, (Number(getPrefs().fontSize) || 18) + 1);
      state.app.updateUiPref('fontSize', nextSize);
    });

    var togAlign = container.querySelector('#wr-toggle-align');
    if (togAlign) {
      togAlign.addEventListener('click', function () {
        var cur = getPrefs().manuscriptAlign === 'justify' ? 'left' : 'justify';
        state.app.updateUiPref('manuscriptAlign', cur);
      });
    }
    var togDf = container.querySelector('#wr-toggle-df');
    if (togDf) {
      togDf.addEventListener('click', function () {
        var cur = Boolean(getPrefs().distractionFree);
        state.toolsMenuOpen = false;
        state.app.updateUiPref('distractionFree', !cur);
      });
    }
    var openTypoSet = container.querySelector('#wr-open-typo-settings');
    if (openTypoSet) {
      openTypoSet.addEventListener('click', function () {
        state.toolsMenuOpen = false;
        state.app.openSettings('typography');
      });
    }

    var zenBtn = container.querySelector('#wr-zen-btn');
    if (zenBtn) zenBtn.addEventListener('click', function () { setZenMode(!state.zenMode); });
    var zenExit = container.querySelector('#wr-zen-exit');
    if (zenExit) zenExit.addEventListener('click', function () { setZenMode(false); });
    var zenRad = container.querySelector('#wr-zen-radial-toggle');
    if (zenRad) zenRad.addEventListener('click', function () {
      var cur = getPrefs().hideRadialInZen !== false;
      state.app.updateUiPref('hideRadialInZen', !cur);
      renderWriterView();
    });

    var aiControlBtn = container.querySelector('#wr-ai-control-btn');
    if (aiControlBtn) aiControlBtn.addEventListener('click', function () {
      if (root.TWAiControlCenter && typeof root.TWAiControlCenter.open === 'function') {
        root.TWAiControlCenter.open('provider');
      }
    });

    var aiToggle = container.querySelector('#wr-ai-toggle-btn');
    if (aiToggle) aiToggle.addEventListener('click', function () {
      if (root.TWAiAgentPanel && typeof root.TWAiAgentPanel.toggle === 'function') {
        root.TWAiAgentPanel.toggle();
        var shell = container.querySelector('.writer-shell');
        var isOpen = root.TWAiAgentPanel.isDesktopOpen && root.TWAiAgentPanel.isDesktopOpen();
        if (shell) shell.classList.toggle('has-ai-dock', Boolean(isOpen));
        aiToggle.classList.toggle('btn-primary', Boolean(isOpen));
        aiToggle.classList.toggle('btn-ai-toggle', !isOpen);
      }
    });

    var snapBtn = container.querySelector('#wr-snap-btn');
    if (snapBtn) snapBtn.addEventListener('click', function () { saveNamedSnapshot(''); });

    var expBtn = container.querySelector('#wr-export-btn');
    if (expBtn) expBtn.addEventListener('click', function () {
      var mdOut = root.TWWriterEngine
        ? root.TWWriterEngine.formatChapterExportMarkdown(state.activeId, state.chapter, card)
        : ('# ' + state.activeId + ' — ' + (state.chapter.title || (card && card.title) || '') + '\n\n' + (state.chapter.content || '') + '\n');
      TWStorage.downloadFile(state.activeId + '-' + TWParser.slugify(state.chapter.title || 'bab') + '.md', mdOut, 'text/markdown;charset=utf-8');
      state.toolsMenuOpen = false;
      state.app.toast((isEn() ? 'Chapter exported: ' : 'Bab diekspor: ') + state.activeId + '.md');
    });

    var recAccept = container.querySelector('#wr-recover-accept');
    if (recAccept && state.recoveryDraft) {
      recAccept.addEventListener('click', function () {
        var rec = state.recoveryDraft;
        if (state.history) state.history.push(rec.content);
        state.chapter.content = rec.content;
        if (rec.title) state.chapter.title = rec.title;
        if (rec.timelineNote) state.chapter.timelineNote = rec.timelineNote;
        if (rec.handoverNote) state.chapter.handoverNote = rec.handoverNote;
        if (rec.authorNote) state.chapter.authorNote = rec.authorNote;
        state.recoveryDraft = null;
        scheduleSave();
        state.app.toast(isEn() ? 'Local draft recovered.' : 'Draf pemulihan lokal berhasil dipulihkan.');
        renderWriterView();
      });
    }
    var recDismiss = container.querySelector('#wr-recover-dismiss');
    if (recDismiss) {
      recDismiss.addEventListener('click', function () {
        if (root.TWWriterEngine) root.TWWriterEngine.clearLocalRecovery(state.activeId);
        state.recoveryDraft = null;
        renderWriterView();
      });
    }

    var btnUndo = container.querySelector('#wr-undo-btn');
    if (btnUndo) btnUndo.addEventListener('click', performUndo);
    var btnRedo = container.querySelector('#wr-redo-btn');
    if (btnRedo) btnRedo.addEventListener('click', performRedo);

    container.querySelectorAll('[data-canvas-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.canvasMode = btn.getAttribute('data-canvas-mode');
        renderWriterView();
      });
    });

    var diffTargetSel = container.querySelector('#wr-diff-target');
    if (diffTargetSel) {
      diffTargetSel.addEventListener('change', function () {
        state.diffTargetId = diffTargetSel.value;
        renderWriterView();
      });
    }
    var diffRestoreBtn = container.querySelector('#wr-diff-restore-btn');
    if (diffRestoreBtn) {
      diffRestoreBtn.addEventListener('click', function () {
        restoreRevisionById(diffRestoreBtn.getAttribute('data-restore-rev'));
      });
    }

    var titleInp = container.querySelector('#wr-title');
    if (titleInp) titleInp.addEventListener('input', function () { state.chapter.title = titleInp.value; scheduleSave(); });

    var tlInp = container.querySelector('#wr-timeline');
    if (tlInp) tlInp.addEventListener('input', function () { state.chapter.timelineNote = tlInp.value; scheduleSave(); });

    var hoInp = container.querySelector('#wr-handover');
    if (hoInp) hoInp.addEventListener('input', function () { state.chapter.handoverNote = hoInp.value; scheduleSave(); });

    var anInp = container.querySelector('#wr-author-note');
    if (anInp) anInp.addEventListener('input', function () { state.chapter.authorNote = anInp.value; scheduleSave(); });

    var editor = container.querySelector('#wr-editor');
    if (editor) {
      editor.addEventListener('input', function () {
        state.chapter.content = editor.value;
        scheduleSave();
        refreshLiveMetrics(editor.value);

        clearTimeout(state.historyTimer);
        state.historyTimer = setTimeout(function () {
          if (state.history) {
            state.history.push(editor.value);
            updateUndoRedoButtons();
          }
        }, 360);

        if (state.copilotTab === 'audit') {
          clearTimeout(state.auditTimer);
          state.auditTimer = setTimeout(function () {
            var cb = document.getElementById('wr-copilot-body');
            var m = (state.app.workspace.chapterMeta && state.app.workspace.chapterMeta[state.activeId]) || { status: 'belum', gates: {} };
            if (cb) { cb.innerHTML = renderCopilotBody(card, doc, state.chapter, m); bindCopilotEvents(container, card, doc); }
          }, 350);
        }
      });

      editor.addEventListener('keydown', function (e) {
        var mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); applyFormat(editor, 'bold'); }
        else if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); applyFormat(editor, 'italic'); }
        else if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
          if (state.history && state.history.canUndo()) { e.preventDefault(); performUndo(); }
        } else if (mod && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
          if (state.history && state.history.canRedo()) { e.preventDefault(); performRedo(); }
        }
      });
    }

    container.querySelectorAll('[data-fmt]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyFormat(container.querySelector('#wr-editor'), btn.getAttribute('data-fmt'));
      });
    });

    var sceneList = container.querySelector('#wr-scene-list');
    if (sceneList) {
      sceneList.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-scene-offset]');
        if (!btn || !editor) return;
        var off = parseInt(btn.getAttribute('data-scene-offset'), 10);
        editor.focus();
        editor.setSelectionRange(off, off);
      });
    }

    container.querySelectorAll('[data-cp-tab]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        state.copilotTab = tab.getAttribute('data-cp-tab');
        container.querySelectorAll('[data-cp-tab]').forEach(function (t) { t.classList.toggle('active', t === tab); });
        var cb = document.getElementById('wr-copilot-body');
        var m = (state.app.workspace.chapterMeta && state.app.workspace.chapterMeta[state.activeId]) || { status: 'belum', gates: {} };
        if (cb) { cb.innerHTML = renderCopilotBody(card, doc, state.chapter, m); bindCopilotEvents(container, card, doc); }
      });
    });

    bindCopilotEvents(container, card, doc);
  }

  function bindCopilotEvents(container, card, doc) {
    var cpBody = container.querySelector('#wr-copilot-body');
    if (!cpBody) return;

    var resInp = cpBody.querySelector('#wr-research-input');
    if (resInp) {
      resInp.addEventListener('input', function () {
        state.researchQuery = resInp.value;
        var pos = resInp.selectionStart;
        var m = (state.app.workspace.chapterMeta && state.app.workspace.chapterMeta[state.activeId]) || { status: 'belum', gates: {} };
        cpBody.innerHTML = renderCopilotBody(card, doc, state.chapter, m);
        bindCopilotEvents(container, card, doc);
        var again = cpBody.querySelector('#wr-research-input');
        if (again) { again.focus(); again.setSelectionRange(pos, pos); }
      });
    }

    var snapInlineBtn = cpBody.querySelector('#wr-snap-create-inline');
    if (snapInlineBtn) {
      snapInlineBtn.addEventListener('click', function () {
        var inp = cpBody.querySelector('#wr-snap-label-input');
        saveNamedSnapshot(inp ? inp.value : '');
      });
    }

    cpBody.querySelectorAll('[data-diff-rev]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.diffTargetId = btn.getAttribute('data-diff-rev');
        state.canvasMode = 'diff';
        renderWriterView();
      });
    });

    cpBody.querySelectorAll('[data-restore-rev]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        restoreRevisionById(btn.getAttribute('data-restore-rev'));
      });
    });

    cpBody.querySelectorAll('.ref-pill[data-node], [data-lore-node]').forEach(function (el) {
      el.addEventListener('click', function () {
        var nid = el.getAttribute('data-node') || el.getAttribute('data-lore-node');
        state.app.openLoreModal(nid);
      });
    });

    cpBody.querySelectorAll('.ref-pill[data-card]').forEach(function (el) {
      el.addEventListener('click', function () {
        TWCardsView.openDrawer(el.getAttribute('data-card'));
      });
    });

    cpBody.querySelectorAll('[data-unpin]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.app.togglePin(btn.getAttribute('data-unpin'));
        var m = (state.app.workspace.chapterMeta && state.app.workspace.chapterMeta[state.activeId]) || { status: 'belum', gates: {} };
        cpBody.innerHTML = renderCopilotBody(card, doc, state.chapter, m);
        bindCopilotEvents(container, card, doc);
      });
    });

    cpBody.querySelectorAll('[data-gate]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var gKey = chk.getAttribute('data-gate');
        if (!state.app.workspace.chapterMeta) state.app.workspace.chapterMeta = {};
        var m = state.app.workspace.chapterMeta[state.activeId] || { status: 'belum', gates: {}, wordCount: 0 };
        if (!m.gates) m.gates = {};
        m.gates[gKey] = chk.checked;
        state.app.workspace.chapterMeta[state.activeId] = m;
        state.app.saveWorkspace();
        var doneCount = GATES.filter(function (g) { return !!m.gates[g.key]; }).length;
        var titleEl = cpBody.querySelector('#wr-gates-heading');
        if (titleEl) titleEl.textContent = (isEn() ? '5 Editorial Gates V9.K' : '5 Gerbang Editorial V9.K') + ' (' + doneCount + '/5)';
      });
    });
  }

  root.TWWriterView = {
    init: function (app) {
      state.app = app;
      if (typeof document !== 'undefined' && !state._outsideClickBound) {
        state._outsideClickBound = true;
        document.addEventListener('click', function (e) {
          if (state.toolsMenuOpen && !e.target.closest('.wr-tools-anchor')) {
            state.toolsMenuOpen = false;
            var pop = document.getElementById('wr-tools-popover');
            var btn = document.getElementById('wr-tools-btn');
            if (pop) pop.classList.add('hidden');
            if (btn) btn.setAttribute('aria-expanded', 'false');
          }
        });
      }
    },
    render: renderWriterView,
    openChapter: openChapter,
    getActiveContext: getActiveContext,
    getDraftFingerprint: getDraftFingerprint,
    applyExternalRevision: applyExternalRevision,
    setZenMode: setZenMode,
    GATES: GATES
  };
})(typeof self !== 'undefined' ? self : this);
