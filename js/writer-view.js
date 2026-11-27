/*
 * The World Studio — Ruang Kerja Penulisan (IDE Bab + Co-Pilot Kanon + Audit Diksi V9).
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

  var state = {
    app: null,
    activeId: 'N001',
    chapter: null,
    prevHandover: '',
    copilotTab: 'card', // 'card' | 'research' | 'audit'
    previewMode: false,
    zenMode: false,
    researchQuery: '',
    saveTimer: null,
    auditTimer: null,
    dirty: false
  };

  function esc(s) { return TWBibleView.esc(s); }

  function padN(n) { return 'N' + String(n).padStart(3, '0'); }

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
    var cur = { label: 'Pembuka Bab', offset: 0, words: 0 };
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
          label: isHeading ? isHeading[1] : ('Adegan ' + sceneCount),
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
    state.chapter = ch;

    /* Muat serah terima bab sebelumnya (N-1) */
    state.prevHandover = '';
    if (card && card.num > 1) {
      var prevId = padN(card.num - 1);
      try {
        var prevCh = await TWStorage.loadChapter(prevId);
        state.prevHandover = prevCh.handoverNote || '';
      } catch (e) { /* abaikan */ }
    }

    renderWriterView();
  }

  function renderWriterView() {
    var container = document.getElementById('view-writer');
    var app = state.app;
    var doc = app.doc;
    if (!state.chapter) {
      openChapter(app.workspace.lastChapter || 'N001');
      return;
    }

    var card = doc.cardMap[state.activeId] || doc.cards[0];
    var ch = state.chapter;
    var meta = (app.workspace.chapterMeta && app.workspace.chapterMeta[state.activeId]) || { status: 'belum', gates: {} };
    var prevCard = card && card.num > 1 ? doc.cardMap[padN(card.num - 1)] : null;
    var nextCard = card && card.num < 550 ? doc.cardMap[padN(card.num + 1)] : null;

    var fontCls = (app.workspace.settings.editorFont === 'sans') ? 'font-sans' : 'font-serif';
    var fontSize = Number(app.workspace.settings.fontSize) || 17;

    var chapterOpts = doc.cards.map(function (c) {
      return '<option value="' + c.id + '"' + (c.id === state.activeId ? ' selected' : '') + '>' + c.id + ' — ' + esc(c.title.slice(0, 44)) + '</option>';
    }).join('');

    var statusOpts = TWCardsView.STATUS_LIST.map(function (st) {
      return '<option value="' + st.key + '"' + (meta.status === st.key ? ' selected' : '') + '>' + st.label + '</option>';
    }).join('');

    var snaps = ch.snapshots || [];
    var snapOpts = '<option value="">Pulihkan Snapshot (' + snaps.length + ')</option>' +
      snaps.map(function (sn, idx) {
        return '<option value="' + idx + '">' + esc(sn.label) + ' (' + sn.words + ' kata)</option>';
      }).join('');

    var scenes = extractScenes(ch.content);
    var stats = computeDraftStats(ch.content, card);
    var gaugeCls = stats.words > stats.target.max ? 'over-target' : (stats.words >= stats.target.min ? 'in-target' : '');

    var shellEl = document.getElementById('app-shell');
    if (shellEl) shellEl.classList.toggle('zen-mode', state.zenMode);

    container.innerHTML =
      '<div class="writer-shell">' +
        '<div class="writer-header">' +
          '<div class="writer-header-group">' +
            '<button type="button" class="btn btn-ghost btn-sm" id="wr-prev-ch" ' + (prevCard ? '' : 'disabled') + '>← ' + (prevCard ? prevCard.id : '') + '</button>' +
            '<select id="wr-ch-select" class="select" style="max-width:290px;">' + chapterOpts + '</select>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="wr-next-ch" ' + (nextCard ? '' : 'disabled') + '>' + (nextCard ? nextCard.id : '') + ' →</button>' +
            '<select id="wr-status-select" class="select">' + statusOpts + '</select>' +
          '</div>' +
          '<div class="writer-header-group">' +
            '<select id="wr-font-select" class="select" title="Jenis huruf editor">' +
              '<option value="serif"' + (fontCls === 'font-serif' ? ' selected' : '') + '>Serif Novel</option>' +
              '<option value="sans"' + (fontCls === 'font-sans' ? ' selected' : '') + '>Sans Modern</option>' +
            '</select>' +
            '<button type="button" class="btn btn-ghost btn-xs" id="wr-font-dec" title="Perkecil font">A-</button>' +
            '<span class="mono" style="font-size:11.5px;">' + fontSize + 'px</span>' +
            '<button type="button" class="btn btn-ghost btn-xs" id="wr-font-inc" title="Perbesar font">A+</button>' +
            '<button type="button" class="btn ' + (state.zenMode ? 'btn-primary' : 'btn-ghost') + ' btn-sm" id="wr-zen-btn">' + (state.zenMode ? 'Keluar Zen' : 'Mode Fokus (Zen)') + '</button>' +
            '<button type="button" class="btn btn-emerald btn-sm" id="wr-snap-btn">Simpan Snapshot</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="wr-export-btn">Ekspor Bab</button>' +
          '</div>' +
        '</div>' +

        '<div class="writer-columns">' +
          /* Kolom Kiri: Outline Adegan & Serah Terima */
          '<aside class="writer-left">' +
            '<div class="insp-card">' +
              '<div class="insp-title">Struktur Adegan (' + scenes.length + ')</div>' +
              '<div id="wr-scene-list" style="display:flex;flex-direction:column;gap:4px;">' +
                scenes.map(function (sc) {
                  return '<button type="button" class="btn btn-ghost btn-xs" data-scene-offset="' + sc.offset + '" style="justify-content:space-between;">' +
                    '<span style="overflow:hidden;text-overflow:ellipsis;">' + esc(sc.label) + '</span>' +
                    '<span class="mono" style="color:var(--accent-cyan);">' + sc.words + '</span>' +
                  '</button>';
                }).join('') +
              '</div>' +
            '</div>' +

            (prevCard
              ? '<div class="insp-card">' +
                  '<div class="insp-title">Sambungan dari ' + prevCard.id + '</div>' +
                  '<div style="font-size:12px;color:var(--text-secondary);">' + esc(prevCard.fields.ending || '—') + '</div>' +
                  (state.prevHandover
                    ? '<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border-subtle);font-size:12px;color:var(--accent-emerald);"><strong>Catatan Serah Terima:</strong> ' + esc(state.prevHandover) + '</div>'
                    : '') +
                '</div>'
              : '') +

            '<div class="insp-card">' +
              '<div class="insp-title">Serah Terima ke ' + (nextCard ? nextCard.id : 'Penutup') + ' (V8.E.3)</div>' +
              '<textarea id="wr-handover" class="textarea" rows="3" placeholder="Catat keadaan akhir tokoh, janji adegan, atau info yang terbuka untuk bab berikutnya…">' + esc(ch.handoverNote || '') + '</textarea>' +
            '</div>' +

            '<div class="insp-card">' +
              '<div class="insp-title">Catatan Penulis (Non-Kata Naskah)</div>' +
              '<textarea id="wr-author-note" class="textarea" rows="3" placeholder="Catatan riset atau pengingat revisi…">' + esc(ch.authorNote || '') + '</textarea>' +
            '</div>' +
          '</aside>' +

          /* Kolom Tengah: Kanvas Naskah */
          '<section class="writer-center">' +
            '<div class="writer-format-bar">' +
              '<button type="button" class="btn btn-ghost btn-xs" data-fmt="bold" title="Tebal (Ctrl+B)"><strong>B</strong></button>' +
              '<button type="button" class="btn btn-ghost btn-xs" data-fmt="italic" title="Miring (Ctrl+I)"><em>I</em></button>' +
              '<button type="button" class="btn btn-ghost btn-xs" data-fmt="dialog" title="Sisipkan tanda kutip dialog">“Dialog”</button>' +
              '<button type="button" class="btn btn-ghost btn-xs" data-fmt="break" title="Pemisah adegan">* * *</button>' +
              '<button type="button" class="btn btn-ghost btn-xs" data-fmt="scene" title="Subjudul adegan">## Adegan</button>' +
              '<button type="button" class="btn ' + (state.previewMode ? 'btn-primary' : 'btn-ghost') + ' btn-xs" id="wr-preview-btn">' + (state.previewMode ? 'Kembali Edit' : 'Pratinjau Baca') + '</button>' +
              '<select id="wr-snap-select" class="select" style="margin-left:auto;padding:3px 8px;font-size:12px;">' + snapOpts + '</select>' +
            '</div>' +

            '<div class="writer-canvas-scroll">' +
              '<div class="writer-paper">' +
                '<input id="wr-title" type="text" class="writer-title-input" value="' + esc(ch.title || '') + '" placeholder="Judul Bab…" />' +
                '<input id="wr-timeline" type="text" class="writer-meta-input" value="' + esc(ch.timelineNote || '') + '" placeholder="Penanda linimasa &amp; tempat pembuka (tidak dihitung ke jumlah kata naskah)…" />' +
                (state.previewMode
                  ? '<div class="writer-preview ' + fontCls + '" style="font-size:' + fontSize + 'px;">' + renderPreviewHtml(ch.content) + '</div>'
                  : '<textarea id="wr-editor" class="writer-textarea ' + fontCls + '" style="font-size:' + fontSize + 'px;" placeholder="Mulai menulis naskah ' + state.activeId + ' di sini… Fokus pada pengalaman sentral, dialog konkret, dan POV terbatas sesuai V9.">' + esc(ch.content || '') + '</textarea>') +
              '</div>' +
            '</div>' +

            '<div class="writer-bottom-bar">' +
              '<div class="gauge-wrap">' +
                '<div class="gauge-bar"><div class="gauge-fill ' + gaugeCls + '" id="wr-gauge-fill" style="width:' + stats.pct + '%;"></div></div>' +
                '<span class="mono" id="wr-word-counter"><strong>' + stats.words.toLocaleString('id-ID') + '</strong> / ' + stats.target.min.toLocaleString('id-ID') + '–' + stats.target.max.toLocaleString('id-ID') + ' kata</span>' +
              '</div>' +
              '<div style="display:flex;gap:14px;flex-wrap:wrap;" id="wr-sub-metrics">' +
                '<span>' + stats.paras + ' paragraf</span>' +
                '<span>Dialog ~' + stats.dialogPct + '%</span>' +
                '<span>~' + stats.minRead + ' mnt baca</span>' +
                '<span id="wr-save-indicator" class="mono">' + (ch.updatedAt ? 'Tersimpan' : 'Siap menulis') + '</span>' +
              '</div>' +
            '</div>' +
          '</section>' +

          /* Kolom Kanan: Co-Pilot Kanon & Audit V9 */
          '<aside class="writer-right">' +
            '<div class="copilot-tabs">' +
              '<button type="button" class="copilot-tab ' + (state.copilotTab === 'card' ? 'active' : '') + '" data-cp-tab="card">Kartu Bab</button>' +
              '<button type="button" class="copilot-tab ' + (state.copilotTab === 'research' ? 'active' : '') + '" data-cp-tab="research">Riset &amp; Pin</button>' +
              '<button type="button" class="copilot-tab ' + (state.copilotTab === 'audit' ? 'active' : '') + '" data-cp-tab="audit">Audit V9</button>' +
            '</div>' +
            '<div class="copilot-body" id="wr-copilot-body">' +
              renderCopilotBody(card, doc, ch, meta) +
            '</div>' +
          '</aside>' +
        '</div>' +
      '</div>';

    bindWriterEvents(container, card, doc, prevCard, nextCard);
  }

  function renderPreviewHtml(text) {
    var paras = String(text || '').split('\n');
    return paras.map(function (line) {
      var t = line.trim();
      if (!t) return '<br />';
      if (/^##\s+(.+)$/.test(t)) return '<h3 style="margin:18px 0 8px;">' + esc(t.replace(/^##\s+/, '')) + '</h3>';
      if (/^#\s+(.+)$/.test(t)) return '<h2 style="margin:20px 0 10px;">' + esc(t.replace(/^#\s+/, '')) + '</h2>';
      if (/^\*\s*\*\s*\*$/.test(t)) return '<p style="text-align:center;letter-spacing:0.4em;color:var(--text-muted);margin:16px 0;">* * *</p>';
      var safe = esc(t).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>');
      return '<p style="margin:0 0 12px;text-indent:1.5em;">' + safe + '</p>';
    }).join('');
  }

  function renderCopilotBody(card, doc, ch, meta) {
    if (state.copilotTab === 'card') {
      if (!card) return '<p class="section-sub">Kartu bab tidak ditemukan.</p>';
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
                  '<strong style="font-size:12.5px;color:var(--accent-cyan);">' + esc((h.node.volNum ? 'V' + h.node.volNum + ' · ' : '') + h.node.title) + '</strong>' +
                '</div>' +
                (h.snippet ? '<div class="section-sub" style="margin-top:4px;">' + esc(h.snippet.slice(0, 120)) + '…</div>' : '') +
              '</div>';
            }).join('')
          : '<p class="section-sub">Tidak ditemukan di Story Bible.</p>';
      }

      var pinsHtml = pins.map(function (pid) {
        var pn = doc.nodes[pid];
        if (!pn) return '';
        return '<div style="display:flex;align-items:center;gap:6px;">' +
          '<button type="button" class="btn btn-ghost btn-xs" style="flex:1;justify-content:flex-start;overflow:hidden;" data-lore-node="' + esc(pid) + '">' +
            '<span style="overflow:hidden;text-overflow:ellipsis;">' + esc((pn.volNum ? 'V' + pn.volNum + ' · ' : '') + pn.title) + '</span>' +
          '</button>' +
          '<button type="button" class="icon-btn" style="width:26px;height:26px;font-size:11px;" data-unpin="' + esc(pid) + '" title="Lepas pin">✕</button>' +
        '</div>';
      }).join('');

      return (
        '<input id="wr-research-input" type="search" class="input" placeholder="Cari fakta di V1–V10 (min 2 huruf)…" value="' + esc(state.researchQuery) + '" />' +
        (resultsHtml ? '<div class="insp-title" style="margin-top:4px;">Hasil Pencarian</div>' + resultsHtml : '') +
        '<div class="insp-title" style="margin-top:8px;">Rujukan Tersemat (' + pins.length + ')</div>' +
        (pinsHtml || '<p class="section-sub">Sematkan bagian dari Story Bible untuk akses cepat di sini.</p>')
      );
    }

    /* Tab Audit V9 */
    var findings = analyzeDiction(ch.content);
    var gates = meta.gates || {};
    var gatesDone = GATES.filter(function (g) { return !!gates[g.key]; }).length;

    return (
      '<div class="field-box">' +
        '<div class="field-box-label">Pemindai Kendali Diksi V9.M (' + findings.length + ' temuan)</div>' +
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
          : '<div class="section-sub" style="color:var(--accent-emerald);">Bersih! Tidak ada frasa birokratis, pleonasme, atau klise V9.M yang terdeteksi.</div>') +
      '</div>' +
      '<div class="insp-title" style="margin-top:6px;">5 Gerbang Kelulusan V9.K (' + gatesDone + '/5)</div>' +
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
    var ind = document.getElementById('wr-save-indicator');
    if (ind) ind.textContent = 'Menyimpan…';
    state.app.setSavePill('saving', 'Menyimpan bab…');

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
          if (ind) ind.textContent = 'Terkunci (Mode Baca)';
          return;
        }
        if (ind) ind.textContent = 'Gagal menyimpan';
        state.app.refreshCloudAuthUi();
        state.app.toast(err.message || 'Gagal menyimpan bab ' + id);
        return;
      }
      if (!state.app.workspace.chapterMeta) state.app.workspace.chapterMeta = {};
      state.app.workspace.chapterMeta[id] = {
        status: meta.status,
        gates: meta.gates || {},
        wordCount: TWParser.countWords(state.chapter.content),
        updatedAt: (res && res.savedAt) || new Date().toISOString()
      };
      if (!TWStorage.isDiskMode()) await state.app.saveWorkspace();
      state.app.refreshProgressBadges();
      state.dirty = false;
      if (ind) ind.textContent = 'Tersimpan';
      state.app.refreshCloudAuthUi();
    }, 550);
  }

  function applyFormat(textarea, kind) {
    if (!textarea) return;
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

    var fontSel = container.querySelector('#wr-font-select');
    if (fontSel) fontSel.addEventListener('change', function () {
      state.app.workspace.settings.editorFont = fontSel.value;
      state.app.saveWorkspace();
      renderWriterView();
    });
    var dec = container.querySelector('#wr-font-dec');
    if (dec) dec.addEventListener('click', function () {
      state.app.workspace.settings.fontSize = Math.max(14, (Number(state.app.workspace.settings.fontSize) || 17) - 1);
      state.app.saveWorkspace();
      renderWriterView();
    });
    var inc = container.querySelector('#wr-font-inc');
    if (inc) inc.addEventListener('click', function () {
      state.app.workspace.settings.fontSize = Math.min(24, (Number(state.app.workspace.settings.fontSize) || 17) + 1);
      state.app.saveWorkspace();
      renderWriterView();
    });

    var zenBtn = container.querySelector('#wr-zen-btn');
    if (zenBtn) zenBtn.addEventListener('click', function () {
      state.zenMode = !state.zenMode;
      renderWriterView();
    });

    var prevBtn = container.querySelector('#wr-preview-btn');
    if (prevBtn) prevBtn.addEventListener('click', function () {
      state.previewMode = !state.previewMode;
      renderWriterView();
    });

    var snapBtn = container.querySelector('#wr-snap-btn');
    if (snapBtn) snapBtn.addEventListener('click', async function () {
      var words = TWParser.countWords(state.chapter.content);
      var now = new Date();
      var lbl = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' · ' + now.toLocaleDateString('id-ID');
      if (!state.chapter.snapshots) state.chapter.snapshots = [];
      state.chapter.snapshots.unshift({ label: lbl, words: words, content: state.chapter.content || '' });
      state.chapter.snapshots = state.chapter.snapshots.slice(0, 10);
      try {
        await TWStorage.saveChapter(state.activeId, state.chapter);
        state.app.refreshCloudAuthUi();
        state.app.toast('Snapshot ' + state.activeId + ' disimpan (' + words + ' kata).');
      } catch (err) {
        if (!state.app.handleCloudAuthError(err, async function () {
          await TWStorage.saveChapter(state.activeId, state.chapter);
          state.app.refreshCloudAuthUi();
          state.app.toast('Snapshot ' + state.activeId + ' disimpan (' + words + ' kata).');
        }, null, false)) {
          state.app.toast(err.message || 'Gagal menyimpan snapshot.');
        }
      }
      renderWriterView();
    });

    var snapSel = container.querySelector('#wr-snap-select');
    if (snapSel) snapSel.addEventListener('change', function () {
      if (snapSel.value === '') return;
      var sn = state.chapter.snapshots[parseInt(snapSel.value, 10)];
      if (!sn) return;
      if (!window.confirm('Pulihkan isi naskah dari snapshot “' + sn.label + '”?')) { snapSel.value = ''; return; }
      state.chapter.content = sn.content;
      scheduleSave();
      renderWriterView();
    });

    var expBtn = container.querySelector('#wr-export-btn');
    if (expBtn) expBtn.addEventListener('click', function () {
      var mdOut = '# ' + state.activeId + ' — ' + (state.chapter.title || (card && card.title) || '') + '\n\n' +
        (state.chapter.timelineNote ? '_' + state.chapter.timelineNote + '_\n\n' : '') +
        (state.chapter.content || '') + '\n';
      TWStorage.downloadFile(state.activeId + '-' + TWParser.slugify(state.chapter.title || 'bab') + '.md', mdOut, 'text/markdown;charset=utf-8');
      state.app.toast('Bab ' + state.activeId + ' diekspor.');
    });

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

        /* Update real-time counter tanpa render ulang textarea */
        var st = computeDraftStats(editor.value, card);
        var wc = document.getElementById('wr-word-counter');
        if (wc) wc.innerHTML = '<strong>' + st.words.toLocaleString('id-ID') + '</strong> / ' + st.target.min.toLocaleString('id-ID') + '–' + st.target.max.toLocaleString('id-ID') + ' kata';
        var gf = document.getElementById('wr-gauge-fill');
        if (gf) {
          gf.style.width = st.pct + '%';
          gf.className = 'gauge-fill ' + (st.words > st.target.max ? 'over-target' : (st.words >= st.target.min ? 'in-target' : ''));
        }
        var sm = document.getElementById('wr-sub-metrics');
        if (sm) {
          var spans = sm.querySelectorAll('span');
          if (spans[0]) spans[0].textContent = st.paras + ' paragraf';
          if (spans[1]) spans[1].textContent = 'Dialog ~' + st.dialogPct + '%';
          if (spans[2]) spans[2].textContent = '~' + st.minRead + ' mnt baca';
        }
        var scenes = extractScenes(editor.value);
        var sl = document.getElementById('wr-scene-list');
        if (sl) {
          sl.innerHTML = scenes.map(function (sc) {
            return '<button type="button" class="btn btn-ghost btn-xs" data-scene-offset="' + sc.offset + '" style="justify-content:space-between;">' +
              '<span style="overflow:hidden;text-overflow:ellipsis;">' + esc(sc.label) + '</span>' +
              '<span class="mono" style="color:var(--accent-cyan);">' + sc.words + '</span>' +
            '</button>';
          }).join('');
        }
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
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); applyFormat(editor, 'bold'); }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') { e.preventDefault(); applyFormat(editor, 'italic'); }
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
        var titleEl = cpBody.querySelectorAll('.insp-title')[0];
        if (titleEl) titleEl.textContent = '5 Gerbang Kelulusan V9.K (' + doneCount + '/5)';
      });
    });
  }

  root.TWWriterView = {
    init: function (app) { state.app = app; },
    render: renderWriterView,
    openChapter: openChapter
  };
})(typeof self !== 'undefined' ? self : this);
