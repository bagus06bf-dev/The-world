/*
 * The World Studio — parser story bible (Markdown hasil ekspor Google Docs).
 * Bekerja di browser (window.TWParser) maupun Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TWParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ESC_RE = /\\([\\`*_{}\[\]()#+\-.!|=:~<>"'&$%@^,;?\/])/g;

  function unescapeMd(s) { return String(s || '').replace(ESC_RE, '$1'); }

  function slugify(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'bagian';
  }

  function countWords(s) {
    var m = String(s || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu);
    return m ? m.length : 0;
  }

  function splitRow(line) {
    var t = line.trim();
    if (t.charAt(0) === '|') t = t.slice(1);
    if (t.charAt(t.length - 1) === '|' && t.charAt(t.length - 2) !== '\\') t = t.slice(0, -1);
    return t.split(/(?<!\\)\|/).map(function (c) { return c.trim(); });
  }

  function isTableLine(line) { return /^\s*\|/.test(line); }
  function isSeparatorRow(line) { return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line); }

  /* Kode bagian: "C. Judul" → C ; "C.1 Judul" → C.1 ; "B.2.a.1 Judul" → B.2.a.1 */
  var CODE_RE = /^([A-Z])(?:\.(\d+(?:\.[a-z0-9]+)*)|\.)\s+/;
  var CARD_RE = /^N(\d{3})\s+[—–-]\s+(.+)$/;
  var VOL_RE = /^Volume\s+(\d+)\s*[—–-]?\s*(.*)$/;

  var AUDIT_RE = /^(TW-AUD-\d+|STATUS VOLUME|Sumber[: ]|Sumber Final Master|Catatan historis TW-AUD|Koreksi TW-AUD)/;

  var CARD_FIELDS = [
    { key: 'waktu', label: 'Waktu & ruang', re: /^Waktu dan ruang[:.]\s*/ },
    { key: 'worldbuilding', label: 'Rujukan kanon & worldbuilding', re: /^Rujukan (?:worldbuilding|kanon)[:.]\s*/i },
    { key: 'sumber', label: 'Rujukan & target', re: /^Rujukan[:.]\s*/ },
    { key: 'fokus', label: 'Fokus bab', re: /^Fokus bab[:.]\s*/ },
    { key: 'emosi', label: 'Emosi & tensi', re: /^Emosi dan tensi[:.]\s*/ },
    { key: 'jeda', label: 'Komedi / jeda', re: /^Komedi atau jeda[:.]\s*/ },
    { key: 'tokoh', label: 'Tokoh yang terlibat', re: /^Tokoh yang terlibat[:.]\s*/ },
    { key: 'dialog', label: 'Tokoh yang berdialog', re: /^Tokoh yang berdialog[:.]\s*/ },
    { key: 'porsi', label: 'Kedudukan & porsi tokoh', re: /^Kedudukan dan porsi tokoh[:.]\s*/ },
    { key: 'ending', label: 'Ending & sambungan', re: /^Ending dan sambungan[:.]\s*/ }
  ];
  var CARD_FIELD_ORDER = ['waktu', 'sumber', 'fokus', 'emosi', 'jeda', 'worldbuilding', 'tokoh', 'dialog', 'porsi', 'ending'];

  function parseTarget(text) {
    var m = /Target\s+([\d.]+)\s*[–-]\s*([\d.]+)\s*kata/i.exec(text || '');
    if (!m) return null;
    return { min: parseInt(m[1].replace(/\./g, ''), 10), max: parseInt(m[2].replace(/\./g, ''), 10) };
  }

  function parse(md) {
    var lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    var doc = {
      title: 'Story Bible', subtitle: '', intro: [],
      nodes: {}, roots: [], order: [], pages: [],
      cards: [], cardMap: {}, arcs: [], years: [],
      paragraphs: [], issues: [], stats: {}
    };
    var used = {};
    var stack = [];
    var current = null;
    var front = true;
    var titleSet = false;

    function uniqueId(base) {
      var id = base, i = 2;
      while (used[id]) { id = base + '-' + (i++); }
      used[id] = true;
      return id;
    }

    function volAncestor(parent) {
      var p = parent;
      while (p) { if (p.vol) return p; p = doc.nodes[p.parent]; }
      return null;
    }

    for (var li = 0; li < lines.length; li++) {
      var raw = lines[li].replace(/\s+$/, '');
      var hm = /^(#{1,6})\s*(.*)$/.exec(raw);
      if (hm && /^#{1,6}(\s|$)/.test(raw)) {
        var level = hm[1].length;
        var title = unescapeMd(hm[2].trim());

        if (front) {
          if (level === 1 && !titleSet) { doc.title = title; titleSet = true; current = null; continue; }
          if (level > 1 && titleSet && !doc.subtitle && title) { doc.subtitle = title; continue; }
          if (level === 1) front = false;
          else if (!titleSet) front = false;
          else continue;
        }

        while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
        var parent = stack.length ? stack[stack.length - 1] : null;

        var node = {
          id: '', level: level, title: title, code: null, vol: null,
          parent: parent ? parent.id : null, children: [], lines: [], line: li + 1,
          card: null, empty: !title
        };

        var vm = VOL_RE.exec(title), cm = CARD_RE.exec(title), km = CODE_RE.exec(title);
        var va = volAncestor(parent);
        if (level === 1 && vm) {
          node.vol = parseInt(vm[1], 10);
          node.id = uniqueId('v' + node.vol);
        } else if (cm) {
          node.card = 'N' + cm[1];
          node.id = uniqueId('n' + cm[1]);
        } else if (km) {
          node.code = km[1] + (km[2] ? '.' + km[2] : '');
          node.id = uniqueId((va ? va.id : slugify(parent ? parent.title : 'doc')) + '-' + node.code.toLowerCase().replace(/\./g, '-'));
        } else {
          node.id = uniqueId((va ? va.id + '-' : '') + slugify(title || 'kosong'));
        }
        node.volNum = node.vol || (va ? va.vol : null);

        doc.nodes[node.id] = node;
        doc.order.push(node.id);
        if (parent) parent.children.push(node.id); else doc.roots.push(node.id);
        stack.push(node);
        current = node;
        continue;
      }

      if (front || !current) { if (raw.trim()) doc.intro.push(raw); continue; }
      current.lines.push(raw);
    }

    /* ---- turunan: kata, paragraf, halaman ---- */
    var totalWords = 0;
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      var w = 0;
      n.lines.forEach(function (l) {
        if (!l.trim()) return;
        if (isTableLine(l)) {
          if (isSeparatorRow(l)) return;
          var cells = splitRow(l).map(unescapeMd).filter(Boolean);
          var text = cells.join(' · ');
          w += countWords(text);
          doc.paragraphs.push({ node: id, text: text });
        } else {
          var t = unescapeMd(l.trim());
          w += countWords(t);
          doc.paragraphs.push({ node: id, text: t });
        }
      });
      n.words = w;
      totalWords += w + countWords(n.title);
    });

    function deepWords(id) {
      var n = doc.nodes[id];
      if (n.totalWords != null) return n.totalWords;
      var s = n.words + countWords(n.title);
      n.children.forEach(function (c) { s += deepWords(c); });
      n.totalWords = s;
      return s;
    }
    doc.roots.forEach(deepWords);

    doc.roots.forEach(function (rid) {
      var r = doc.nodes[rid];
      doc.pages.push(rid);
      r.children.forEach(function (cid) { doc.pages.push(cid); });
    });
    doc.pageOf = function (id) {
      var n = doc.nodes[id];
      while (n && n.level > 2) n = doc.nodes[n.parent];
      return n ? n.id : null;
    };

    /* ---- kartu bab ---- */
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      if (!n.card) return;
      var fields = {}, extra = [];
      n.lines.forEach(function (l) {
        var t = unescapeMd(l.trim());
        if (!t) return;
        for (var i = 0; i < CARD_FIELDS.length; i++) {
          var f = CARD_FIELDS[i];
          if (f.re.test(t)) { fields[f.key] = t.replace(f.re, ''); return; }
        }
        extra.push(t);
      });
      var group = n.parent ? doc.nodes[n.parent] : null;
      var num = parseInt(n.card.slice(1), 10);
      var titleText = CARD_RE.exec(n.title)[2];
      var target = parseTarget(fields.sumber) || { min: 3000, max: 5000 };
      var ym = /(19|20)\d{2}/.exec(fields.waktu || '');
      var card = {
        id: n.card, num: num, title: titleText, node: n.id,
        group: group ? group.title : '', fields: fields, extra: extra,
        target: target, year: ym ? parseInt(ym[0], 10) : null, arc: null
      };
      if (!doc.cardMap[card.id]) { doc.cards.push(card); doc.cardMap[card.id] = card; }
      else { card.duplicate = true; doc.cards.push(card); }
    });
    doc.cards.sort(function (a, b) { return a.num - b.num; });

    /* ---- rangkaian (arc) dari V8.B ---- */
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      if (n.volNum !== 8 || n.level !== 3) return;
      var m = /^B\.(\d+)\s+N(\d{3})\s*[–-]\s*N(\d{3})\s*\|\s*([^:]+):\s*(.+)$/.exec(n.title);
      if (!m) return;
      doc.arcs.push({
        index: parseInt(m[1], 10), from: parseInt(m[2], 10), to: parseInt(m[3], 10),
        years: m[4].trim(), title: m[5].trim(), node: n.id,
        summary: n.lines.map(function (l) { return unescapeMd(l.trim()); }).filter(Boolean).join(' ')
      });
    });
    doc.arcs.sort(function (a, b) { return a.index - b.index; });
    doc.cards.forEach(function (c) {
      for (var i = 0; i < doc.arcs.length; i++) {
        if (c.num >= doc.arcs[i].from && c.num <= doc.arcs[i].to) { c.arc = doc.arcs[i].index; break; }
      }
      if (!c.year && c.arc) {
        var ym = /(\d{4})/.exec(doc.arcs[c.arc - 1].years);
        if (ym) c.year = parseInt(ym[1], 10);
      }
    });

    /* ---- linimasa dari V7 C–G ---- */
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      if (n.volNum !== 7 || n.level !== 3) return;
      var parent = doc.nodes[n.parent];
      if (!parent || !/Linimasa Utama/i.test(parent.title)) return;
      var ym = /Tahun\s+(\d{4})(.*)$/.exec(n.title);
      if (!ym) return;
      var events = [];
      n.lines.forEach(function (l) {
        var t = l.trim();
        if (!t) return;
        var plain = unescapeMd(t);
        var em = /^([^\[\]]{2,60}?)\s*\[([A-Z\/]+)\]\s*,?\s*/.exec(plain);
        events.push({ date: em ? em[1].replace(/[,;]\s*$/, '') : '', tag: em ? em[2] : '', raw: t });
      });
      doc.years.push({ year: parseInt(ym[1], 10), label: n.title.replace(/^[A-Z]\.\d+\s+/, ''), node: n.id, events: events });
    });

    /* ---- statistik ---- */
    var levels = {};
    doc.order.forEach(function (id) { var l = doc.nodes[id].level; levels[l] = (levels[l] || 0) + 1; });
    doc.stats = {
      words: totalWords,
      volumes: doc.roots.filter(function (r) { return doc.nodes[r].vol; }).length,
      sections: doc.order.length,
      levels: levels,
      cards: doc.cards.length,
      paragraphs: doc.paragraphs.length
    };

    doc.issues = analyze(doc);
    return doc;
  }

  /* ---------- Turunan, Serialisasi & Mutasi Struktur ---------- */
  function rebuildDerived(doc) {
    doc.pages = [];
    doc.cards = [];
    doc.cardMap = {};
    doc.arcs = [];
    doc.years = [];
    doc.paragraphs = [];

    var totalWords = 0;
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      n.empty = !String(n.title || '').trim();
      n.totalWords = null;
      var vm = VOL_RE.exec(n.title);
      var cm = CARD_RE.exec(n.title);
      var km = CODE_RE.exec(n.title);
      n.vol = (n.level === 1 && vm) ? parseInt(vm[1], 10) : null;
      n.card = cm ? ('N' + cm[1]) : null;
      n.code = (!cm && km) ? (km[1] + (km[2] ? '.' + km[2] : '')) : null;

      var w = 0;
      n.lines.forEach(function (l) {
        if (!l.trim()) return;
        if (isTableLine(l)) {
          if (isSeparatorRow(l)) return;
          var cells = splitRow(l).map(unescapeMd).filter(Boolean);
          var text = cells.join(' · ');
          w += countWords(text);
          doc.paragraphs.push({ node: id, text: text });
        } else {
          var t = unescapeMd(l.trim());
          w += countWords(t);
          doc.paragraphs.push({ node: id, text: t });
        }
      });
      n.words = w;
      totalWords += w + countWords(n.title);
    });

    /* Hitung volNum */
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      var p = n;
      var v = null;
      while (p) {
        if (p.vol) { v = p.vol; break; }
        p = p.parent ? doc.nodes[p.parent] : null;
      }
      n.volNum = v;
    });

    function deepWords(id) {
      var n = doc.nodes[id];
      if (n.totalWords != null) return n.totalWords;
      var s = n.words + countWords(n.title);
      n.children.forEach(function (c) { s += deepWords(c); });
      n.totalWords = s;
      return s;
    }
    doc.roots.forEach(deepWords);

    doc.roots.forEach(function (rid) {
      var r = doc.nodes[rid];
      doc.pages.push(rid);
      r.children.forEach(function (cid) { doc.pages.push(cid); });
    });
    doc.pageOf = function (id) {
      var n = doc.nodes[id];
      while (n && n.level > 2) n = doc.nodes[n.parent];
      return n ? n.id : null;
    };

    /* kartu bab */
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      if (!n.card) return;
      var fields = {}, extra = [];
      n.lines.forEach(function (l) {
        var t = unescapeMd(l.trim());
        if (!t) return;
        for (var i = 0; i < CARD_FIELDS.length; i++) {
          var f = CARD_FIELDS[i];
          if (f.re.test(t)) { fields[f.key] = t.replace(f.re, ''); return; }
        }
        extra.push(t);
      });
      var group = n.parent ? doc.nodes[n.parent] : null;
      var num = parseInt(n.card.slice(1), 10);
      var cm = CARD_RE.exec(n.title);
      var titleText = cm ? cm[2] : n.title;
      var target = parseTarget(fields.sumber) || { min: 3000, max: 5000 };
      var ym = /(19|20)\d{2}/.exec(fields.waktu || '');
      var card = {
        id: n.card, num: num, title: titleText, node: n.id,
        group: group ? group.title : '', fields: fields, extra: extra,
        target: target, year: ym ? parseInt(ym[0], 10) : null, arc: null
      };
      if (!doc.cardMap[card.id]) { doc.cards.push(card); doc.cardMap[card.id] = card; }
      else { card.duplicate = true; doc.cards.push(card); }
    });
    doc.cards.sort(function (a, b) { return a.num - b.num; });

    /* rangkaian (arc) dari V8.B */
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      if (n.volNum !== 8 || n.level !== 3) return;
      var m = /^B\.(\d+)\s+N(\d{3})\s*[–-]\s*N(\d{3})\s*\|\s*([^:]+):\s*(.+)$/.exec(n.title);
      if (!m) return;
      doc.arcs.push({
        index: parseInt(m[1], 10), from: parseInt(m[2], 10), to: parseInt(m[3], 10),
        years: m[4].trim(), title: m[5].trim(), node: n.id,
        summary: n.lines.map(function (l) { return unescapeMd(l.trim()); }).filter(Boolean).join(' ')
      });
    });
    doc.arcs.sort(function (a, b) { return a.index - b.index; });
    doc.cards.forEach(function (c) {
      for (var i = 0; i < doc.arcs.length; i++) {
        if (c.num >= doc.arcs[i].from && c.num <= doc.arcs[i].to) { c.arc = doc.arcs[i].index; break; }
      }
      if (!c.year && c.arc) {
        var ym = /(\d{4})/.exec(doc.arcs[c.arc - 1].years);
        if (ym) c.year = parseInt(ym[1], 10);
      }
    });

    /* linimasa dari V7 C–G */
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      if (n.volNum !== 7 || n.level !== 3) return;
      var parent = doc.nodes[n.parent];
      if (!parent || !/Linimasa Utama/i.test(parent.title)) return;
      var ym = /Tahun\s+(\d{4})(.*)$/.exec(n.title);
      if (!ym) return;
      var events = [];
      n.lines.forEach(function (l) {
        var t = l.trim();
        if (!t) return;
        var plain = unescapeMd(t);
        var em = /^([^\[\]]{2,60}?)\s*\[([A-Z\/]+)\]\s*,?\s*/.exec(plain);
        events.push({ date: em ? em[1].replace(/[,;]\s*$/, '') : '', tag: em ? em[2] : '', raw: t });
      });
      doc.years.push({ year: parseInt(ym[1], 10), label: n.title.replace(/^[A-Z]\.\d+\s+/, ''), node: n.id, events: events });
    });

    var levels = {};
    doc.order.forEach(function (id) { var l = doc.nodes[id].level; levels[l] = (levels[l] || 0) + 1; });
    doc.stats = {
      words: totalWords,
      volumes: doc.roots.filter(function (r) { return doc.nodes[r].vol; }).length,
      sections: doc.order.length,
      levels: levels,
      cards: doc.cards.length,
      paragraphs: doc.paragraphs.length
    };

    doc.issues = analyze(doc);
    return doc;
  }

  function reparentByLevel(doc) {
    doc.roots = [];
    var stack = [];
    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      if (!n) return;
      n.children = [];
      while (stack.length && stack[stack.length - 1].level >= n.level) stack.pop();
      var parent = stack.length ? stack[stack.length - 1] : null;
      n.parent = parent ? parent.id : null;
      if (parent) parent.children.push(id); else doc.roots.push(id);
      stack.push(n);
    });
    return rebuildDerived(doc);
  }

  function cleanGoogleDocsEscapes(line) {
    if (!line || isTableLine(line)) return line;
    return line
      .replace(/(\d)\\\./g, '$1.')
      .replace(/\\([=+:\-])/g, '$1')
      .replace(/\\\|/g, '|');
  }

  function serialize(doc, opts) {
    opts = opts || {};
    var out = [];
    if (doc.title) out.push('# ' + doc.title);
    if (doc.subtitle) { out.push(''); out.push('## ' + doc.subtitle); }
    if (doc.intro && doc.intro.length) {
      out.push('');
      doc.intro.forEach(function (l) {
        out.push(opts.cleanEscapes ? cleanGoogleDocsEscapes(l) : l);
      });
    }

    function walk(id) {
      var n = doc.nodes[id];
      if (!n) return;
      var hashes = '#'.repeat(Math.max(1, Math.min(6, n.level || 1)));
      out.push('');
      out.push(n.title ? (hashes + ' ' + n.title) : hashes);

      var body = n.lines ? n.lines.slice() : [];
      while (body.length && !body[0].trim()) body.shift();
      while (body.length && !body[body.length - 1].trim()) body.pop();
      if (body.length) {
        out.push('');
        var prevBlank = false;
        for (var i = 0; i < body.length; i++) {
          var line = opts.cleanEscapes ? cleanGoogleDocsEscapes(body[i]) : body[i];
          var blank = !line.trim();
          if (opts.compactBlanks && blank && prevBlank) continue;
          out.push(line);
          prevBlank = blank;
        }
      }
      n.children.forEach(walk);
    }

    doc.roots.forEach(walk);
    return out.join('\n') + '\n';
  }

  /* ---------- Rujukan silang ---------- */
  function resolveRef(doc, vol, letter, num) {
    var base = 'v' + vol + '-' + letter.toLowerCase();
    if (num && doc.nodes[base + '-' + num]) return base + '-' + num;
    if (doc.nodes[base]) return base;
    return null;
  }

  /* ---------- Pemeriksaan kesehatan dokumen ---------- */
  function analyze(doc) {
    var issues = [];
    function add(sev, type, node, msg, detail) {
      issues.push({ sev: sev, type: type, node: node, msg: msg, detail: detail || '' });
    }

    doc.order.forEach(function (id) {
      var n = doc.nodes[id];
      if (n.empty) add('error', 'heading-kosong', id, 'Heading kosong (tanpa teks)', 'Ubah menjadi Normal Text atau hapus.');
      if (n.title.length > 160 || (n.title.length > 125 && !n.code && !n.card)) {
        add('error', 'heading-panjang', id, 'Paragraf isi berformat heading (' + n.title.length + ' karakter)', n.title.slice(0, 140) + '…');
      }
      var parent = n.parent ? doc.nodes[n.parent] : null;
      if (parent && n.level > parent.level + 1) add('warn', 'lompat-level', id, 'Level heading melompat (H' + parent.level + ' → H' + n.level + ')', n.title);
      if (n.code && n.volNum) {
        var depth = n.code.split('.').length;
        var expected = depth + 1;
        if (n.level !== expected && n.level < 5) {
          add(n.level < expected ? 'info' : 'warn', 'hierarki-kode', id,
            'Kode “' + n.code + '” memakai H' + n.level + ', sebaiknya H' + Math.min(expected, 6), n.title);
        }
      }
      if (n.volNum === 5 && n.level === 3 && /^Lampiran\s+[A-Z]\b/i.test(n.title) && parent && parent.code === 'H') {
        add('info', 'hierarki-kode', id, 'Lampiran di bawah V5.H.1 memakai H3, sebaiknya H4', n.title);
      }
      if (!n.children.length && !n.lines.some(function (l) { return l.trim(); }) && !n.empty) {
        add('info', 'bagian-kosong', id, 'Bagian tanpa isi', n.title);
      }
      n.lines.forEach(function (l) {
        var t = unescapeMd(l.trim());
        if (!t || isTableLine(l)) return;
        if (t.length < 100 && /^[A-Z]\.(\d+(\.[a-z0-9]+)*)?\s+\S/.test(t) && !/[.;:]$/.test(t) && !/^[A-Z]\.\s?\d/.test(t.slice(0, 3) + ' ')) {
          add('warn', 'subjudul-tanpa-format', id, 'Subjudul belum berformat heading', t);
        }
        var re = /\bV(10|[1-9])\.([A-Z])(?:\.(\d+))?/g, m;
        while ((m = re.exec(t))) {
          if (!resolveRef(doc, m[1], m[2], m[3])) add('info', 'rujukan-putus', id, 'Rujukan silang tidak ditemukan: ' + m[0], t.slice(0, 160));
        }
      });
    });

    var seen = {};
    doc.cards.forEach(function (c) {
      if (c.duplicate) add('error', 'kartu-ganda', c.node, 'Kartu bab ganda: ' + c.id, c.title);
      seen[c.num] = true;
      var missing = CARD_FIELD_ORDER.filter(function (k) { return !c.fields[k]; });
      if (missing.length) {
        add('warn', 'kartu-tidak-lengkap', c.node, c.id + ' kurang ' + missing.length + ' bidang',
          'Bidang hilang: ' + missing.map(function (k) { return CARD_FIELDS.filter(function (f) { return f.key === k; })[0].label; }).join(', '));
      }
    });
    if (doc.cards.length) {
      var maxN = Math.max.apply(null, doc.cards.map(function (c) { return c.num; }));
      for (var i = 1; i <= maxN; i++) if (!seen[i]) add('error', 'kartu-hilang', null, 'Kartu bab hilang: N' + String(i).padStart(3, '0'), '');
    }
    return issues;
  }

  return {
    parse: parse,
    serialize: serialize,
    reparentByLevel: reparentByLevel,
    rebuildDerived: rebuildDerived,
    cleanGoogleDocsEscapes: cleanGoogleDocsEscapes,
    unescapeMd: unescapeMd,
    slugify: slugify,
    countWords: countWords,
    splitRow: splitRow,
    isTableLine: isTableLine,
    isSeparatorRow: isSeparatorRow,
    resolveRef: resolveRef,
    AUDIT_RE: AUDIT_RE,
    CARD_FIELDS: CARD_FIELDS,
    CARD_FIELD_ORDER: CARD_FIELD_ORDER
  };
});
