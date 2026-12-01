/*
 * The World Studio — Registri 550 Kartu Bab (N001–N550), Kanban Progres & Linimasa V7.
 * Disederhanakan dengan prinsip Modern Editorial Workspace & Expandable Filters.
 */
(function (root) {
  'use strict';

  var STATUS_LIST = [
    { key: 'belum', label: 'Belum Mulai', labelEn: 'Not Started', symbol: '○', cls: 'st-belum' },
    { key: 'kerangka', label: 'Kerangka', labelEn: 'Outlined', symbol: '◐', cls: 'st-kerangka' },
    { key: 'draf', label: 'Draf', labelEn: 'Drafting', symbol: '◑', cls: 'st-draf' },
    { key: 'revisi', label: 'Revisi Audit', labelEn: 'Revision', symbol: '◈', cls: 'st-revisi' },
    { key: 'lulus', label: 'Lulus Kanon', labelEn: 'Canon Approved', symbol: '●', cls: 'st-lulus' }
  ];

  var state = {
    app: null,
    subview: 'grid', // 'grid' | 'table' | 'kanban' | 'timeline'
    query: '',
    arcFilter: 'all',
    yearFilter: 'all',
    statusFilter: 'all',
    filtersExpanded: false,
    selectedYear: 2005,
    drawerCardId: null,
    drawerEditing: false
  };

  function esc(s) { return TWBibleView.esc(s); }

  function isEn() {
    return Boolean(state.app && state.app.uiPrefs && state.app.uiPrefs.uiLanguage === 'en');
  }

  function tr(key, fallback) {
    var lang = (state.app && state.app.uiPrefs && state.app.uiPrefs.uiLanguage) || 'id';
    if (root.TWStudioMeta && typeof root.TWStudioMeta.t === 'function') {
      var v = root.TWStudioMeta.t(key, null, lang);
      if (v && v !== key) return v;
    }
    return fallback || key;
  }

  function getStatusInfo(key) {
    var en = isEn();
    for (var i = 0; i < STATUS_LIST.length; i++) {
      if (STATUS_LIST[i].key === key) {
        return {
          key: STATUS_LIST[i].key,
          label: en ? STATUS_LIST[i].labelEn : STATUS_LIST[i].label,
          symbol: STATUS_LIST[i].symbol,
          cls: STATUS_LIST[i].cls
        };
      }
    }
    return {
      key: STATUS_LIST[0].key,
      label: en ? STATUS_LIST[0].labelEn : STATUS_LIST[0].label,
      symbol: STATUS_LIST[0].symbol,
      cls: STATUS_LIST[0].cls
    };
  }

  function getCardMeta(id) {
    var m = state.app.workspace.chapterMeta && state.app.workspace.chapterMeta[id];
    return m || { status: 'belum', wordCount: 0, gates: {} };
  }

  function countActiveFilters() {
    var n = 0;
    if (state.arcFilter !== 'all') n++;
    if (state.yearFilter !== 'all') n++;
    if (state.statusFilter !== 'all') n++;
    return n;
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
    var en = isEn();
    var prefs = state.app.uiPrefs || {};
    var expandable = prefs.expandableFilters !== false;

    var yearsSet = {};
    doc.cards.forEach(function (c) { if (c.year) yearsSet[c.year] = true; });
    var years = Object.keys(yearsSet).sort();

    var arcOptions = '<option value="all">' + esc(tr('cards.allArcs', 'Semua 16 Rangkaian')) + '</option>' +
      doc.arcs.map(function (a) {
        return '<option value="' + a.index + '"' + (state.arcFilter === String(a.index) ? ' selected' : '') + '>B.' + a.index + ' (' + a.years + ') · ' + esc(a.title.slice(0, 28)) + '</option>';
      }).join('');

    var yearOptions = '<option value="all">' + esc(tr('cards.allYears', 'Semua Tahun')) + '</option>' +
      years.map(function (y) {
        return '<option value="' + y + '"' + (state.yearFilter === y ? ' selected' : '') + '>' + y + '</option>';
      }).join('');

    var statusOptions = '<option value="all">' + esc(tr('cards.allStatuses', 'Semua Status')) + '</option>' +
      STATUS_LIST.map(function (st) {
        return '<option value="' + st.key + '"' + (state.statusFilter === st.key ? ' selected' : '') + '>' + esc(en ? st.labelEn : st.label) + '</option>';
      }).join('');

    var filtered = filterCards(doc);
    var activeFilterCount = countActiveFilters();
    var showFilterDrawer = !expandable || state.filtersExpanded || activeFilterCount > 0;

    var bodyHtml = '';
    if (state.subview === 'grid') bodyHtml = renderGrid(filtered);
    else if (state.subview === 'table') bodyHtml = renderTable(filtered);
    else if (state.subview === 'kanban') bodyHtml = renderKanban(filtered);
    else bodyHtml = renderTimeline(doc);

    var filtersDrawerHtml = (state.subview !== 'timeline' && showFilterDrawer)
      ? '<div class="cards-filter-tray" id="cards-filter-tray">' +
          '<select id="cards-arc-filter" class="select cards-filter-select" aria-label="' + esc(tr('cards.allArcs')) + '">' + arcOptions + '</select>' +
          '<select id="cards-year-filter" class="select cards-filter-select" aria-label="' + esc(tr('cards.allYears')) + '">' + yearOptions + '</select>' +
          '<select id="cards-status-filter" class="select cards-filter-select" aria-label="' + esc(tr('cards.allStatuses')) + '">' + statusOptions + '</select>' +
          (activeFilterCount > 0
            ? '<button type="button" class="btn btn-ghost btn-xs" id="cards-reset-filters">' + esc(tr('cards.clearFilters', 'Reset Filter')) + '</button>'
            : '') +
        '</div>'
      : '';

    container.innerHTML =
      '<div class="cards-toolbar">' +
        '<div class="cards-toolbar-top">' +
          '<div class="cards-subview-pills" role="tablist" aria-label="Tampilan Kartu & Linimasa">' +
            '<button type="button" class="chip ' + (state.subview === 'grid' ? 'active' : '') + '" data-subview="grid">' + esc(tr('cards.grid', 'Grid Kartu')) + '</button>' +
            '<button type="button" class="chip ' + (state.subview === 'table' ? 'active' : '') + '" data-subview="table">' + esc(tr('cards.table', 'Tabel')) + '</button>' +
            '<button type="button" class="chip ' + (state.subview === 'kanban' ? 'active' : '') + '" data-subview="kanban">' + esc(tr('cards.kanban', 'Kanban')) + '</button>' +
            '<button type="button" class="chip ' + (state.subview === 'timeline' ? 'active' : '') + '" data-subview="timeline">' + esc(tr('cards.timeline', 'Linimasa 2005–2026')) + '</button>' +
          '</div>' +
          (state.subview !== 'timeline'
            ? '<div class="cards-search-row">' +
                '<input id="cards-search" type="search" class="input cards-search-input" placeholder="' + esc(tr('cards.search', 'Cari Nxxx, judul, tokoh, fokus…')) + '" value="' + esc(state.query) + '" />' +
                (expandable
                  ? '<button type="button" class="btn ' + (state.filtersExpanded || activeFilterCount ? 'btn-primary' : 'btn-ghost') + ' btn-sm" id="cards-toggle-filters" aria-expanded="' + (showFilterDrawer ? 'true' : 'false') + '">' +
                      esc(tr('cards.filters', 'Filter')) + (activeFilterCount ? (' (' + activeFilterCount + ')') : '') +
                    '</button>'
                  : '') +
                '<span class="mono section-sub cards-count-pill">' + filtered.length + '/' + doc.cards.length + '</span>' +
              '</div>'
            : '') +
        '</div>' +
        filtersDrawerHtml +
      '</div>' +
      '<div class="view-scroll" id="cards-body-scroll">' + bodyHtml + '</div>';

    bindCardsEvents(container, doc);
  }

  function renderGrid(cards) {
    if (!cards.length) return '<p class="section-sub">' + esc(tr('cards.empty', 'Tidak ada kartu bab yang cocok dengan filter.')) + '</p>';
    var locale = isEn() ? 'en-US' : 'id-ID';
    var targetLabel = tr('cards.targetPrefix', 'Target');
    var wordsUnit = tr('cards.wordsUnit', 'kata');
    var writeLabel = tr('cards.writeBtn', 'Tulis');

    return '<div class="cards-grid">' + cards.map(function (c) {
      var meta = getCardMeta(c.id);
      var st = getStatusInfo(meta.status);
      var pct = Math.min(100, Math.round(((meta.wordCount || 0) / (c.target.min || 3000)) * 100));
      return (
        '<article class="chapter-card" data-open-card="' + c.id + '">' +
          '<div class="chapter-card-top">' +
            '<div class="chapter-card-ids">' +
              '<span class="mono badge-chip">' + c.id + '</span>' +
              (c.arc ? '<span class="mono chapter-card-arc">B.' + c.arc + '</span>' : '') +
              (c.year ? '<span class="mono chapter-card-year">' + c.year + '</span>' : '') +
            '</div>' +
            '<span class="status-badge ' + st.cls + '"><span aria-hidden="true">' + st.symbol + '</span> ' + esc(st.label) + '</span>' +
          '</div>' +
          '<div class="chapter-card-title">' + esc(c.title) + '</div>' +
          '<div class="chapter-card-focus">' + esc(c.fields.fokus || c.fields.waktu || '') + '</div>' +
          '<div class="progress-track chapter-card-progress"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
          '<div class="chapter-card-meta">' +
            '<span>' + esc(targetLabel) + ' ' + c.target.min.toLocaleString(locale) + '–' + c.target.max.toLocaleString(locale) + '</span>' +
            '<div class="chapter-card-right">' +
              '<span class="mono">' + (meta.wordCount || 0).toLocaleString(locale) + ' ' + esc(wordsUnit) + '</span>' +
              '<button type="button" class="btn btn-ghost btn-xs chapter-card-write-btn" data-write-card="' + c.id + '">' + esc(writeLabel) + ' →</button>' +
            '</div>' +
          '</div>' +
        '</article>'
      );
    }).join('') + '</div>';
  }

  function renderTable(cards) {
    if (!cards.length) return '<p class="section-sub">' + esc(tr('cards.empty', 'Tidak ada kartu bab yang cocok.')) + '</p>';
    var en = isEn();
    var locale = en ? 'en-US' : 'id-ID';
    var writeLabel = tr('cards.writeBtn', 'Tulis');

    return '<div class="table-wrap"><div class="table-scroll" style="max-height:none;"><table class="data-table">' +
      '<thead><tr>' +
        '<th>ID</th>' +
        '<th>' + (en ? 'Chapter Title' : 'Judul Bab') + '</th>' +
        '<th>Arc / ' + (en ? 'Year' : 'Tahun') + '</th>' +
        '<th>' + (en ? 'Time & Setting' : 'Waktu & Ruang') + '</th>' +
        '<th>' + (en ? 'Target' : 'Target') + '</th>' +
        '<th>' + (en ? 'Draft' : 'Draf') + '</th>' +
        '<th>Status</th>' +
        '<th>' + (en ? 'Action' : 'Aksi') + '</th>' +
      '</tr></thead><tbody>' +
      cards.map(function (c) {
        var meta = getCardMeta(c.id);
        var st = getStatusInfo(meta.status);
        return '<tr>' +
          '<td><span class="mono badge-chip">' + c.id + '</span></td>' +
          '<td><button type="button" class="crumb-link" data-open-card="' + c.id + '" style="text-align:left;font-weight:600;">' + esc(c.title) + '</button></td>' +
          '<td class="mono">' + (c.arc ? 'B.' + c.arc : '—') + (c.year ? ' · ' + c.year : '') + '</td>' +
          '<td>' + esc((c.fields.waktu || '').slice(0, 60)) + '</td>' +
          '<td class="mono">' + c.target.min + '–' + c.target.max + '</td>' +
          '<td class="mono">' + (meta.wordCount || 0).toLocaleString(locale) + '</td>' +
          '<td><span class="status-badge ' + st.cls + '"><span aria-hidden="true">' + st.symbol + '</span> ' + esc(st.label) + '</span></td>' +
          '<td><button type="button" class="btn btn-primary btn-xs" data-write-card="' + c.id + '">' + esc(writeLabel) + '</button></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div></div>';
  }

  function renderKanban(cards) {
    var en = isEn();
    var wordsUnit = tr('cards.wordsUnit', 'kata');
    return '<div class="kanban-board">' + STATUS_LIST.map(function (stRaw) {
      var st = getStatusInfo(stRaw.key);
      var colCards = cards.filter(function (c) { return getCardMeta(c.id).status === st.key; });
      return (
        '<div class="kanban-col">' +
          '<div class="kanban-col-head">' +
            '<span class="status-badge ' + st.cls + '"><span aria-hidden="true">' + st.symbol + '</span> ' + esc(st.label) + '</span>' +
            '<span class="mono section-sub">' + colCards.length + '</span>' +
          '</div>' +
          '<div class="kanban-col-body">' +
            colCards.slice(0, 120).map(function (c) {
              var meta = getCardMeta(c.id);
              return '<div class="kanban-item" data-open-card="' + c.id + '">' +
                '<div class="kanban-item-top">' +
                  '<span class="mono badge-chip">' + c.id + '</span>' +
                  '<span class="mono kanban-words">' + (meta.wordCount || 0) + ' ' + esc(wordsUnit) + '</span>' +
                '</div>' +
                '<div class="kanban-item-title">' + esc(c.title) + '</div>' +
              '</div>';
            }).join('') +
            (colCards.length > 120
              ? '<p class="section-sub">' + (en ? 'Use Arc/Year filters to narrow ' : 'Gunakan filter Arc/Tahun untuk menyaring ') + colCards.length + (en ? ' chapters.' : ' bab.') + '</p>'
              : '') +
          '</div>' +
        '</div>'
      );
    }).join('') + '</div>';
  }

  function renderTimeline(doc) {
    var years = doc.years || [];
    var en = isEn();
    if (!years.length) return '<p class="section-sub">' + (en ? 'V7 timeline data not found.' : 'Data linimasa V7 tidak ditemukan.') + '</p>';
    var activeYearObj = years.filter(function (y) { return y.year === state.selectedYear; })[0] || years[0];
    state.selectedYear = activeYearObj.year;

    var leftList = '<div class="timeline-years">' + years.map(function (y) {
      var act = y.year === activeYearObj.year ? ' active' : '';
      return '<button type="button" class="timeline-year-btn' + act + '" data-tl-year="' + y.year + '" data-tl-label="' + esc(y.label) + '">' +
        '<span>' + esc(y.label) + '</span>' +
        '<span class="mono">' + y.events.length + '</span>' +
      '</button>';
    }).join('') + '</div>';

    var rightEvents = '<div class="timeline-events-col">' +
      '<div class="section-head" style="margin-top:0;">' +
        '<div><h2>' + esc(activeYearObj.label) + '</h2><p class="section-sub">' +
          (en ? 'Source: Volume 7 Master Timeline · Click any Nxxx pill to open chapter card.' : 'Sumber: Volume 7 Linimasa Utama · Klik pill bab Nxxx untuk membuka kartu bab.') +
        '</p></div>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-open-bible-node="' + esc(activeYearObj.node) + '">' + (en ? 'Open in Story Bible' : 'Buka di Story Bible') + '</button>' +
      '</div>' +
      activeYearObj.events.map(function (ev) {
        return '<div class="timeline-event">' +
          (ev.date || ev.tag
            ? '<div class="timeline-event-head">' +
                (ev.tag ? '<span class="mono badge-chip">' + esc(ev.tag) + '</span>' : '') +
                (ev.date ? '<strong class="timeline-event-date">' + esc(ev.date) + '</strong>' : '') +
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

    var toggleFilterBtn = container.querySelector('#cards-toggle-filters');
    if (toggleFilterBtn) {
      toggleFilterBtn.addEventListener('click', function () {
        state.filtersExpanded = !state.filtersExpanded;
        renderCardsView();
      });
    }

    var resetFilterBtn = container.querySelector('#cards-reset-filters');
    if (resetFilterBtn) {
      resetFilterBtn.addEventListener('click', function () {
        state.arcFilter = 'all';
        state.yearFilter = 'all';
        state.statusFilter = 'all';
        state.query = '';
        renderCardsView();
      });
    }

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
    var en = isEn();
    var locale = en ? 'en-US' : 'id-ID';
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
          '<span class="field-box-label">' + (en ? 'Chapter Card Title' : 'Judul Kartu Bab') + '</span>' +
          '<input id="drawer-edit-title" class="input" value="' + esc(card.title) + '" />' +
        '</label>' + fieldsHtml;
      footer.innerHTML =
        '<div style="display:flex;gap:8px;">' +
          '<button type="button" class="btn btn-primary btn-sm" id="drawer-save-edit">' + (en ? 'Save Card to Bible' : 'Simpan Kartu ke Bible') + '</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="drawer-cancel-edit">' + (en ? 'Cancel' : 'Batal') + '</button>' +
        '</div>';
    } else {
      var statusSelect = '<select id="drawer-status-select" class="select">' +
        STATUS_LIST.map(function (st) {
          return '<option value="' + st.key + '"' + (meta.status === st.key ? ' selected' : '') + '>' + esc(en ? st.labelEn : st.label) + '</option>';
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
        '<div class="drawer-status-card">' +
          '<div><span class="section-sub">' + (en ? 'Writing Status' : 'Status Penulisan') + '</span><div class="mono" style="font-size:12px;">' + (meta.wordCount || 0).toLocaleString(locale) + ' / ' + card.target.min.toLocaleString(locale) + '–' + card.target.max.toLocaleString(locale) + ' ' + esc(tr('cards.wordsUnit', 'kata')) + '</div></div>' +
          statusSelect +
        '</div>' + boxes;

      footer.innerHTML =
        '<div style="display:flex;gap:8px;">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="drawer-start-edit">' + (en ? 'Edit Card' : 'Edit Kartu') + '</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="drawer-open-bible">' + (en ? 'View in V8' : 'Lihat di V8') + '</button>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="drawer-open-writer">' + (en ? 'Open in Writer →' : 'Buka di Ruang Tulis →') + '</button>';
    }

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
        await state.app.persistBible(en ? ('Card ' + card.id + ' saved.') : ('Kartu ' + card.id + ' disimpan.'));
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
