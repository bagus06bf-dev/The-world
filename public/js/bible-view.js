/*
 * The World Studio — Pembaca, Penyunting Story Bible & Alat Perapian/Audit.
 */
(function (root) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatInlinePlain(str) {
    var s = esc(TWParser.unescapeMd(str));
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    return s;
  }

  function renderRichText(raw, doc) {
    var plain = TWParser.unescapeMd(raw || '');
    var re = /\b(V(10|[1-9])\.([A-Z])(?:\.(\d+))?|N(\d{3}))\b/g;
    var out = '';
    var last = 0;
    var m;
    while ((m = re.exec(plain))) {
      if (m.index > last) out += formatInlinePlain(plain.slice(last, m.index));
      var token = m[0];
      if (m[5]) {
        var cardId = 'N' + m[5];
        if (doc && doc.cardMap && doc.cardMap[cardId]) {
          out += '<button type="button" class="ref-pill card-pill" data-card="' + cardId + '" title="Buka kartu bab ' + cardId + '">' + cardId + '</button>';
        } else {
          out += esc(token);
        }
      } else {
        var targetId = doc ? TWParser.resolveRef(doc, m[2], m[3], m[4]) : null;
        if (targetId) {
          out += '<button type="button" class="ref-pill" data-node="' + esc(targetId) + '" title="Intip rujukan ' + esc(token) + '">' + esc(token) + '</button>';
        } else {
          out += esc(token);
        }
      }
      last = re.lastIndex;
    }
    if (last < plain.length) out += formatInlinePlain(plain.slice(last));
    return out;
  }

  var VOLUME_OWNERS = {
    1: 'Fondasi dunia, regresi & 6 gift',
    2: 'Identitas, relasi & peta sapaan',
    3: 'Lokasi, kompleks & infrastruktur',
    4: 'Sagara, NIT, Sutasoma & keuangan',
    5: 'Sepak bola, klub, Timnas & ledger',
    6: 'Pendidikan, matematika & riset',
    7: 'Timeline induk 2005–2026 & indeks 550 bab',
    8: 'Struktur naratif & 550 kartu bab',
    9: 'Pedoman penulisan, diksi & mutu prosa',
    10: 'Indeks silang & direktori lengkap'
  };

  var tableCounter = 0;

  function renderLinesHtml(lines, doc, hideAudit) {
    var html = [];
    var auditBuf = [];
    var i = 0;

    function flushAudit() {
      if (!auditBuf.length) return;
      if (!hideAudit) {
        html.push('<details class="audit-box"><summary>Log Audit &amp; Sumber (' + auditBuf.length + ' baris)</summary>');
        auditBuf.forEach(function (al) {
          html.push('<p class="prose-p" style="margin:6px 0 0;font-size:12px;">' + renderRichText(al, doc) + '</p>');
        });
        html.push('</details>');
      }
      auditBuf = [];
    }

    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }

      if (TWParser.isTableLine(line)) {
        flushAudit();
        var tLines = [];
        while (i < lines.length && TWParser.isTableLine(lines[i])) {
          tLines.push(lines[i]);
          i++;
        }
        html.push(renderTableHtml(tLines, doc));
        continue;
      }

      var plain = TWParser.unescapeMd(line.trim());
      if (TWParser.AUDIT_RE.test(plain)) {
        auditBuf.push(line.trim());
        i++;
        continue;
      }

      flushAudit();
      html.push('<p class="prose-p">' + renderRichText(line.trim(), doc) + '</p>');
      i++;
    }
    flushAudit();
    return html.join('');
  }

  function renderTableHtml(tLines, doc) {
    var rows = [];
    tLines.forEach(function (tl) {
      if (TWParser.isSeparatorRow(tl)) return;
      rows.push(TWParser.splitRow(tl));
    });
    if (!rows.length) return '';
    tableCounter++;
    var tid = 'tbl-' + tableCounter;
    var header = rows[0];
    var body = rows.slice(1);
    var out = '<div class="table-wrap" id="' + tid + '">';
    if (body.length > 6) {
      out += '<div class="table-filter-bar">' +
        '<span class="section-sub">' + body.length + ' baris data</span>' +
        '<input type="search" class="input table-filter-input" data-table="' + tid + '" placeholder="Filter isi tabel…" style="padding:4px 9px;width:220px;" />' +
        '</div>';
    }
    out += '<div class="table-scroll"><table class="data-table"><thead><tr>';
    header.forEach(function (h) { out += '<th>' + renderRichText(h, doc) + '</th>'; });
    out += '</tr></thead><tbody>';
    body.forEach(function (r) {
      out += '<tr>';
      for (var c = 0; c < header.length; c++) {
        out += '<td>' + renderRichText(r[c] || '', doc) + '</td>';
      }
      out += '</tr>';
    });
    out += '</tbody></table></div></div>';
    return out;
  }

  var state = {
    app: null,
    selectedVol: 'all',
    selectedNodeId: null,
    treeQuery: '',
    expanded: {},
    editingNodeId: null,
    addingUnderId: null,
    issueFilter: 'all',
    backlinkCache: null,
    treeCollapsed: false,
    inspectorCollapsed: false,
    mobileTreeOpen: false
  };

  function tr(key, fallback) {
    var lang = (state.app && state.app.uiPrefs && state.app.uiPrefs.uiLanguage) || 'id';
    if (root.TWStudioMeta && typeof root.TWStudioMeta.t === 'function') {
      var v = root.TWStudioMeta.t(key, null, lang);
      if (v && v !== key) return v;
    }
    return fallback || key;
  }

  function getBacklinks(doc) {
    if (state.backlinkCache && state.backlinkCache.docRef === doc) return state.backlinkCache.map;
    var map = {};
    var re = /\bV(10|[1-9])\.([A-Z])(?:\.(\d+))?/g;
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      n.lines.forEach(function (l) {
        var t = TWParser.unescapeMd(l);
        var m;
        re.lastIndex = 0;
        while ((m = re.exec(t))) {
          var targetId = TWParser.resolveRef(doc, m[1], m[2], m[3]);
          if (targetId && targetId !== id) {
            if (!map[targetId]) map[targetId] = {};
            map[targetId][id] = true;
          }
        }
      });
    });
    state.backlinkCache = { docRef: doc, map: map };
    return map;
  }

  function invalidateCache() {
    state.backlinkCache = null;
  }

  function ensureSelection(doc) {
    if (state.selectedNodeId && doc.nodes[state.selectedNodeId]) return state.selectedNodeId;
    var first = doc.roots[1] || doc.roots[0] || doc.order[0];
    state.selectedNodeId = first;
    if (first) state.expanded[first] = true;
    return first;
  }

  function expandToNode(doc, nodeId) {
    var cur = doc.nodes[nodeId];
    while (cur) {
      state.expanded[cur.id] = true;
      cur = cur.parent ? doc.nodes[cur.parent] : null;
    }
  }

  function selectNode(nodeId) {
    var doc = state.app.doc;
    if (!doc.nodes[nodeId]) return;
    state.selectedNodeId = nodeId;
    state.editingNodeId = null;
    state.addingUnderId = null;
    state.mobileTreeOpen = false;
    expandToNode(doc, nodeId);
    renderBibleView();
  }

  function renderBibleView() {
    var container = document.getElementById('view-bible');
    var app = state.app;
    var doc = app.doc;
    var selId = ensureSelection(doc);
    var selNode = doc.nodes[selId];
    var hideAudit = !!(app.workspace.settings && app.workspace.settings.hideAuditLogs);

    var volPills = '<button type="button" class="vol-pill ' + (state.selectedVol === 'all' ? 'active' : '') + '" data-vol="all">' + esc(tr('cmd.all', 'Semua')) + '</button>';
    doc.roots.forEach(function (rid) {
      var r = doc.nodes[rid];
      var lbl = r.vol ? ('V' + r.vol) : 'Kendali';
      volPills += '<button type="button" class="vol-pill ' + (state.selectedVol === rid ? 'active' : '') + '" data-vol="' + esc(rid) + '">' + lbl + '</button>';
    });

    var treeHtml = buildTreeHtml(doc);

    /* Breadcrumbs */
    var crumbs = [];
    var p = selNode;
    while (p) {
      crumbs.unshift(p);
      p = p.parent ? doc.nodes[p.parent] : null;
    }
    var crumbHtml = crumbs.map(function (c, idx) {
      if (idx === crumbs.length - 1) return '<span>' + esc(c.title || '(Kosong)') + '</span>';
      return '<button type="button" class="crumb-link" data-jump="' + esc(c.id) + '">' + esc(c.title) + '</button> <span>›</span>';
    }).join(' ');

    var idxInOrder = doc.order.indexOf(selId);
    var prevId = idxInOrder > 0 ? doc.order[idxInOrder - 1] : null;
    var nextId = idxInOrder >= 0 && idxInOrder < doc.order.length - 1 ? doc.order[idxInOrder + 1] : null;

    var readerHtml = '';
    if (state.editingNodeId === selId) {
      readerHtml = renderEditorCard(selNode);
    } else {
      readerHtml = renderSectionWithChildren(selNode, doc, hideAudit, 0);
      if (state.addingUnderId === selId) {
        readerHtml += renderAddSubsectionForm(selNode);
      }
    }

    var inspHtml = renderInspector(selNode, doc);
    var layoutCls = 'bible-layout' +
      (state.treeCollapsed ? ' tree-collapsed' : '') +
      (state.inspectorCollapsed ? ' inspector-collapsed' : '') +
      (state.mobileTreeOpen ? ' mobile-tree-open' : '');

    container.innerHTML =
      '<div class="' + layoutCls + '">' +
        '<aside class="bible-tree-pane">' +
          '<div class="pane-header">' +
            '<div class="vol-pills">' + volPills + '</div>' +
            '<input id="bible-tree-search" type="search" class="input" placeholder="' + esc(tr('bible.filterPlaceholder', 'Saring judul bagian…')) + '" value="' + esc(state.treeQuery) + '" />' +
          '</div>' +
          '<div class="tree-scroll" id="bible-tree-scroll">' + treeHtml + '</div>' +
        '</aside>' +
        '<div class="bible-reader-pane">' +
          '<div class="reader-toolbar">' +
            '<div class="breadcrumbs">' +
              '<button type="button" class="btn btn-ghost btn-xs" id="btn-bible-toggle-tree" title="' + esc(tr('bible.toggleTree', 'Daftar Isi')) + '">' + esc(tr('bible.toggleTree', 'Daftar Isi')) + '</button>' +
              crumbHtml +
            '</div>' +
            '<div class="reader-actions">' +
              '<button type="button" class="btn btn-ghost btn-xs" id="btn-toggle-audit" title="Toggle log audit TW-AUD">' +
                esc(hideAudit ? tr('bible.showAudit', 'Tampilkan Log Audit') : tr('bible.hideAudit', 'Sembunyikan Log Audit')) +
              '</button>' +
              '<button type="button" class="btn btn-ghost btn-xs desktop-only-btn" id="btn-bible-toggle-insp">' + esc(tr('bible.toggleInspector', 'Inspektur')) + '</button>' +
              '<button type="button" class="btn btn-ghost btn-xs" id="btn-prev-sec" ' + (prevId ? '' : 'disabled') + '>' + esc(tr('bible.prevSec', '← Sebelumnya')) + '</button>' +
              '<button type="button" class="btn btn-ghost btn-xs" id="btn-next-sec" ' + (nextId ? '' : 'disabled') + '>' + esc(tr('bible.nextSec', 'Berikutnya →')) + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="reader-scroll" id="bible-reader-scroll">' +
            '<div class="reader-content">' + readerHtml + '</div>' +
          '</div>' +
        '</div>' +
        '<aside class="bible-inspector-pane">' + inspHtml + '</aside>' +
      '</div>';

    bindBibleEvents(container, doc, selNode, prevId, nextId);
  }

  function buildTreeHtml(doc) {
    var q = state.treeQuery.trim().toLowerCase();
    var roots = state.selectedVol === 'all' ? doc.roots : [state.selectedVol];
    var out = [];

    function matchesSubtree(id) {
      if (!q) return true;
      var n = doc.nodes[id];
      if ((n.title || '').toLowerCase().indexOf(q) !== -1) return true;
      return n.children.some(matchesSubtree);
    }

    function walk(id, depth) {
      var n = doc.nodes[id];
      if (!n || !matchesSubtree(id)) return;
      var hasKids = n.children.length > 0;
      var isOpen = q ? true : !!state.expanded[id];
      var pad = 8 + depth * 12;
      var activeCls = id === state.selectedNodeId ? ' active' : '';
      out.push('<div class="tree-row' + activeCls + '" data-node="' + esc(id) + '" style="padding-left:' + pad + 'px;">');
      if (hasKids) {
        out.push('<button type="button" class="tree-toggle" data-toggle="' + esc(id) + '" aria-label="Buka/Tutup">' + (isOpen ? '▾' : '▸') + '</button>');
      } else {
        out.push('<span style="width:16px;flex-shrink:0;"></span>');
      }
      out.push('<span class="tree-lvl lvl-' + n.level + '">H' + n.level + '</span>');
      out.push('<span class="tree-title" title="' + esc(n.title) + '">' + esc(n.title || '(Heading Kosong)') + '</span>');
      out.push('</div>');
      if (hasKids && isOpen) {
        n.children.forEach(function (cid) { walk(cid, depth + 1); });
      }
    }

    roots.forEach(function (rid) { walk(rid, 0); });
    return out.join('') || '<p class="section-sub" style="padding:12px;">Tidak ada bagian yang cocok.</p>';
  }

  function renderSectionWithChildren(node, doc, hideAudit, depth) {
    if (!node) return '';
    var cls = 'section-card' + (depth === 0 ? ' is-selected' : '');
    var hCls = 'section-heading-h' + Math.min(5, node.level);
    var actions = '';
    if (depth === 0) {
      actions =
        '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
          '<button type="button" class="btn btn-primary btn-xs" id="btn-edit-section">' + esc(tr('bible.editSection', 'Edit Bagian')) + '</button>' +
          '<button type="button" class="btn btn-ghost btn-xs" id="btn-add-sub">' + esc(tr('bible.addSub', '+ Subbagian')) + '</button>' +
          (node.card ? '<button type="button" class="btn btn-emerald btn-xs" data-open-writer="' + esc(node.card) + '">' + esc(tr('bible.openWriter', 'Tulis di Ruang Tulis →')) + '</button>' : '') +
        '</div>';
    } else {
      actions =
        '<div style="display:flex;gap:4px;">' +
          '<button type="button" class="btn btn-ghost btn-xs" data-jump="' + esc(node.id) + '">Fokus</button>' +
        '</div>';
    }

    var body = renderLinesHtml(node.lines, doc, hideAudit);
    var html =
      '<article class="' + cls + '" data-sec="' + esc(node.id) + '">' +
        '<div class="section-header-row">' +
          '<h' + Math.min(4, node.level) + ' class="' + hCls + '">' +
            '<span class="tree-lvl lvl-' + node.level + '" style="margin-right:8px;vertical-align:middle;">H' + node.level + '</span>' +
            esc(node.title || '(Heading Kosong)') +
          '</h' + Math.min(4, node.level) + '>' +
          actions +
        '</div>' +
        (body || (node.children.length ? '' : '<p class="section-sub">(Belum ada paragraf isi pada bagian ini.)</p>')) +
      '</article>';

    if (depth < 2 && node.children.length) {
      /* Untuk level volume/bagian besar, tampilkan maksimal 25 anak langsung atau bila kartu N tampilkan ringkas */
      var limit = (node.vol === 8 && node.children.length > 35) ? 0 : 40;
      if (limit === 0) {
        html += '<div class="insp-card"><div class="insp-title">Daftar Subbagian (' + node.children.length + ')</div>' +
          '<p class="section-sub">Gunakan pohon navigasi di kiri atau buka menu <strong>550 Kartu &amp; Linimasa</strong> untuk melihat seluruh kartu bab.</p></div>';
      } else {
        node.children.slice(0, limit).forEach(function (cid) {
          html += renderSectionWithChildren(doc.nodes[cid], doc, hideAudit, depth + 1);
        });
        if (node.children.length > limit) {
          html += '<p class="section-sub">…dan ' + (node.children.length - limit) + ' subbagian lainnya di pohon navigasi kiri.</p>';
        }
      }
    }
    return html;
  }

  function renderEditorCard(node) {
    var rawBody = node.lines.join('\n');
    return (
      '<div class="editor-panel">' +
        '<div class="editor-row" style="justify-content:space-between;">' +
          '<h3>Menyunting Bagian</h3>' +
          '<span class="mono badge-chip">' + esc(node.id) + '</span>' +
        '</div>' +
        '<div class="editor-row">' +
          '<label style="font-size:12px;color:var(--text-secondary);">Level:' +
            '<select id="edit-node-level" class="select" style="margin-left:6px;">' +
              [1, 2, 3, 4, 5].map(function (l) {
                return '<option value="' + l + '"' + (node.level === l ? ' selected' : '') + '>Heading ' + l + ' (H' + l + ')</option>';
              }).join('') +
            '</select>' +
          '</label>' +
          '<input id="edit-node-title" type="text" class="input" style="flex:1;min-width:240px;" value="' + esc(node.title) + '" placeholder="Judul bagian…" />' +
        '</div>' +
        '<textarea id="edit-node-body" class="textarea" rows="16" placeholder="Isi paragraf atau tabel Markdown…">' + esc(rawBody) + '</textarea>' +
        '<div class="editor-row" style="justify-content:space-between;">' +
          '<div style="display:flex;gap:8px;">' +
            '<button type="button" class="btn btn-primary" id="btn-save-node">Simpan Perubahan</button>' +
            '<button type="button" class="btn btn-ghost" id="btn-cancel-edit">Batal</button>' +
          '</div>' +
          '<button type="button" class="btn btn-rose btn-sm" id="btn-delete-node">Hapus Bagian Ini</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderAddSubsectionForm(parentNode) {
    var lvl = Math.min(5, parentNode.level + 1);
    return (
      '<div class="editor-panel" style="margin-top:16px;">' +
        '<h4>Tambah Subbagian Baru di bawah “' + esc(parentNode.title) + '”</h4>' +
        '<div class="editor-row">' +
          '<select id="new-sub-level" class="select">' +
            [1, 2, 3, 4, 5].map(function (l) {
              return '<option value="' + l + '"' + (lvl === l ? ' selected' : '') + '>H' + l + '</option>';
            }).join('') +
          '</select>' +
          '<input id="new-sub-title" type="text" class="input" style="flex:1;" placeholder="Contoh: A.4 Ketentuan Tambahan" />' +
        '</div>' +
        '<textarea id="new-sub-body" class="textarea" rows="6" placeholder="Tulis isi subbagian baru…"></textarea>' +
        '<div class="editor-row">' +
          '<button type="button" class="btn btn-primary btn-sm" id="btn-save-new-sub">Tambahkan &amp; Simpan</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="btn-cancel-new-sub">Batal</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderInspector(node, doc) {
    if (!node) return '';
    var isPinned = (state.app.workspace.pinnedRefs || []).indexOf(node.id) !== -1;
    var outRefs = {};
    var re = /\bV(10|[1-9])\.([A-Z])(?:\.(\d+))?/g;
    node.lines.forEach(function (l) {
      var t = TWParser.unescapeMd(l);
      var m;
      re.lastIndex = 0;
      while ((m = re.exec(t))) {
        var tid = TWParser.resolveRef(doc, m[1], m[2], m[3]);
        if (tid && tid !== node.id) outRefs[tid] = m[0];
      }
    });
    var backMap = getBacklinks(doc);
    var inRefs = Object.keys(backMap[node.id] || {});
    var ownerInfo = node.volNum ? (VOLUME_OWNERS[node.volNum] || '') : 'Kendali Dokumen';

    return (
      '<div class="insp-card">' +
        '<div class="insp-title">Inspektur Bagian</div>' +
        '<div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>Kode</span><strong class="mono">' + esc(node.code || node.card || '—') + '</strong></div>' +
        '<div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>Level</span><strong class="mono">H' + node.level + '</strong></div>' +
        '<div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>Kata (langsung)</span><strong class="mono">' + node.words.toLocaleString('id-ID') + '</strong></div>' +
        '<div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>Kata (total cabang)</span><strong class="mono">' + (node.totalWords || 0).toLocaleString('id-ID') + '</strong></div>' +
        '<div style="font-size:12px;color:var(--text-secondary);padding-top:4px;border-top:1px solid var(--border-subtle);">' + esc(ownerInfo) + '</div>' +
      '</div>' +

      '<div class="insp-card">' +
        '<div class="insp-title">Pengaturan Cepat Struktur</div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">' +
          '<button type="button" class="btn btn-ghost btn-xs" id="btn-lvl-up" ' + (node.level <= 1 ? 'disabled' : '') + '>↑ Naik Level (H' + Math.max(1, node.level - 1) + ')</button>' +
          '<button type="button" class="btn btn-ghost btn-xs" id="btn-lvl-down" ' + (node.level >= 5 ? 'disabled' : '') + '>↓ Turun Level (H' + Math.min(5, node.level + 1) + ')</button>' +
          '<button type="button" class="btn btn-ghost btn-xs" id="btn-move-up">▲ Geser Atas</button>' +
          '<button type="button" class="btn btn-ghost btn-xs" id="btn-move-down">▼ Geser Bawah</button>' +
        '</div>' +
        '<button type="button" class="btn ' + (isPinned ? 'btn-emerald' : 'btn-ghost') + ' btn-xs" id="btn-pin-node">' +
          (isPinned ? '★ Tersemat di Ruang Tulis' : '☆ Sematkan ke Ruang Tulis') +
        '</button>' +
      '</div>' +

      '<div class="insp-card">' +
        '<div class="insp-title">Rujukan Keluar (' + Object.keys(outRefs).length + ')</div>' +
        (Object.keys(outRefs).length
          ? '<div style="display:flex;flex-wrap:wrap;gap:5px;">' +
              Object.keys(outRefs).map(function (tid) {
                return '<button type="button" class="ref-pill" data-jump="' + esc(tid) + '">' + esc(outRefs[tid]) + '</button>';
              }).join('') +
            '</div>'
          : '<span class="section-sub">Tidak ada rujukan V1–V10 di paragraf ini.</span>') +
      '</div>' +

      '<div class="insp-card">' +
        '<div class="insp-title">Dirujuk Oleh / Backlinks (' + inRefs.length + ')</div>' +
        (inRefs.length
          ? '<div style="display:flex;flex-direction:column;gap:5px;max-height:200px;overflow-y:auto;">' +
              inRefs.slice(0, 25).map(function (bid) {
                var bn = doc.nodes[bid];
                return '<button type="button" class="btn btn-ghost btn-xs" style="justify-content:flex-start;text-align:left;overflow:hidden;" data-jump="' + esc(bid) + '">' +
                  '<span style="overflow:hidden;text-overflow:ellipsis;">' + esc((bn.volNum ? 'V' + bn.volNum + ' · ' : '') + bn.title) + '</span>' +
                '</button>';
              }).join('') +
            '</div>'
          : '<span class="section-sub">Belum ada bagian lain yang merujuk ke sini.</span>') +
      '</div>'
    );
  }

  function moveSibling(doc, nodeId, dir) {
    var node = doc.nodes[nodeId];
    if (!node) return false;
    var siblings = node.parent ? doc.nodes[node.parent].children : doc.roots;
    var idx = siblings.indexOf(nodeId);
    var swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return false;

    /* Tukar blok subpohon di doc.order */
    function collectSubtree(id, arr) {
      arr.push(id);
      doc.nodes[id].children.forEach(function (c) { collectSubtree(c, arr); });
      return arr;
    }
    var aList = collectSubtree(siblings[idx], []);
    var bList = collectSubtree(siblings[swapIdx], []);
    var posA = doc.order.indexOf(aList[0]);
    var posB = doc.order.indexOf(bList[0]);
    var firstList = dir < 0 ? bList : aList;
    var secondList = dir < 0 ? aList : bList;
    var startPos = Math.min(posA, posB);
    var combined = secondList.concat(firstList);
    doc.order.splice(startPos, combined.length);
    Array.prototype.splice.apply(doc.order, [startPos, 0].concat(combined));
    TWParser.reparentByLevel(doc);
    return true;
  }

  function bindBibleEvents(container, doc, selNode, prevId, nextId) {
    var searchInp = container.querySelector('#bible-tree-search');
    if (searchInp) {
      searchInp.addEventListener('input', function () {
        state.treeQuery = searchInp.value;
        var treeScroll = container.querySelector('#bible-tree-scroll');
        if (treeScroll) treeScroll.innerHTML = buildTreeHtml(doc);
      });
    }

    container.querySelectorAll('.vol-pill').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.selectedVol = btn.getAttribute('data-vol');
        if (state.selectedVol !== 'all') {
          state.selectedNodeId = state.selectedVol;
          state.expanded[state.selectedVol] = true;
        }
        renderBibleView();
      });
    });

    var treeScroll = container.querySelector('#bible-tree-scroll');
    if (treeScroll) {
      treeScroll.addEventListener('click', function (e) {
        var tog = e.target.closest('[data-toggle]');
        if (tog) {
          e.stopPropagation();
          var tid = tog.getAttribute('data-toggle');
          state.expanded[tid] = !state.expanded[tid];
          treeScroll.innerHTML = buildTreeHtml(doc);
          return;
        }
        var row = e.target.closest('.tree-row');
        if (row) {
          selectNode(row.getAttribute('data-node'));
        }
      });
    }

    /* Filter tabel lokal */
    container.querySelectorAll('.table-filter-input').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var q = inp.value.trim().toLowerCase();
        var tbl = container.querySelector('#' + inp.getAttribute('data-table') + ' tbody');
        if (!tbl) return;
        tbl.querySelectorAll('tr').forEach(function (tr) {
          tr.style.display = !q || tr.textContent.toLowerCase().indexOf(q) !== -1 ? '' : 'none';
        });
      });
    });

    /* Navigasi pill & tombol (pasang sekali per container) */
    if (!container._bibleDelegated) {
      container._bibleDelegated = true;
      container.addEventListener('click', function (e) {
        var jump = e.target.closest('[data-jump]');
        if (jump) { selectNode(jump.getAttribute('data-jump')); return; }

        var refNode = e.target.closest('.ref-pill[data-node]');
        if (refNode) { state.app.openLoreModal(refNode.getAttribute('data-node')); return; }

        var refCard = e.target.closest('.ref-pill[data-card]');
        if (refCard) { state.app.openCardDrawer(refCard.getAttribute('data-card')); return; }

        var openWriter = e.target.closest('[data-open-writer]');
        if (openWriter) { state.app.openInWriter(openWriter.getAttribute('data-open-writer')); }
      });
    }

    var btnTreeToggle = container.querySelector('#btn-bible-toggle-tree');
    if (btnTreeToggle) {
      btnTreeToggle.addEventListener('click', function () {
        if (window.innerWidth <= 880) {
          state.mobileTreeOpen = !state.mobileTreeOpen;
        } else {
          state.treeCollapsed = !state.treeCollapsed;
        }
        renderBibleView();
      });
    }

    var btnInspToggle = container.querySelector('#btn-bible-toggle-insp');
    if (btnInspToggle) {
      btnInspToggle.addEventListener('click', function () {
        state.inspectorCollapsed = !state.inspectorCollapsed;
        renderBibleView();
      });
    }

    var btnAudit = container.querySelector('#btn-toggle-audit');
    if (btnAudit) {
      btnAudit.addEventListener('click', function () {
        state.app.workspace.settings.hideAuditLogs = !state.app.workspace.settings.hideAuditLogs;
        state.app.saveWorkspace();
        renderBibleView();
      });
    }

    var btnPrev = container.querySelector('#btn-prev-sec');
    if (btnPrev && prevId) btnPrev.addEventListener('click', function () { selectNode(prevId); });
    var btnNext = container.querySelector('#btn-next-sec');
    if (btnNext && nextId) btnNext.addEventListener('click', function () { selectNode(nextId); });

    var btnEdit = container.querySelector('#btn-edit-section');
    if (btnEdit) {
      btnEdit.addEventListener('click', function () {
        state.editingNodeId = selNode.id;
        state.addingUnderId = null;
        renderBibleView();
      });
    }

    var btnCancelEdit = container.querySelector('#btn-cancel-edit');
    if (btnCancelEdit) {
      btnCancelEdit.addEventListener('click', function () {
        state.editingNodeId = null;
        renderBibleView();
      });
    }

    var btnSaveNode = container.querySelector('#btn-save-node');
    if (btnSaveNode) {
      btnSaveNode.addEventListener('click', async function () {
        var newLvl = parseInt(container.querySelector('#edit-node-level').value, 10);
        var newTitle = container.querySelector('#edit-node-title').value.trim();
        var newBody = container.querySelector('#edit-node-body').value.replace(/\r\n?/g, '\n');
        selNode.level = newLvl;
        selNode.title = newTitle;
        selNode.lines = newBody ? newBody.split('\n') : [];
        TWParser.reparentByLevel(doc);
        invalidateCache();
        state.editingNodeId = null;
        await state.app.persistBible('Bagian “' + (newTitle || selNode.id) + '” disimpan.');
        renderBibleView();
      });
    }

    var btnDeleteNode = container.querySelector('#btn-delete-node');
    if (btnDeleteNode) {
      btnDeleteNode.addEventListener('click', async function () {
        if (!window.confirm('Hapus bagian “' + selNode.title + '” beserta subbagiannya?')) return;
        var toDel = {};
        (function mark(id) {
          toDel[id] = true;
          doc.nodes[id].children.forEach(mark);
        })(selNode.id);
        var fallback = selNode.parent || prevId || nextId || doc.roots[0];
        doc.order = doc.order.filter(function (id) { return !toDel[id]; });
        Object.keys(toDel).forEach(function (id) { delete doc.nodes[id]; });
        TWParser.reparentByLevel(doc);
        invalidateCache();
        state.editingNodeId = null;
        state.selectedNodeId = doc.nodes[fallback] ? fallback : doc.roots[0];
        await state.app.persistBible('Bagian telah dihapus.');
        renderBibleView();
      });
    }

    var btnAddSub = container.querySelector('#btn-add-sub');
    if (btnAddSub) {
      btnAddSub.addEventListener('click', function () {
        state.addingUnderId = selNode.id;
        state.editingNodeId = null;
        renderBibleView();
      });
    }
    var btnCancelSub = container.querySelector('#btn-cancel-new-sub');
    if (btnCancelSub) {
      btnCancelSub.addEventListener('click', function () {
        state.addingUnderId = null;
        renderBibleView();
      });
    }
    var btnSaveSub = container.querySelector('#btn-save-new-sub');
    if (btnSaveSub) {
      btnSaveSub.addEventListener('click', async function () {
        var lvl = parseInt(container.querySelector('#new-sub-level').value, 10);
        var title = container.querySelector('#new-sub-title').value.trim();
        var body = container.querySelector('#new-sub-body').value.replace(/\r\n?/g, '\n');
        if (!title) { state.app.toast('Judul subbagian wajib diisi.'); return; }
        var base = (selNode.volNum ? ('v' + selNode.volNum + '-') : '') + TWParser.slugify(title);
        var nid = base, idx = 2;
        while (doc.nodes[nid]) nid = base + '-' + (idx++);

        /* Sisipkan setelah subpohon selNode */
        var subIds = [];
        (function collect(id) {
          subIds.push(id);
          doc.nodes[id].children.forEach(collect);
        })(selNode.id);
        var lastId = subIds[subIds.length - 1];
        var insertAt = doc.order.indexOf(lastId) + 1;

        doc.nodes[nid] = {
          id: nid, level: lvl, title: title, code: null, vol: null,
          parent: selNode.id, children: [], lines: body ? body.split('\n') : [],
          line: 0, card: null, empty: false
        };
        doc.order.splice(insertAt, 0, nid);
        TWParser.reparentByLevel(doc);
        invalidateCache();
        state.addingUnderId = null;
        state.selectedNodeId = nid;
        expandToNode(doc, nid);
        await state.app.persistBible('Subbagian “' + title + '” ditambahkan.');
        renderBibleView();
      });
    }

    var btnUp = container.querySelector('#btn-lvl-up');
    if (btnUp) btnUp.addEventListener('click', async function () {
      if (selNode.level > 1) {
        selNode.level--;
        TWParser.reparentByLevel(doc);
        invalidateCache();
        await state.app.persistBible('Level diubah menjadi H' + selNode.level);
        renderBibleView();
      }
    });
    var btnDown = container.querySelector('#btn-lvl-down');
    if (btnDown) btnDown.addEventListener('click', async function () {
      if (selNode.level < 5) {
        selNode.level++;
        TWParser.reparentByLevel(doc);
        invalidateCache();
        await state.app.persistBible('Level diubah menjadi H' + selNode.level);
        renderBibleView();
      }
    });
    var btnMoveUp = container.querySelector('#btn-move-up');
    if (btnMoveUp) btnMoveUp.addEventListener('click', async function () {
      if (moveSibling(doc, selNode.id, -1)) {
        invalidateCache();
        await state.app.persistBible('Urutan bagian digeser ke atas.');
        renderBibleView();
      } else { state.app.toast('Bagian sudah berada di posisi teratas.'); }
    });
    var btnMoveDown = container.querySelector('#btn-move-down');
    if (btnMoveDown) btnMoveDown.addEventListener('click', async function () {
      if (moveSibling(doc, selNode.id, 1)) {
        invalidateCache();
        await state.app.persistBible('Urutan bagian digeser ke bawah.');
        renderBibleView();
      } else { state.app.toast('Bagian sudah berada di posisi terbawah.'); }
    });

    var btnPin = container.querySelector('#btn-pin-node');
    if (btnPin) {
      btnPin.addEventListener('click', function () {
        state.app.togglePin(selNode.id);
        renderBibleView();
      });
    }
  }

  /* ======================================================================
     VIEW: PERAPIAN & AUDIT STRUKTUR
     ====================================================================== */
  function getSubHierarchyCandidates(doc) {
    var list = [];
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      var parent = n.parent ? doc.nodes[n.parent] : null;
      if (n.code && n.volNum) {
        var expected = Math.min(5, n.code.split('.').length + 1);
        if (n.level !== expected) {
          list.push({ id: id, title: n.title, from: n.level, to: expected });
        }
      } else if (n.volNum === 5 && n.level === 3 && /^Lampiran\s+[A-Z]\b/i.test(n.title) && parent && parent.code === 'H') {
        list.push({ id: id, title: n.title, from: 3, to: 4 });
      }
    });
    return list;
  }

  function renderAuditView() {
    var container = document.getElementById('view-audit');
    var doc = state.app.doc;
    var issues = doc.issues || [];
    var errors = issues.filter(function (i) { return i.sev === 'error'; }).length;
    var warns = issues.filter(function (i) { return i.sev === 'warn'; }).length;
    var infos = issues.filter(function (i) { return i.sev === 'info'; }).length;
    var score = Math.max(0, Math.round(100 - (errors * 5 + warns * 1.5 + infos * 0.25)));

    var subCands = getSubHierarchyCandidates(doc);
    var emptyHeadings = doc.order.filter(function (id) { return doc.nodes[id].empty; });

    var filtered = issues.filter(function (it) {
      if (state.issueFilter === 'all') return true;
      return it.type === state.issueFilter;
    });

    var issueRows = filtered.map(function (it) {
      var sevCls = it.sev === 'error' ? 'sev-error' : (it.sev === 'warn' ? 'sev-warn' : 'sev-info');
      var canFix = it.type === 'hierarki-kode' || it.type === 'heading-kosong';
      return (
        '<div class="issue-item">' +
          '<div style="display:flex;flex-direction:column;gap:4px;min-width:0;">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<span class="sev-dot ' + sevCls + '">' + esc(it.sev) + '</span>' +
              '<span class="mono badge-chip">' + esc(it.type) + '</span>' +
              '<strong>' + esc(it.msg) + '</strong>' +
            '</div>' +
            '<div class="section-sub" style="overflow:hidden;text-overflow:ellipsis;">' + esc(it.detail) + '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-shrink:0;">' +
            (it.node ? '<button type="button" class="btn btn-ghost btn-xs" data-audit-jump="' + esc(it.node) + '">Buka Bagian</button>' : '') +
            (canFix && it.node ? '<button type="button" class="btn btn-emerald btn-xs" data-audit-fix="' + esc(it.node) + '">Perbaiki</button>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('') || '<div class="insp-card"><p class="section-sub">Tidak ada temuan pada filter ini. Struktur dokumen sangat bersih!</p></div>';

    container.innerHTML =
      '<div class="view-scroll">' +
        '<div class="section-head" style="margin-top:0;">' +
          '<div><h1>Perapian &amp; Audit Story Bible</h1>' +
          '<p class="section-sub">Deteksi otomatis ketidakkonsistenan heading, rujukan silang, kelengkapan 550 kartu bab, dan perapian satu klik.</p></div>' +
        '</div>' +

        '<div class="audit-banner">' +
          '<div class="stat-card"><span class="stat-label">Skor Kesehatan Struktur</span><span class="stat-value" style="color:var(--accent-emerald);">' + score + '%</span><span class="stat-sub">' + doc.stats.sections.toLocaleString('id-ID') + ' bagian terindeks</span></div>' +
          '<div class="stat-card"><span class="stat-label">Kesalahan Kritis</span><span class="stat-value" style="color:var(--accent-rose);">' + errors + '</span><span class="stat-sub">Heading kosong / kartu ganda atau hilang</span></div>' +
          '<div class="stat-card"><span class="stat-label">Peringatan</span><span class="stat-value" style="color:var(--accent-gold);">' + warns + '</span><span class="stat-sub">Lompat level / subjudul belum berformat</span></div>' +
          '<div class="stat-card"><span class="stat-label">Saran Sub-Hirarki &amp; Info</span><span class="stat-value" style="color:var(--accent-cyan);">' + infos + '</span><span class="stat-sub">Penyesuaian H3→H4/H5 &amp; rujukan silang</span></div>' +
        '</div>' +

        '<div class="fix-panel">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">' +
            '<div><h3>Panel Perapian Otomatis</h3><p class="section-sub">Setiap perubahan otomatis membuat cadangan awal di server (<code>data/bible.backup.md</code>) dan memperbarui indeks seketika.</p></div>' +
          '</div>' +
          '<div class="fix-actions-grid">' +
            '<div class="fix-card">' +
              '<strong>1. Seragamkan Sub-hirarki Kode (H3 → H4/H5)</strong>' +
              '<p class="section-sub">Ditemukan <strong>' + subCands.length + '</strong> sub-subbab berkode (seperti <code>B.2.a</code>, <code>D.5.b</code>, <code>D.5.b.1–4</code>) &amp; <code>Lampiran A–C</code> yang level heading-nya belum sesuai kedalaman kode.</p>' +
              '<button type="button" class="btn btn-primary btn-sm" id="btn-fix-subhierarchy" ' + (subCands.length ? '' : 'disabled') + '>Seragamkan ' + subCands.length + ' Sub-hirarki</button>' +
            '</div>' +
            '<div class="fix-card">' +
              '<strong>2. Bersihkan Heading Kosong &amp; Baris Berlebih</strong>' +
              '<p class="section-sub">Ditemukan <strong>' + emptyHeadings.length + '</strong> heading kosong. Membersihkan heading kosong serta merapikan baris kosong berlebih.</p>' +
              '<button type="button" class="btn btn-emerald btn-sm" id="btn-fix-empty">Bersihkan Heading &amp; Spasi</button>' +
            '</div>' +
            '<div class="fix-card">' +
              '<strong>3. Bersihkan Escape Google Docs &amp; Ekspor</strong>' +
              '<p class="section-sub">Menghapus backslash escape seperti <code>2026\\.</code> → <code>2026.</code> dan <code>https\\://</code> → <code>https://</code> lalu mengunduh salinan <code>.md</code> bersih.</p>' +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button type="button" class="btn btn-ghost btn-sm" id="btn-clean-escapes-disk">Rapikan di Salinan Aktif</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" id="btn-export-clean-md">Unduh .md Bersih</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="section-head">' +
          '<h2>Daftar Temuan (' + filtered.length + ')</h2>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
            [
              ['all', 'Semua'],
              ['hierarki-kode', 'Hierarki Kode'],
              ['bagian-kosong', 'Bagian Kosong'],
              ['rujukan-putus', 'Rujukan'],
              ['heading-kosong', 'Heading Kosong']
            ].map(function (pair) {
              return '<button type="button" class="chip ' + (state.issueFilter === pair[0] ? 'active' : '') + '" data-issue-filter="' + pair[0] + '">' + pair[1] + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="issue-list">' + issueRows + '</div>' +
      '</div>';

    bindAuditEvents(container, doc, subCands);
  }

  function bindAuditEvents(container, doc, subCands) {
    container.querySelectorAll('[data-issue-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.issueFilter = b.getAttribute('data-issue-filter');
        renderAuditView();
      });
    });

    container.querySelectorAll('[data-audit-jump]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.app.openBibleNode(b.getAttribute('data-audit-jump'));
      });
    });

    container.querySelectorAll('[data-audit-fix]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var nid = b.getAttribute('data-audit-fix');
        var n = doc.nodes[nid];
        if (!n) return;
        if (n.empty) {
          doc.order = doc.order.filter(function (x) { return x !== nid; });
          delete doc.nodes[nid];
        } else if (n.code) {
          n.level = Math.min(5, n.code.split('.').length + 1);
        } else if (n.volNum === 5 && /^Lampiran\s+[A-Z]\b/i.test(n.title)) {
          n.level = 4;
        }
        TWParser.reparentByLevel(doc);
        invalidateCache();
        await state.app.persistBible('Bagian diperbaiki.');
        renderAuditView();
      });
    });

    var btnFixSub = container.querySelector('#btn-fix-subhierarchy');
    if (btnFixSub) {
      btnFixSub.addEventListener('click', async function () {
        subCands.forEach(function (c) {
          if (doc.nodes[c.id]) doc.nodes[c.id].level = c.to;
        });
        TWParser.reparentByLevel(doc);
        invalidateCache();
        await state.app.persistBible(subCands.length + ' sub-hirarki berhasil diseragamkan.');
        renderAuditView();
      });
    }

    var btnFixEmpty = container.querySelector('#btn-fix-empty');
    if (btnFixEmpty) {
      btnFixEmpty.addEventListener('click', async function () {
        var removed = 0;
        doc.order = doc.order.filter(function (id) {
          var n = doc.nodes[id];
          if (n && n.empty && !n.lines.some(function (l) { return l.trim(); }) && !n.children.length) {
            delete doc.nodes[id];
            removed++;
            return false;
          }
          return true;
        });
        TWParser.reparentByLevel(doc);
        invalidateCache();
        await state.app.persistBible('Spasi & ' + removed + ' heading kosong dirapikan.', { compactBlanks: true });
        renderAuditView();
      });
    }

    var btnCleanEsc = container.querySelector('#btn-clean-escapes-disk');
    if (btnCleanEsc) {
      btnCleanEsc.addEventListener('click', async function () {
        var cleaned = TWParser.serialize(doc, { cleanEscapes: true, compactBlanks: true });
        state.app.replaceBibleMarkdown(cleaned, 'Escape Google Docs pada salinan aktif berhasil dibersihkan.');
        renderAuditView();
      });
    }

    var btnExportClean = container.querySelector('#btn-export-clean-md');
    if (btnExportClean) {
      btnExportClean.addEventListener('click', function () {
        var cleaned = TWParser.serialize(doc, { cleanEscapes: true, compactBlanks: true });
        var canon = (root.TWStudioMeta && root.TWStudioMeta.extractCanonVersion) ? root.TWStudioMeta.extractCanonVersion(doc) : null;
        var verTag = (canon && canon.version) ? canon.version : 'canon';
        TWStorage.downloadFile('The-World-Story-Bible-' + verTag + '-Bersih.md', cleaned, 'text/markdown;charset=utf-8');
        state.app.toast('Salinan Markdown bersih (' + verTag + ') diunduh.');
      });
    }
  }

  root.TWBibleView = {
    init: function (app) { state.app = app; },
    renderBible: renderBibleView,
    renderAudit: renderAuditView,
    selectNode: selectNode,
    renderRichText: renderRichText,
    renderLinesHtml: renderLinesHtml,
    invalidateCache: invalidateCache,
    esc: esc
  };
})(typeof self !== 'undefined' ? self : this);
