/*
 * The World Studio — Registri 550 Kartu Bab (N001–N550), Kanban Progres & Linimasa V7.
 */
(function (root) {
  'use strict';

  var STATUS_LIST = [
    { key: 'belum', label: 'Belum Mulai', cls: 'st-belum' },
    { key: 'kerangka', label: 'Kerangka', cls: 'st-kerangka' },
    { key: 'draf', label: 'Draf', cls: 'st-draf' },
    { key: 'revisi', label: 'Revisi Audit', cls: 'st-revisi' },
    { key: 'lulus', label: 'Lulus Kanon', cls: 'st-lulus' }
  ];

  var state = {
    app: null,
    subview: 'grid', // 'grid' | 'table' | 'kanban' | 'timeline'
    query: '',
    arcFilter: 'all',
    yearFilter: 'all',
    statusFilter: 'all',
    selectedYear: 2005,
    drawerCardId: null,
    drawerEditing: false
  };

  function esc(s) { return TWBibleView.esc(s); }

  function getStatusInfo(key) {
    for (var i = 0; i < STATUS_LIST.length; i++) {
      if (STATUS_LIST[i].key === key) return STATUS_LIST[i];
    }
    return STATUS_LIST[0];
  }

  function getCardMeta(id) {
    var m = state.app.workspace.chapterMeta && state.app.workspace.chapterMeta[id];
    return m || { status: 'belum', wordCount: 0, gates: {} };
  }

  function filterCards(doc) {
    var q = state.query.trim().toLowerCase();
    return doc.cards.filter(function (c) {
      var meta = getCardMeta(c.id);
      if (state.arcFilter !== 'all' && String(c.arc) !== state.arcFilter) return false;
      if (state.yearFilter !== 'all' && String(c.year || '') !== state.yearFilter) return false;
      if (state.statusFilter !== 'all' && meta.status !== state.statusFilter) return false;
      if (!q) return true;
      var hay = (c.id + ' ' + c.title + ' ' + (c.fields.fokus || '') + ' ' + (c.fields.tokoh || '') + ' ' + (c.fields.waktu || '')).toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function renderCardsView() {
    var container = document.getElementById('view-cards');
    var doc = state.app.doc;
    var yearsSet = {};
    doc.cards.forEach(function (c) { if (c.year) yearsSet[c.year] = true; });
    var years = Object.keys(yearsSet).sort();

    var arcOptions = '<option value="all">Semua 16 Rangkaian</option>' +
      doc.arcs.map(function (a) {
        return '<option value="' + a.index + '"' + (state.arcFilter === String(a.index) ? ' selected' : '') + '>B.' + a.index + ' (' + a.years + ') · ' + esc(a.title.slice(0, 32)) + '</option>';
      }).join('');

    var yearOptions = '<option value="all">Semua Tahun</option>' +
      years.map(function (y) {
        return '<option value="' + y + '"' + (state.yearFilter === y ? ' selected' : '') + '>' + y + '</option>';
      }).join('');

    var statusOptions = '<option value="all">Semua Status</option>' +
      STATUS_LIST.map(function (st) {
        return '<option value="' + st.key + '"' + (state.statusFilter === st.key ? ' selected' : '') + '>' + st.label + '</option>';
      }).join('');

    var filtered = filterCards(doc);

    var bodyHtml = '';
    if (state.subview === 'grid') bodyHtml = renderGrid(filtered);
    else if (state.subview === 'table') bodyHtml = renderTable(filtered);
    else if (state.subview === 'kanban') bodyHtml = renderKanban(filtered);
    else bodyHtml = renderTimeline(doc);

    container.innerHTML =
      '<div class="cards-toolbar">' +
        '<div class="cards-filter-group">' +
          '<button type="button" class="chip ' + (state.subview === 'grid' ? 'active' : '') + '" data-subview="grid">Grid Kartu</button>' +
          '<button type="button" class="chip ' + (state.subview === 'table' ? 'active' : '') + '" data-subview="table">Tabel Padat</button>' +
          '<button type="button" class="chip ' + (state.subview === 'kanban' ? 'active' : '') + '" data-subview="kanban">Kanban Progres</button>' +
          '<button type="button" class="chip ' + (state.subview === 'timeline' ? 'active' : '') + '" data-subview="timeline">Linimasa 2005–2026</button>' +
        '</div>' +
        (state.subview !== 'timeline'
          ? '<div class="cards-filter-group">' +
              '<input id="cards-search" type="search" class="input" placeholder="Cari Nxxx, judul, tokoh, fokus…" value="' + esc(state.query) + '" style="width:220px;" />' +
              '<select id="cards-arc-filter" class="select">' + arcOptions + '</select>' +
              '<select id="cards-year-filter" class="select">' + yearOptions + '</select>' +
              '<select id="cards-status-filter" class="select">' + statusOptions + '</select>' +
              '<span class="mono section-sub">' + filtered.length + '/' + doc.cards.length + '</span>' +
            '</div>'
          : '') +
      '</div>' +
      '<div class="view-scroll" id="cards-body-scroll">' + bodyHtml + '</div>';

    bindCardsEvents(container, doc);
  }

  function renderGrid(cards) {
    if (!cards.length) return '<p class="section-sub">Tidak ada kartu bab yang cocok dengan filter.</p>';
    return '<div class="cards-grid">' + cards.map(function (c) {
      var meta = getCardMeta(c.id);
      var st = getStatusInfo(meta.status);
      var pct = Math.min(100, Math.round(((meta.wordCount || 0) / (c.target.min || 3000)) * 100));
      return (
        '<article class="chapter-card" data-open-card="' + c.id + '">' +
          '<div class="chapter-card-top">' +
            '<div style="display:flex;align-items:center;gap:6px;">' +
              '<span class="mono badge-chip">' + c.id + '</span>' +
              (c.arc ? '<span class="mono" style="font-size:11px;color:var(--text-muted);">Arc ' + c.arc + '</span>' : '') +
              (c.year ? '<span class="mono" style="font-size:11px;color:var(--accent-gold);">' + c.year + '</span>' : '') +
            '</div>' +
            '<span class="status-badge ' + st.cls + '">' + st.label + '</span>' +
          '</div>' +
          '<div class="chapter-card-title">' + esc(c.title) + '</div>' +
          '<div class="chapter-card-focus">' + esc(c.fields.fokus || c.fields.waktu || '') + '</div>' +
          '<div class="progress-track" style="height:4px;margin-top:4px;"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
          '<div class="chapter-card-meta">' +
            '<span>Target ' + c.target.min.toLocaleString('id-ID') + '–' + c.target.max.toLocaleString('id-ID') + ' kata</span>' +
            '<span class="mono">' + (meta.wordCount || 0).toLocaleString('id-ID') + ' kata</span>' +
          '</div>' +
        '</article>'
      );
    }).join('') + '</div>';
  }

  function renderTable(cards) {
    if (!cards.length) return '<p class="section-sub">Tidak ada kartu bab yang cocok.</p>';
    return '<div class="table-wrap"><div class="table-scroll" style="max-height:none;"><table class="data-table">' +
      '<thead><tr><th>ID</th><th>Judul Bab</th><th>Arc / Tahun</th><th>Waktu &amp; Ruang</th><th>Target</th><th>Draf</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
      cards.map(function (c) {
        var meta = getCardMeta(c.id);
        var st = getStatusInfo(meta.status);
        return '<tr>' +
          '<td><span class="mono badge-chip">' + c.id + '</span></td>' +
          '<td><button type="button" class="crumb-link" data-open-card="' + c.id + '" style="text-align:left;font-weight:600;">' + esc(c.title) + '</button></td>' +
          '<td class="mono">' + (c.arc ? 'B.' + c.arc : '—') + (c.year ? ' · ' + c.year : '') + '</td>' +
          '<td>' + esc((c.fields.waktu || '').slice(0, 60)) + '</td>' +
          '<td class="mono">' + c.target.min + '–' + c.target.max + '</td>' +
          '<td class="mono">' + (meta.wordCount || 0).toLocaleString('id-ID') + '</td>' +
          '<td><span class="status-badge ' + st.cls + '">' + st.label + '</span></td>' +
          '<td><button type="button" class="btn btn-primary btn-xs" data-write-card="' + c.id + '">Tulis</button></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div></div>';
  }

  function renderKanban(cards) {
    return '<div class="kanban-board">' + STATUS_LIST.map(function (st) {
      var colCards = cards.filter(function (c) { return getCardMeta(c.id).status === st.key; });
      return (
        '<div class="kanban-col">' +
          '<div class="kanban-col-head">' +
            '<span class="status-badge ' + st.cls + '">' + st.label + '</span>' +
            '<span class="mono section-sub">' + colCards.length + '</span>' +
          '</div>' +
          '<div class="kanban-col-body">' +
            colCards.slice(0, 120).map(function (c) {
              var meta = getCardMeta(c.id);
              return '<div class="kanban-item" data-open-card="' + c.id + '">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;">' +
                  '<span class="mono badge-chip">' + c.id + '</span>' +
                  '<span class="mono" style="font-size:11px;color:var(--text-muted);">' + (meta.wordCount || 0) + ' kata</span>' +
                '</div>' +
                '<div style="font-weight:600;font-size:12.8px;">' + esc(c.title) + '</div>' +
              '</div>';
            }).join('') +
            (colCards.length > 120 ? '<p class="section-sub">Gunakan filter Arc/Tahun untuk menyaring ' + colCards.length + ' bab.</p>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('') + '</div>';
  }

  function renderTimeline(doc) {
    var years = doc.years || [];
    if (!years.length) return '<p class="section-sub">Data linimasa V7 tidak ditemukan.</p>';
    var activeYearObj = years.filter(function (y) { return y.year === state.selectedYear; })[0] || years[0];
    state.selectedYear = activeYearObj.year;

    var leftList = '<div class="timeline-years">' + years.map(function (y) {
      var act = y.year === activeYearObj.year ? ' active' : '';
      return '<button type="button" class="timeline-year-btn' + act + '" data-tl-year="' + y.year + '" data-tl-label="' + esc(y.label) + '">' +
        '<span>' + esc(y.label) + '</span>' +
        '<span class="mono">' + y.events.length + '</span>' +
      '</button>';
    }).join('') + '</div>';

    var rightEvents = '<div>' +
      '<div class="section-head" style="margin-top:0;">' +
        '<div><h2>' + esc(activeYearObj.label) + '</h2><p class="section-sub">Sumber: Volume 7 Linimasa Utama · Klik pill bab Nxxx untuk membuka kartu bab.</p></div>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-open-bible-node="' + esc(activeYearObj.node) + '">Buka di Story Bible</button>' +
      '</div>' +
      activeYearObj.events.map(function (ev) {
        return '<div class="timeline-event">' +
          (ev.date || ev.tag
            ? '<div style="display:flex;gap:8px;align-items:center;margin-bottom:5px;">' +
                (ev.tag ? '<span class="mono badge-chip">' + esc(ev.tag) + '</span>' : '') +
                (ev.date ? '<strong style="font-size:13px;color:var(--accent-gold);">' + esc(ev.date) + '</strong>' : '') +
              '</div>'
            : '') +
          '<div class="prose-p" style="margin:0;">' + TWBibleView.renderRichText(ev.raw, doc) + '</div>' +
        '</div>';
      }).join('') +
      '</div>';

    return '<div class="timeline-layout">' + leftList + rightEvents + '</div>';
  }

  function bindCardsEvents(container, doc) {
    container.querySelectorAll('[data-subview]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.subview = b.getAttribute('data-subview');
        renderCardsView();
      });
    });

    var inp = container.querySelector('#cards-search');
    if (inp) inp.addEventListener('input', function () {
      state.query = inp.value;
      var pos = inp.selectionStart;
      renderCardsView();
      var newInp = document.querySelector('#cards-search');
      if (newInp) { newInp.focus(); newInp.setSelectionRange(pos, pos); }
    });

    var arcSel = container.querySelector('#cards-arc-filter');
    if (arcSel) arcSel.addEventListener('change', function () { state.arcFilter = arcSel.value; renderCardsView(); });
    var yearSel = container.querySelector('#cards-year-filter');
    if (yearSel) yearSel.addEventListener('change', function () { state.yearFilter = yearSel.value; renderCardsView(); });
    var stSel = container.querySelector('#cards-status-filter');
    if (stSel) stSel.addEventListener('change', function () { state.statusFilter = stSel.value; renderCardsView(); });

    if (!container._cardsDelegated) {
      container._cardsDelegated = true;
      container.addEventListener('click', function (e) {
        var writeBtn = e.target.closest('[data-write-card]');
        if (writeBtn) { e.stopPropagation(); state.app.openInWriter(writeBtn.getAttribute('data-write-card')); return; }

        var openCard = e.target.closest('[data-open-card]');
        if (openCard) { openCardDrawer(openCard.getAttribute('data-open-card')); return; }

        var tlBtn = e.target.closest('[data-tl-year]');
        if (tlBtn) { state.selectedYear = parseInt(tlBtn.getAttribute('data-tl-year'), 10); renderCardsView(); return; }

        var bn = e.target.closest('[data-open-bible-node]');
        if (bn) { state.app.openBibleNode(bn.getAttribute('data-open-bible-node')); return; }

        var refNode = e.target.closest('.ref-pill[data-node]');
        if (refNode) { state.app.openLoreModal(refNode.getAttribute('data-node')); return; }

        var refCard = e.target.closest('.ref-pill[data-card]');
        if (refCard) { openCardDrawer(refCard.getAttribute('data-card')); }
      });
    }
  }

  /* ======================================================================
     DRAWER DETAIL & EDIT KARTU BAB
     ====================================================================== */
  function openCardDrawer(cardId) {
    var doc = state.app.doc;
    var card = doc.cardMap[cardId];
    if (!card) return;
    state.drawerCardId = cardId;
    state.drawerEditing = false;
    renderDrawer();
    document.getElementById('card-drawer').classList.remove('hidden');
  }

  function closeCardDrawer() {
    document.getElementById('card-drawer').classList.add('hidden');
    state.drawerCardId = null;
  }

  function renderDrawer() {
    var doc = state.app.doc;
    var card = doc.cardMap[state.drawerCardId];
    if (!card) return;
    var meta = getCardMeta(card.id);
    document.getElementById('drawer-card-id').textContent = card.id + (card.arc ? ' · Arc ' + card.arc : '');
    document.getElementById('drawer-card-title').textContent = card.title;

    var body = document.getElementById('drawer-body');
    var footer = document.getElementById('drawer-footer');

    if (state.drawerEditing) {
      var fieldsHtml = TWParser.CARD_FIELD_ORDER.map(function (key) {
        var metaField = TWParser.CARD_FIELDS.filter(function (f) { return f.key === key; })[0];
        return '<label style="display:flex;flex-direction:column;gap:4px;">' +
          '<span class="field-box-label">' + esc(metaField.label) + '</span>' +
          '<textarea class="textarea" data-card-field="' + key + '" rows="2">' + esc(card.fields[key] || '') + '</textarea>' +
        '</label>';
      }).join('');
      body.innerHTML =
        '<label style="display:flex;flex-direction:column;gap:4px;">' +
          '<span class="field-box-label">Judul Kartu Bab</span>' +
          '<input id="drawer-edit-title" class="input" value="' + esc(card.title) + '" />' +
        '</label>' + fieldsHtml;
      footer.innerHTML =
        '<div style="display:flex;gap:8px;">' +
          '<button type="button" class="btn btn-primary btn-sm" id="drawer-save-edit">Simpan Kartu ke Bible</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="drawer-cancel-edit">Batal</button>' +
        '</div>';
    } else {
      var statusSelect = '<select id="drawer-status-select" class="select">' +
        STATUS_LIST.map(function (st) {
          return '<option value="' + st.key + '"' + (meta.status === st.key ? ' selected' : '') + '>' + st.label + '</option>';
        }).join('') +
      '</select>';

      var boxes = TWParser.CARD_FIELD_ORDER.map(function (key) {
        var metaField = TWParser.CARD_FIELDS.filter(function (f) { return f.key === key; })[0];
        var val = card.fields[key];
        if (!val) return '';
        return '<div class="field-box">' +
          '<div class="field-box-label">' + esc(metaField.label) + '</div>' +
          '<div class="field-box-val">' + TWBibleView.renderRichText(val, doc) + '</div>' +
        '</div>';
      }).join('');

      body.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:9px;background:var(--bg-card);border:1px solid var(--border-subtle);">' +
          '<div><span class="section-sub">Status Penulisan</span><div class="mono" style="font-size:12px;">' + (meta.wordCount || 0).toLocaleString('id-ID') + ' / ' + card.target.min.toLocaleString('id-ID') + '–' + card.target.max.toLocaleString('id-ID') + ' kata</div></div>' +
          statusSelect +
        '</div>' + boxes;

      footer.innerHTML =
        '<div style="display:flex;gap:8px;">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="drawer-start-edit">Edit Kartu</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="drawer-open-bible">Lihat di V8</button>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="drawer-open-writer">Buka di Ruang Tulis →</button>';
    }

    /* Bindings */
    var selSt = body.querySelector('#drawer-status-select');
    if (selSt) {
      selSt.addEventListener('change', function () {
        state.app.setChapterStatus(card.id, selSt.value);
        if (state.app.currentView === 'cards') renderCardsView();
      });
    }
    body.querySelectorAll('.ref-pill[data-node]').forEach(function (b) {
      b.addEventListener('click', function () { state.app.openLoreModal(b.getAttribute('data-node')); });
    });
    body.querySelectorAll('.ref-pill[data-card]').forEach(function (b) {
      b.addEventListener('click', function () { openCardDrawer(b.getAttribute('data-card')); });
    });

    var btnStartEdit = footer.querySelector('#drawer-start-edit');
    if (btnStartEdit) btnStartEdit.addEventListener('click', function () { state.drawerEditing = true; renderDrawer(); });
    var btnCancelEdit = footer.querySelector('#drawer-cancel-edit');
    if (btnCancelEdit) btnCancelEdit.addEventListener('click', function () { state.drawerEditing = false; renderDrawer(); });
    var btnOpenBible = footer.querySelector('#drawer-open-bible');
    if (btnOpenBible) btnOpenBible.addEventListener('click', function () { closeCardDrawer(); state.app.openBibleNode(card.node); });
    var btnOpenWriter = footer.querySelector('#drawer-open-writer');
    if (btnOpenWriter) btnOpenWriter.addEventListener('click', function () { closeCardDrawer(); state.app.openInWriter(card.id); });

    var btnSaveEdit = footer.querySelector('#drawer-save-edit');
    if (btnSaveEdit) {
      btnSaveEdit.addEventListener('click', async function () {
        var newTitle = document.getElementById('drawer-edit-title').value.trim();
        var node = doc.nodes[card.node];
        if (!node || !newTitle) return;
        node.title = card.id + ' — ' + newTitle;

        var labelMap = {
          waktu: 'Waktu dan ruang: ',
          sumber: 'Rujukan: ',
          fokus: 'Fokus bab. ',
          emosi: 'Emosi dan tensi. ',
          jeda: 'Komedi atau jeda. ',
          worldbuilding: 'Rujukan worldbuilding. ',
          tokoh: 'Tokoh yang terlibat. ',
          dialog: 'Tokoh yang berdialog. ',
          porsi: 'Kedudukan dan porsi tokoh. ',
          ending: 'Ending dan sambungan. '
        };
        var newLines = [];
        TWParser.CARD_FIELD_ORDER.forEach(function (k) {
          var ta = body.querySelector('[data-card-field="' + k + '"]');
          var val = ta ? ta.value.trim() : '';
          if (val) newLines.push(labelMap[k] + val);
        });
        node.lines = newLines;
        TWParser.reparentByLevel(doc);
        TWBibleView.invalidateCache();
        state.drawerEditing = false;
        await state.app.persistBible('Kartu ' + card.id + ' disimpan.');
        renderDrawer();
        if (state.app.currentView === 'cards') renderCardsView();
      });
    }
  }

  root.TWCardsView = {
    init: function (app) {
      state.app = app;
      document.getElementById('drawer-close').addEventListener('click', closeCardDrawer);
      document.getElementById('card-drawer').addEventListener('click', function (e) {
        if (e.target.id === 'card-drawer') closeCardDrawer();
      });
    },
    render: renderCardsView,
    openDrawer: openCardDrawer,
    closeDrawer: closeCardDrawer,
    setArcFilter: function (arcIdx) {
      state.subview = 'grid';
      state.arcFilter = String(arcIdx);
    },
    STATUS_LIST: STATUS_LIST,
    getStatusInfo: getStatusInfo
  };
})(typeof self !== 'undefined' ? self : this);
