/*
 * THE WORLD STUDIO — Modul Metadata Dinamis, Tema, Preferensi & Trigonometri Radial Menu
 * Bekerja di browser (window.TWStudioMeta) maupun Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TWStudioMeta = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var APP_VERSION = '1.20.0';

  var NAV_ITEMS = [
    {
      id: 'dashboard',
      label: 'Dek Komando',
      shortLabel: 'Komando',
      color: '#06B6D4',
      colorRgb: '6, 182, 212',
      icon: 'radar'
    },
    {
      id: 'bible',
      label: 'Story Bible',
      shortLabel: 'Bible',
      color: '#8B5CF6',
      colorRgb: '139, 92, 246',
      icon: 'book'
    },
    {
      id: 'cards',
      label: 'Kartu & Linimasa',
      shortLabel: 'Kartu',
      color: '#F59E0B',
      colorRgb: '245, 158, 11',
      icon: 'layers'
    },
    {
      id: 'audit',
      label: 'Perapian & Audit',
      shortLabel: 'Audit',
      color: '#F43F5E',
      colorRgb: '244, 63, 94',
      icon: 'shield'
    },
    {
      id: 'writer',
      label: 'Ruang Tulis & AI Agent',
      shortLabel: 'Tulis',
      color: '#10B981',
      colorRgb: '16, 185, 129',
      icon: 'pen-sparkles'
    }
  ];

  var THEMES = [
    { id: 'cyber-hud', label: 'Cyber HUD', desc: 'Pusat kendali futuristik Cyber-Glassmorphism' },
    { id: 'dark-focus', label: 'Dark Focus', desc: 'Tema gelap minimalis untuk membaca dan menulis' },
    { id: 'light-paper', label: 'Light Paper', desc: 'Tema terang menyerupai halaman naskah cetak' }
  ];

  var UI_FONTS = [
    { id: 'jakarta', label: 'Plus Jakarta Sans' },
    { id: 'inter', label: 'Inter' }
  ];

  var MANUSCRIPT_FONTS = [
    { id: 'serif', label: 'Literata (Serif Novel)' },
    { id: 'sans', label: 'Plus Jakarta Sans (Modern)' },
    { id: 'mono', label: 'JetBrains Mono (Draf Teknis)' }
  ];

  function normalizeTheme(raw) {
    var val = String(raw || '').trim().toLowerCase();
    if (val === 'cyber-hud' || val === 'dark' || val === 'hud') return 'cyber-hud';
    if (val === 'dark-focus' || val === 'focus') return 'dark-focus';
    if (val === 'light-paper' || val === 'light' || val === 'paper') return 'light-paper';
    return 'cyber-hud';
  }

  function normalizeUiFont(raw) {
    var val = String(raw || '').trim().toLowerCase();
    return val === 'inter' ? 'inter' : 'jakarta';
  }

  function normalizeEditorFont(raw) {
    var val = String(raw || '').trim().toLowerCase();
    if (val === 'sans' || val === 'mono') return val;
    return 'serif';
  }

  function normalizeLineHeight(raw) {
    var lh = Number(raw);
    if (!Number.isFinite(lh) || lh < 1.35 || lh > 2.3) return 1.85;
    return Math.round(lh * 100) / 100;
  }

  function normalizeUiPrefs(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var fs = Number(src.fontSize);
    if (!Number.isFinite(fs) || fs < 13 || fs > 24) fs = 17;
    return {
      theme: normalizeTheme(src.theme),
      uiFont: normalizeUiFont(src.uiFont),
      editorFont: normalizeEditorFont(src.editorFont),
      fontSize: Math.round(fs),
      lineHeight: normalizeLineHeight(src.lineHeight),
      radialSide: src.radialSide === 'left' ? 'left' : 'right',
      mobileNavMode: src.mobileNavMode === 'bar' ? 'bar' : 'radial',
      reducedGlass: Boolean(src.reducedGlass),
      hideRadialInZen: src.hideRadialInZen === undefined ? true : Boolean(src.hideRadialInZen)
    };
  }

  function extractCanonVersion(doc) {
    if (!doc || typeof doc !== 'object') {
      return {
        isAvailable: false,
        version: null,
        label: 'Belum Tersedia',
        status: 'DATA BELUM TERSEDIA',
        checkpointCode: null,
        rawSubtitle: ''
      };
    }

    var subtitle = String(doc.subtitle || '').trim();
    var introText = Array.isArray(doc.intro) ? doc.intro.join('\n') : '';
    var kendaliText = '';
    if (Array.isArray(doc.roots) && doc.roots.length && doc.nodes) {
      var firstRoot = doc.nodes[doc.roots[0]];
      if (firstRoot && !firstRoot.vol) {
        var collected = (firstRoot.lines || []).slice();
        (firstRoot.children || []).forEach(function (cid) {
          var cn = doc.nodes[cid];
          if (cn) {
            collected.push(cn.title || '');
            if (Array.isArray(cn.lines)) collected = collected.concat(cn.lines);
          }
        });
        kendaliText = collected.join('\n');
      }
    }

    var searchSpace = [subtitle, introText, kendaliText].filter(Boolean).join('\n');
    var verMatch = /(?:Edisi\s+Konsolidasi\s+|Final\s+Master\s+v?|v)(\d+\.\d+(?:\.\d+)?)/i.exec(searchSpace);
    var version = verMatch ? ('v' + verMatch[1]) : null;

    var status = 'KANON AKTIF';
    var parts = subtitle.split(/[·|]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length > 1) {
      status = parts[parts.length - 1];
    } else if (!version) {
      status = 'VERSI TIDAK TERDETEKSI';
    }

    var cpMatches = searchSpace.match(/\bTW-(?:AUD|DEV|MCP-AUD)-\d+\b/g);
    var checkpointCode = cpMatches && cpMatches.length ? cpMatches[cpMatches.length - 1] : null;

    return {
      isAvailable: Boolean(version),
      version: version,
      label: version || 'Versi Belum Terdeteksi',
      status: status,
      checkpointCode: checkpointCode,
      rawSubtitle: subtitle
    };
  }

  function computeRadialArcPositions(opts) {
    var cfg = opts || {};
    var count = Math.max(1, Number(cfg.count) || NAV_ITEMS.length);
    var side = cfg.side === 'left' ? 'left' : 'right';
    var vw = Math.max(280, Number(cfg.viewportWidth) || 390);
    var vh = Math.max(420, Number(cfg.viewportHeight) || 844);
    var safeTop = Math.max(0, Number(cfg.safeTop) || 0);
    var safeBottom = Math.max(0, Number(cfg.safeBottom) || 0);
    var safeLeft = Math.max(0, Number(cfg.safeLeft) || 0);
    var safeRight = Math.max(0, Number(cfg.safeRight) || 0);
    var triggerSize = Math.max(44, Number(cfg.triggerSize) || 52);
    var itemSize = Math.max(44, Number(cfg.itemSize) || 46);
    var edgeMargin = Math.max(10, Number(cfg.edgeMargin) || 12);
    var reducedMotion = Boolean(cfg.reducedMotion);

    var triggerHalf = triggerSize / 2;
    var itemHalf = itemSize / 2;

    var triggerX = side === 'right'
      ? vw - safeRight - edgeMargin - triggerHalf
      : safeLeft + edgeMargin + triggerHalf;

    var topbarGuard = 64 + safeTop;
    var bottomGuard = 86 + safeBottom; /* Ruang aman tombol Pindah Sisi / Bar Bawah */
    var usableHeight = Math.max(230, vh - topbarGuard - bottomGuard);
    var triggerY = Math.round(topbarGuard + usableHeight / 2);

    /* Radius dinamis berbasis dimensi viewport + ruang label agar tidak terpotong/bertumpuk */
    var labelReserve = vw <= 340 ? 114 : (vw <= 380 ? 128 : 144);
    var maxRadiusVertical = Math.floor((usableHeight / 2) - itemHalf - 16);
    var maxRadiusHorizontal = side === 'right'
      ? Math.floor(triggerX - safeLeft - itemHalf - labelReserve)
      : Math.floor((vw - safeRight) - triggerX - itemHalf - labelReserve);

    var viewportScaled = Math.round(Math.min(vw * 0.285, usableHeight * 0.24));
    var boundedIdeal = Math.max(82, Math.min(124, viewportScaled));
    var radius = Math.max(76, Math.min(boundedIdeal, maxRadiusVertical, Math.max(76, maxRadiusHorizontal)));

    /* Busur 180 derajat penuh ke arah dalam layar (270 -> 90 di kanan, -90 -> 90 di kiri) */
    var startDeg = side === 'right' ? 270 : -90;
    var endDeg = 90;
    var stepDeg = count > 1 ? (endDeg - startDeg) / (count - 1) : 0;

    var items = [];
    for (var i = 0; i < count; i++) {
      var angleDeg = startDeg + stepDeg * i;
      var rad = (angleDeg * Math.PI) / 180;
      var dx = Math.round(Math.cos(rad) * radius);
      var dy = Math.round(Math.sin(rad) * radius);

      var absX = triggerX + dx;
      var absY = triggerY + dy;

      var minX = safeLeft + itemHalf + 8;
      var maxX = vw - safeRight - itemHalf - 8;
      var minY = topbarGuard + itemHalf + 8;
      var maxY = vh - bottomGuard - itemHalf - 8;

      if (absX < minX) { dx += (minX - absX); absX = minX; }
      if (absX > maxX) { dx -= (absX - maxX); absX = maxX; }
      if (absY < minY) { dy += (minY - absY); absY = minY; }
      if (absY > maxY) { dy -= (absY - maxY); absY = maxY; }

      /* Hitung ruang maksimal label ke arah dalam agar label tidak pernah terpotong tepi layar */
      var labelGap = 10;
      var availLabelW = side === 'right'
        ? Math.floor((absX - itemHalf - labelGap) - (safeLeft + 8))
        : Math.floor((vw - safeRight - 8) - (absX + itemHalf + labelGap));
      var maxLabelWidth = Math.max(92, Math.min(168, availLabelW));

      items.push({
        index: i,
        angleDeg: angleDeg,
        dx: Math.round(dx),
        dy: Math.round(dy),
        absX: Math.round(absX),
        absY: Math.round(absY),
        maxLabelWidth: maxLabelWidth,
        delayMs: reducedMotion ? 0 : i * 36
      });
    }

    return {
      side: side,
      radius: radius,
      triggerSize: triggerSize,
      itemSize: itemSize,
      triggerX: Math.round(triggerX),
      triggerY: Math.round(triggerY),
      items: items
    };
  }

  function buildDashboardTelemetry(doc, workspace, statusPayload) {
    var ws = (workspace && typeof workspace === 'object') ? workspace : {};
    var meta = (ws.chapterMeta && typeof ws.chapterMeta === 'object') ? ws.chapterMeta : {};
    var st = (statusPayload && typeof statusPayload === 'object') ? statusPayload : {};
    var canon = extractCanonVersion(doc);

    var counts = { belum: 0, kerangka: 0, draf: 0, revisi: 0, lulus: 0 };
    var totalManuscriptWords = 0;
    var writtenCount = 0;
    var recentUpdated = [];

    var cards = (doc && Array.isArray(doc.cards)) ? doc.cards : [];
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var m = meta[c.id];
      var sKey = (m && m.status) || 'belum';
      if (counts[sKey] !== undefined) counts[sKey]++;
      else counts.belum++;
      if (m && m.wordCount) totalManuscriptWords += Number(m.wordCount) || 0;
      if (sKey === 'draf' || sKey === 'revisi' || sKey === 'lulus') writtenCount++;
      if (m && m.updatedAt) {
        recentUpdated.push({
          id: c.id,
          title: c.title,
          status: sKey,
          wordCount: Number(m.wordCount) || 0,
          updatedAt: m.updatedAt
        });
      }
    }

    recentUpdated.sort(function (a, b) {
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });

    var issues = (doc && Array.isArray(doc.issues)) ? doc.issues : [];
    var errs = 0;
    var warns = 0;
    var infos = 0;
    var byType = {};
    for (var j = 0; j < issues.length; j++) {
      var iss = issues[j];
      if (iss.sev === 'error') errs++;
      else if (iss.sev === 'warn') warns++;
      else infos++;
      byType[iss.type] = (byType[iss.type] || 0) + 1;
    }
    var healthScore = Math.max(0, Math.round(100 - (errs * 5 + warns * 1.5 + infos * 0.25)));

    var mode = st.storageBackend === 'disk' ? 'disk' : (st.mode || 'local');
    var syncInfo;
    if (mode === 'cloud') {
      syncInfo = {
        state: 'unverified',
        badge: 'SINKRONISASI BELUM DIVERIFIKASI',
        label: 'Snapshot Cloudflare KV · ' + canon.label,
        detail: 'Kesesuaian dengan master pengarang belum diperiksa.' +
          (st.updatedAt ? ' Pembaruan KV: ' + st.updatedAt : '')
      };
    } else if (mode === 'disk') {
      syncInfo = {
        state: 'unsynced',
        badge: 'BELUM SINKRON CLOUD',
        label: 'Mode Disk Lokal (Preview)',
        detail: 'Membaca data/bible.md lokal (' + canon.label + '). Sinkronisasi dengan master pengarang belum diperiksa.'
      };
    } else {
      syncInfo = {
        state: 'local',
        badge: 'LOKAL BROWSER',
        label: 'IndexedDB / LocalStorage',
        detail: 'Perubahan tersimpan di browser ini dan belum tersinkron ke Cloud KV.'
      };
    }

    var mcpEnabled = Boolean(st.mcpEnabled);
    var mcpToolsCount = Number(st.mcpToolsCount) || 10;
    var mcpInfo = mcpEnabled
      ? {
          state: 'active',
          badge: 'EXTERNAL MCP AKTIF',
          label: 'Remote MCP (/mcp · ' + mcpToolsCount + ' Read-Only Tools)',
          detail: 'Endpoint OAuth 2.1 Streamable HTTP siap untuk ChatGPT & Google Gemini.'
        }
      : {
          state: 'standby',
          badge: 'WORKER ONLY',
          label: 'Remote MCP (/mcp · ' + mcpToolsCount + ' Read-Only Tools)',
          detail: 'Berjalan pada runtime Cloudflare Workers (production); tidak aktif pada dev server disk lokal.'
        };

    var aiStatusRaw = String(st.aiProviderStatus || 'NOT_CONFIGURED').toUpperCase();
    var aiInfo = aiStatusRaw === 'CONFIGURED'
      ? {
          state: 'active',
          badge: 'INTERNAL AI AKTIF',
          label: 'Internal AI Provider Terkonfigurasi',
          detail: 'Provider adapter aktif melalui backend server.'
        }
      : {
          state: 'not_configured',
          badge: 'NOT CONFIGURED',
          label: 'Internal AI Mode: Belum Dikonfigurasi',
          detail: 'API key provider AI belum diaktifkan. Menunggu Tahap 3–5 dan persetujuan pengarang.'
        };

    var totalChapters = cards.length;
    var completionPct = totalChapters ? Number(((writtenCount / totalChapters) * 100).toFixed(1)) : 0;

    return {
      appVersion: st.appVersion || APP_VERSION,
      canon: canon,
      stats: {
        words: (doc && doc.stats && doc.stats.words) || 0,
        volumes: (doc && doc.stats && doc.stats.volumes) || 0,
        sections: (doc && doc.stats && doc.stats.sections) || 0,
        cards: totalChapters,
        arcs: (doc && Array.isArray(doc.arcs)) ? doc.arcs.length : 0
      },
      progress: {
        writtenCount: writtenCount,
        totalChapters: totalChapters,
        percent: completionPct,
        totalManuscriptWords: totalManuscriptWords,
        counts: counts
      },
      checkpoint: {
        activeChapter: ws.lastChapter || (cards[0] ? cards[0].id : 'N001'),
        recentChapters: Array.isArray(ws.recentChapters) ? ws.recentChapters.slice(0, 6) : [],
        canonCheckpoint: canon.checkpointCode || 'Belum Tersedia'
      },
      audit: {
        score: healthScore,
        errors: errs,
        warnings: warns,
        infos: infos,
        totalIssues: issues.length,
        byType: byType
      },
      sync: syncInfo,
      mcp: mcpInfo,
      aiProvider: aiInfo,
      recentActivity: recentUpdated.slice(0, 5),
      bibleUpdatedAt: st.updatedAt || null
    };
  }

  return {
    APP_VERSION: APP_VERSION,
    NAV_ITEMS: NAV_ITEMS,
    THEMES: THEMES,
    UI_FONTS: UI_FONTS,
    MANUSCRIPT_FONTS: MANUSCRIPT_FONTS,
    normalizeTheme: normalizeTheme,
    normalizeUiFont: normalizeUiFont,
    normalizeEditorFont: normalizeEditorFont,
    normalizeLineHeight: normalizeLineHeight,
    normalizeUiPrefs: normalizeUiPrefs,
    extractCanonVersion: extractCanonVersion,
    computeRadialArcPositions: computeRadialArcPositions,
    buildDashboardTelemetry: buildDashboardTelemetry
  };
});
