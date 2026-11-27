/*
 * The World Studio — Orkestrasi Utama, Dek Komando & Command Palette.
 */
(function () {
  'use strict';

  var VOLUME_DESCRIPTIONS = {
    1: 'Premis, kematian, Someone & 6 gift',
    2: 'Karakter, silsilah, Dilireba & sapaan',
    3: 'Tanjung Agung, Madrid, Manchester & stadion',
    4: 'Sagara, NIT, Sutasoma, Æther & ledger',
    5: 'Real Madrid, Man United & Timnas Indonesia',
    6: 'Pendidikan, IMO, Fields Medal & P = NP',
    7: 'Linimasa 2005–2026 & indeks 550 bab',
    8: '16 rangkaian & 550 kartu bab N001–N550',
    9: 'Pedoman gaya prosa, diksi & audit V9',
    10: 'Indeks tokoh, keputusan & direktori resmi'
  };

  var app = {
    doc: null,
    workspace: null,
    currentView: 'dashboard',
    cmdResults: [],
    cmdSelected: 0,
    cmdScope: 'all',
    loreNodeId: null,

    async init() {
      await TWStorage.detectMode();
      var ws = await TWStorage.loadWorkspace();
      this.workspace = ws;
      this.applyTheme(ws.settings && ws.settings.theme ? ws.settings.theme : 'dark');

      var md = await TWStorage.loadBible();
      this.doc = TWParser.parse(md);

      TWBibleView.init(this);
      TWCardsView.init(this);
      TWWriterView.init(this);

      this.bindGlobalUi();
      this.setSavePill(TWStorage.isDiskMode() ? 'disk' : 'local', TWStorage.isDiskMode() ? 'Tersimpan di Disk' : 'Penyimpanan Lokal');
      this.refreshProgressBadges();
      this.switchView('dashboard');
    },

    applyTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
    },

    setSavePill(mode, text) {
      var pill = document.getElementById('save-status-pill');
      var txt = document.getElementById('save-status-text');
      if (!pill || !txt) return;
      pill.classList.remove('saving', 'local');
      if (mode === 'saving') pill.classList.add('saving');
      else if (mode === 'local') pill.classList.add('local');
      txt.textContent = text;
    },

    toast(msg) {
      var box = document.getElementById('toast-container');
      if (!box) return;
      var el = document.createElement('div');
      el.className = 'toast';
      el.textContent = msg;
      box.appendChild(el);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3400);
    },

    async saveWorkspace() {
      await TWStorage.saveWorkspace(this.workspace);
      this.refreshProgressBadges();
    },

    async persistBible(msg, serializeOpts) {
      this.setSavePill('saving', 'Menyimpan bible…');
      var md = TWParser.serialize(this.doc, serializeOpts || {});
      await TWStorage.saveBible(md);
      this.refreshProgressBadges();
      this.setSavePill(TWStorage.isDiskMode() ? 'disk' : 'local', TWStorage.isDiskMode() ? 'Tersimpan di Disk' : 'Penyimpanan Lokal');
      if (msg) this.toast(msg);
    },

    async replaceBibleMarkdown(md, msg) {
      this.setSavePill('saving', 'Memperbarui…');
      this.doc = TWParser.parse(md);
      TWBibleView.invalidateCache();
      await TWStorage.saveBible(md);
      this.refreshProgressBadges();
      this.setSavePill(TWStorage.isDiskMode() ? 'disk' : 'local', TWStorage.isDiskMode() ? 'Tersimpan di Disk' : 'Penyimpanan Lokal');
      if (msg) this.toast(msg);
      this.renderCurrentView();
    },

    refreshProgressBadges() {
      var doc = this.doc;
      if (!doc) return;
      var badgeIss = document.getElementById('badge-issues');
      if (badgeIss) badgeIss.textContent = String((doc.issues || []).length);
      var badgeCards = document.getElementById('badge-cards');
      if (badgeCards) badgeCards.textContent = String(doc.cards.length);
      var badgeCh = document.getElementById('badge-active-ch');
      if (badgeCh) badgeCh.textContent = this.workspace.lastChapter || 'N001';

      var meta = this.workspace.chapterMeta || {};
      var done = 0;
      Object.keys(meta).forEach(function (k) {
        if (meta[k] && (meta[k].status === 'draf' || meta[k].status === 'revisi' || meta[k].status === 'lulus')) done++;
      });
      var total = doc.cards.length || 550;
      var pct = Math.min(100, Math.round((done / total) * 100));
      var rpText = document.getElementById('rail-progress-text');
      var rpBar = document.getElementById('rail-progress-bar');
      if (rpText) rpText.textContent = done + ' / ' + total;
      if (rpBar) rpBar.style.width = pct + '%';
    },

    pushRecentChapter(id) {
      var list = this.workspace.recentChapters || [];
      list = [id].concat(list.filter(function (x) { return x !== id; })).slice(0, 8);
      this.workspace.recentChapters = list;
    },

    setChapterStatus(id, status) {
      if (!this.workspace.chapterMeta) this.workspace.chapterMeta = {};
      var cur = this.workspace.chapterMeta[id] || { wordCount: 0, gates: {} };
      cur.status = status;
      cur.updatedAt = new Date().toISOString();
      this.workspace.chapterMeta[id] = cur;
      this.saveWorkspace();
      this.toast('Status ' + id + ' → ' + TWCardsView.getStatusInfo(status).label);
    },

    togglePin(nodeId) {
      if (!this.workspace.pinnedRefs) this.workspace.pinnedRefs = [];
      var idx = this.workspace.pinnedRefs.indexOf(nodeId);
      if (idx === -1) {
        this.workspace.pinnedRefs.push(nodeId);
        this.toast('Bagian disematkan ke Ruang Tulis.');
      } else {
        this.workspace.pinnedRefs.splice(idx, 1);
        this.toast('Sematkan bagian dilepas.');
      }
      this.saveWorkspace();
    },

    switchView(viewName) {
      this.currentView = viewName;
      document.querySelectorAll('.nav-item').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-view') === viewName);
      });
      document.querySelectorAll('.view').forEach(function (v) {
        v.classList.toggle('active', v.id === 'view-' + viewName);
      });
      if (viewName !== 'writer') {
        var shell = document.getElementById('app-shell');
        if (shell) shell.classList.remove('zen-mode');
      }
      this.renderCurrentView();
    },

    renderCurrentView() {
      if (this.currentView === 'dashboard') this.renderDashboard();
      else if (this.currentView === 'bible') TWBibleView.renderBible();
      else if (this.currentView === 'audit') TWBibleView.renderAudit();
      else if (this.currentView === 'cards') TWCardsView.render();
      else if (this.currentView === 'writer') TWWriterView.render();
    },

    openBibleNode(nodeId) {
      this.switchView('bible');
      TWBibleView.selectNode(nodeId);
    },

    openInWriter(cardId) {
      this.switchView('writer');
      TWWriterView.openChapter(cardId);
    },

    openCardDrawer(cardId) {
      TWCardsView.openDrawer(cardId);
    },

    openLoreModal(nodeId) {
      var node = this.doc.nodes[nodeId];
      if (!node) return;
      this.loreNodeId = nodeId;
      document.getElementById('lore-ref-badge').textContent = (node.volNum ? 'Volume ' + node.volNum : 'Kanon') + (node.code ? ' · ' + node.code : '');
      document.getElementById('lore-title').textContent = node.title;
      var bodyHtml = TWBibleView.renderLinesHtml(node.lines, this.doc, true);
      if (!bodyHtml && node.children.length) {
        bodyHtml = node.children.slice(0, 12).map(function (cid) {
          var cn = this.doc.nodes[cid];
          return '<h4 style="margin:12px 0 6px;color:var(--accent-cyan);">' + TWBibleView.esc(cn.title) + '</h4>' +
            TWBibleView.renderLinesHtml(cn.lines, this.doc, true);
        }.bind(this)).join('');
      }
      document.getElementById('lore-body').innerHTML = bodyHtml || '<p class="section-sub">(Bagian ini tidak memiliki teks langsung.)</p>';
      var isPinned = (this.workspace.pinnedRefs || []).indexOf(nodeId) !== -1;
      document.getElementById('lore-pin-btn').textContent = isPinned ? '★ Tersemat' : 'Pin ke Ruang Tulis';
      document.getElementById('lore-modal').classList.remove('hidden');
    },

    /* ==================================================================
       DEK KOMANDO (DASHBOARD)
       ================================================================== */
    renderDashboard() {
      var container = document.getElementById('view-dashboard');
      var doc = this.doc;
      var meta = this.workspace.chapterMeta || {};
      var totalDraftWords = 0;
      var doneCount = 0;
      Object.keys(meta).forEach(function (k) {
        if (!meta[k]) return;
        totalDraftWords += (meta[k].wordCount || 0);
        if (meta[k].status === 'draf' || meta[k].status === 'revisi' || meta[k].status === 'lulus') doneCount++;
      });

      var issues = doc.issues || [];
      var errs = issues.filter(function (i) { return i.sev === 'error'; }).length;
      var warns = issues.filter(function (i) { return i.sev === 'warn'; }).length;
      var infos = issues.filter(function (i) { return i.sev === 'info'; }).length;
      var health = Math.max(0, Math.round(100 - (errs * 5 + warns * 1.5 + infos * 0.25)));

      var lastChId = this.workspace.lastChapter || 'N001';
      var lastCard = doc.cardMap[lastChId] || doc.cards[0];

      var volCards = doc.roots.map(function (rid) {
        var r = doc.nodes[rid];
        var vNum = r.vol;
        var badge = vNum ? ('VOLUME ' + vNum) : 'KENDALI';
        var desc = vNum ? (VOLUME_DESCRIPTIONS[vNum] || '') : 'Aturan sumber, gerbang kerja & pengesahan';
        return '<button type="button" class="volume-card" data-dash-vol="' + TWBibleView.esc(rid) + '">' +
          '<div class="volume-top"><span class="volume-code">' + badge + '</span><span class="mono section-sub">' + r.children.length + ' bagian</span></div>' +
          '<div class="volume-title">' + TWBibleView.esc(r.title.replace(/^Volume \d+\s*[—–-]\s*/, '')) + '</div>' +
          '<div class="volume-owner">' + TWBibleView.esc(desc) + '</div>' +
          '<div class="volume-foot"><span>Total kata</span><strong class="mono">' + (r.totalWords || 0).toLocaleString('id-ID') + '</strong></div>' +
        '</button>';
      }).join('');

      var arcCards = doc.arcs.map(function (a) {
        var countTotal = (a.to - a.from) + 1;
        var countDone = 0;
        for (var n = a.from; n <= a.to; n++) {
          var cid = 'N' + String(n).padStart(3, '0');
          if (meta[cid] && (meta[cid].status === 'draf' || meta[cid].status === 'revisi' || meta[cid].status === 'lulus')) countDone++;
        }
        var pct = Math.round((countDone / countTotal) * 100);
        return '<div class="arc-card" data-dash-arc="' + a.index + '">' +
          '<div class="arc-head">' +
            '<span class="mono badge-chip">Rangkaian B.' + a.index + '</span>' +
            '<span class="arc-range">N' + String(a.from).padStart(3, '0') + '–N' + String(a.to).padStart(3, '0') + ' · ' + TWBibleView.esc(a.years) + '</span>' +
          '</div>' +
          '<div class="arc-title">' + TWBibleView.esc(a.title) + '</div>' +
          '<div class="progress-track" style="height:5px;"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
          '<div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-muted);">' +
            '<span>' + countTotal + ' bab</span><span class="mono">' + countDone + '/' + countTotal + ' ditulis</span>' +
          '</div>' +
        '</div>';
      }).join('');

      container.innerHTML =
        '<div class="view-scroll">' +
          '<div class="hero-banner">' +
            '<div>' +
              '<h1>' + TWBibleView.esc(doc.title) + '</h1>' +
              '<p class="hero-sub">' + TWBibleView.esc(doc.subtitle) + ' — Pusat kendali struktur kanon 10 volume, perapian hirarki, registri 550 kartu bab, dan ruang penulisan novel berstandar editorial V9.</p>' +
            '</div>' +
            '<div class="hero-actions">' +
              (lastCard ? '<button type="button" class="btn btn-primary" id="dash-resume-writer">Lanjutkan Tulis ' + lastCard.id + ' →</button>' : '') +
              '<button type="button" class="btn btn-ghost" id="dash-open-audit">Periksa Audit Struktur (' + issues.length + ')</button>' +
              '<button type="button" class="btn btn-ghost" id="dash-open-bible">Jelajahi Story Bible</button>' +
            '</div>' +
          '</div>' +

          '<div class="stats-grid">' +
            '<div class="stat-card"><span class="stat-label">Total Kata Story Bible</span><span class="stat-value" style="color:var(--accent-cyan);">' + doc.stats.words.toLocaleString('id-ID') + '</span><span class="stat-sub">' + doc.stats.sections.toLocaleString('id-ID') + ' bagian terstruktur (H1–H4)</span></div>' +
            '<div class="stat-card"><span class="stat-label">Kesehatan Struktur</span><span class="stat-value" style="color:var(--accent-emerald);">' + health + '%</span><span class="stat-sub">' + errs + ' kritis · ' + warns + ' peringatan · ' + infos + ' info</span></div>' +
            '<div class="stat-card"><span class="stat-label">Registri Kartu Bab</span><span class="stat-value" style="color:var(--accent-gold);">' + doc.cards.length + '</span><span class="stat-sub">' + doneCount + ' bab dalam progres draf / selesai</span></div>' +
            '<div class="stat-card"><span class="stat-label">Total Kata Naskah</span><span class="stat-value" style="color:var(--accent-violet);">' + totalDraftWords.toLocaleString('id-ID') + '</span><span class="stat-sub">Sasaran 3.000–5.000 kata per bab (V9.A.4)</span></div>' +
          '</div>' +

          '<div class="section-head"><div><h2>10 Volume Kanon &amp; Kendali Sumber</h2><p class="section-sub">Klik kartu volume untuk membuka pembaca dan penyunting Story Bible.</p></div></div>' +
          '<div class="volumes-grid">' + volCards + '</div>' +

          '<div class="section-head"><div><h2>16 Rangkaian Utama (V8.B)</h2><p class="section-sub">Klik rangkaian untuk menyaring kartu bab N001–N550 pada rentang tersebut.</p></div></div>' +
          '<div class="arcs-grid">' + arcCards + '</div>' +
        '</div>';

      var btnRes = container.querySelector('#dash-resume-writer');
      if (btnRes && lastCard) btnRes.addEventListener('click', function () { app.openInWriter(lastCard.id); });
      var btnAud = container.querySelector('#dash-open-audit');
      if (btnAud) btnAud.addEventListener('click', function () { app.switchView('audit'); });
      var btnBib = container.querySelector('#dash-open-bible');
      if (btnBib) btnBib.addEventListener('click', function () { app.switchView('bible'); });

      container.querySelectorAll('[data-dash-vol]').forEach(function (el) {
        el.addEventListener('click', function () { app.openBibleNode(el.getAttribute('data-dash-vol')); });
      });
      container.querySelectorAll('[data-dash-arc]').forEach(function (el) {
        el.addEventListener('click', function () {
          TWCardsView.setArcFilter(el.getAttribute('data-dash-arc'));
          app.switchView('cards');
        });
      });
    },

    /* ==================================================================
       COMMAND PALETTE (CTRL+K)
       ================================================================== */
    openCmdPalette() {
      document.getElementById('cmd-modal').classList.remove('hidden');
      var inp = document.getElementById('cmd-input');
      inp.value = '';
      inp.focus();
      this.runCmdSearch('');
    },

    closeCmdPalette() {
      document.getElementById('cmd-modal').classList.add('hidden');
    },

    runCmdSearch(query) {
      var q = String(query || '').trim().toLowerCase();
      var doc = this.doc;
      var results = [];

      if (!q) {
        doc.cards.slice(0, 8).forEach(function (c) {
          results.push({ kind: 'Kartu Bab', badge: c.id, title: c.title, sub: c.fields.waktu || c.group, action: function () { app.openCardDrawer(c.id); } });
        });
        doc.roots.slice(1, 6).forEach(function (rid) {
          var r = doc.nodes[rid];
          results.push({ kind: 'Volume', badge: 'V' + r.vol, title: r.title, sub: r.children.length + ' bagian', action: function () { app.openBibleNode(rid); } });
        });
      } else {
        if (this.cmdScope === 'all' || this.cmdScope === 'cards') {
          for (var i = 0; i < doc.cards.length && results.length < 30; i++) {
            var c = doc.cards[i];
            if (c.id.toLowerCase().indexOf(q) !== -1 || c.title.toLowerCase().indexOf(q) !== -1 || (c.fields.fokus || '').toLowerCase().indexOf(q) !== -1) {
              (function (card) {
                results.push({ kind: 'Kartu Bab', badge: card.id, title: card.title, sub: (card.fields.fokus || '').slice(0, 90), action: function () { app.openCardDrawer(card.id); } });
              })(c);
            }
          }
        }
        if (this.cmdScope === 'all' || this.cmdScope === 'sections') {
          for (var j = 0; j < doc.order.length && results.length < 45; j++) {
            var nid = doc.order[j];
            var n = doc.nodes[nid];
            if (n.card) continue;
            if ((n.title || '').toLowerCase().indexOf(q) !== -1 || (n.volNum && ('v' + n.volNum + '.' + (n.code || '')).toLowerCase().indexOf(q) !== -1)) {
              (function (node) {
                results.push({ kind: 'Bagian', badge: node.volNum ? ('V' + node.volNum + (node.code ? '.' + node.code : '')) : 'Dok', title: node.title, sub: 'H' + node.level + ' · ' + node.words + ' kata', action: function () { app.openBibleNode(node.id); } });
              })(n);
            }
          }
        }
        if (this.cmdScope === 'all' || this.cmdScope === 'content') {
          for (var k = 0; k < doc.paragraphs.length && results.length < 60; k++) {
            var p = doc.paragraphs[k];
            if (p.text.toLowerCase().indexOf(q) !== -1) {
              var pn = doc.nodes[p.node];
              (function (node, txt) {
                results.push({ kind: 'Paragraf', badge: node.volNum ? ('V' + node.volNum) : 'Kanon', title: node.title, sub: txt.slice(0, 110) + '…', action: function () { app.openBibleNode(node.id); } });
              })(pn, p.text);
            }
          }
        }
      }

      this.cmdResults = results;
      this.cmdSelected = 0;
      this.renderCmdResults();
    },

    renderCmdResults() {
      var box = document.getElementById('cmd-results');
      if (!this.cmdResults.length) {
        box.innerHTML = '<p class="section-sub" style="padding:18px;text-align:center;">Tidak ada hasil yang cocok.</p>';
        return;
      }
      box.innerHTML = this.cmdResults.map(function (r, idx) {
        return '<div class="cmd-item' + (idx === app.cmdSelected ? ' selected' : '') + '" data-cmd-idx="' + idx + '">' +
          '<div style="min-width:0;">' +
            '<div style="font-weight:600;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + TWBibleView.esc(r.title) + '</div>' +
            '<div class="section-sub" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + TWBibleView.esc(r.sub) + '</div>' +
          '</div>' +
          '<span class="mono badge-chip">' + TWBibleView.esc(r.badge) + '</span>' +
        '</div>';
      }).join('');
    },

    bindGlobalUi() {
      document.querySelectorAll('.nav-item').forEach(function (btn) {
        btn.addEventListener('click', function () { app.switchView(btn.getAttribute('data-view')); });
      });

      document.getElementById('brand-home').addEventListener('click', function () { app.switchView('dashboard'); });

      document.getElementById('btn-toggle-rail').addEventListener('click', function () {
        document.getElementById('app-shell').classList.toggle('rail-collapsed');
      });

      document.getElementById('btn-toggle-theme').addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        app.applyTheme(next);
        app.workspace.settings.theme = next;
        app.saveWorkspace();
      });

      document.getElementById('btn-export-md').addEventListener('click', function () {
        var md = TWParser.serialize(app.doc);
        TWStorage.downloadFile('The-World-Story-Bible-v1.18.md', md, 'text/markdown;charset=utf-8');
        app.toast('Berkas Story Bible (.md) diunduh.');
      });

      var fileImp = document.getElementById('file-import-md');
      document.getElementById('btn-import-md').addEventListener('click', function () { fileImp.click(); });
      fileImp.addEventListener('change', async function () {
        var f = fileImp.files && fileImp.files[0];
        if (!f) return;
        var text = await TWStorage.readUploadedFile(f);
        if (text.trim().length < 50) { app.toast('Berkas terlalu pendek atau kosong.'); return; }
        await app.replaceBibleMarkdown(text, 'Story Bible diperbarui dari “' + f.name + '”.');
        fileImp.value = '';
      });

      /* Command Palette */
      document.getElementById('btn-open-cmd').addEventListener('click', function () { app.openCmdPalette(); });
      document.getElementById('cmd-close').addEventListener('click', function () { app.closeCmdPalette(); });
      document.getElementById('cmd-modal').addEventListener('click', function (e) {
        if (e.target.id === 'cmd-modal') app.closeCmdPalette();
      });

      var cmdInp = document.getElementById('cmd-input');
      cmdInp.addEventListener('input', function () { app.runCmdSearch(cmdInp.value); });
      cmdInp.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          app.cmdSelected = Math.min(app.cmdResults.length - 1, app.cmdSelected + 1);
          app.renderCmdResults();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          app.cmdSelected = Math.max(0, app.cmdSelected - 1);
          app.renderCmdResults();
        } else if (e.key === 'Enter' && app.cmdResults[app.cmdSelected]) {
          e.preventDefault();
          var act = app.cmdResults[app.cmdSelected].action;
          app.closeCmdPalette();
          act();
        }
      });

      document.getElementById('cmd-filters').addEventListener('click', function (e) {
        var ch = e.target.closest('[data-scope]');
        if (!ch) return;
        app.cmdScope = ch.getAttribute('data-scope');
        document.querySelectorAll('#cmd-filters .chip').forEach(function (c) { c.classList.toggle('active', c === ch); });
        app.runCmdSearch(cmdInp.value);
      });

      document.getElementById('cmd-results').addEventListener('click', function (e) {
        var row = e.target.closest('[data-cmd-idx]');
        if (!row) return;
        var item = app.cmdResults[parseInt(row.getAttribute('data-cmd-idx'), 10)];
        if (item) { app.closeCmdPalette(); item.action(); }
      });

      /* Quick Lore Modal */
      document.getElementById('lore-close').addEventListener('click', function () {
        document.getElementById('lore-modal').classList.add('hidden');
      });
      document.getElementById('lore-modal').addEventListener('click', function (e) {
        if (e.target.id === 'lore-modal') document.getElementById('lore-modal').classList.add('hidden');
      });
      document.getElementById('lore-open-bible').addEventListener('click', function () {
        var nid = app.loreNodeId;
        document.getElementById('lore-modal').classList.add('hidden');
        if (nid) app.openBibleNode(nid);
      });
      document.getElementById('lore-pin-btn').addEventListener('click', function () {
        if (!app.loreNodeId) return;
        app.togglePin(app.loreNodeId);
        var isPinned = (app.workspace.pinnedRefs || []).indexOf(app.loreNodeId) !== -1;
        document.getElementById('lore-pin-btn').textContent = isPinned ? '★ Tersemat' : 'Pin ke Ruang Tulis';
      });
      document.getElementById('lore-body').addEventListener('click', function (e) {
        var refNode = e.target.closest('.ref-pill[data-node]');
        if (refNode) { app.openLoreModal(refNode.getAttribute('data-node')); return; }
        var refCard = e.target.closest('.ref-pill[data-card]');
        if (refCard) {
          document.getElementById('lore-modal').classList.add('hidden');
          app.openCardDrawer(refCard.getAttribute('data-card'));
        }
      });

      /* Global Ctrl+K & Esc */
      document.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          app.openCmdPalette();
        } else if (e.key === 'Escape') {
          app.closeCmdPalette();
          TWCardsView.closeDrawer();
          document.getElementById('lore-modal').classList.add('hidden');
        }
      });
    }
  };

  window.TWApp = app;
  window.addEventListener('DOMContentLoaded', function () {
    app.init().catch(function (err) {
      console.error(err);
      alert('Gagal memuat studio: ' + err.message);
    });
  });
})();
