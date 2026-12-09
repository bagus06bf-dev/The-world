/*
 * THE WORLD STUDIO — AI Writing Agent Simulation Engine (Tahap 3 · DEMO OFFLINE)
 * 100% simulasi lokal deterministik berbasis kartu bab V8 & audit V9.
 * Tidak memanggil API AI eksternal/berbayar dan selalu menandai output sebagai SIMULASI.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./writer-engine.js'));
  } else {
    root.TWAiAgentSim = factory(root.TWWriterEngine);
  }
})(typeof self !== 'undefined' ? self : this, function (TWWriterEngine) {
  'use strict';

  var SIMULATION_NOTICE = 'MODE SIMULASI · DEMO OFFLINE (BUKAN AI PRODUKSI)';

  var ROLES = [
    {
      id: 'director',
      name: 'AI Director',
      shortName: 'Director',
      color: '#06B6D4',
      colorRgb: '6, 182, 212',
      tagline: 'Struktur adegan, ritme bab & bobot pengalaman sentral (V8 / V9.K.2)',
      quickActions: [
        { id: 'scene-beats', label: 'Rancang 3 Beat Adegan' },
        { id: 'pacing-check', label: 'Evaluasi Ritme & Target Kata' }
      ]
    },
    {
      id: 'guardian',
      name: 'Canon Guardian',
      shortName: 'Guardian',
      color: '#8B5CF6',
      colorRgb: '139, 92, 246',
      tagline: 'Validasi fakta V1–V7, tanggal linimasa & batas informasi POV (V9.K.1/K.3)',
      quickActions: [
        { id: 'canon-brief', label: 'Audit Fakta Kartu Bab' },
        { id: 'pov-guard', label: 'Cek Batas Informasi POV' }
      ]
    },
    {
      id: 'author',
      name: 'Author Agent',
      shortName: 'Author',
      color: '#10B981',
      colorRgb: '16, 185, 129',
      tagline: 'Simulasi draf pembuka/lanjutan konkret sesuai kartu bab & diksi V9',
      quickActions: [
        { id: 'draft-opening', label: 'Usulkan Paragraf Pembuka' },
        { id: 'expand-scene', label: 'Tambah Lanjutan Adegan Konkret' }
      ]
    },
    {
      id: 'editor',
      name: 'Editor Agent',
      shortName: 'Editor',
      color: '#F59E0B',
      colorRgb: '245, 158, 11',
      tagline: 'Penyuntingan diksi V9.M (bersihkan D-11/D-14/D-15 & rapikan kalimat)',
      quickActions: [
        { id: 'polish-diction', label: 'Bersihkan Diksi V9.M (Buat Diff)' },
        { id: 'tighten-prose', label: 'Padatkan Kalimat & Spasi' }
      ]
    },
    {
      id: 'auditor',
      name: 'Continuity Auditor',
      shortName: 'Auditor',
      color: '#F43F5E',
      colorRgb: '244, 63, 94',
      tagline: 'Audit sambungan N-1 → N → N+1 & kelengkapan 5 gerbang V9.K',
      quickActions: [
        { id: 'continuity-audit', label: 'Audit Sambungan N-1 → N+1' },
        { id: 'gate-checklist', label: 'Ringkas Status 5 Gerbang V9.K' }
      ]
    }
  ];

  var DEFAULT_CONTEXT_PILLS = [
    { id: 'chapter', label: 'Naskah Aktif', enabled: true },
    { id: 'card', label: 'Kartu Bab V8', enabled: true },
    { id: 'audit', label: 'Audit V9.M/K', enabled: true },
    { id: 'pins', label: 'Rujukan Pin', enabled: true },
    { id: 'continuity', label: 'Sambungan N-1', enabled: true }
  ];

  var SHEET_SNAPS = ['collapsed', 'half', 'expanded'];

  function getRole(roleId) {
    for (var i = 0; i < ROLES.length; i++) {
      if (ROLES[i].id === roleId) return ROLES[i];
    }
    return ROLES[0];
  }

  function nextSheetSnap(currentSnap, direction) {
    var idx = SHEET_SNAPS.indexOf(currentSnap);
    if (idx === -1) idx = 0;
    if (direction === 'up') return SHEET_SNAPS[Math.min(SHEET_SNAPS.length - 1, idx + 1)];
    if (direction === 'down') return SHEET_SNAPS[Math.max(0, idx - 1)];
    return SHEET_SNAPS[(idx + 1) % SHEET_SNAPS.length];
  }

  function cleanV9Diction(text) {
    var out = String(text || '');
    var replacements = [
      { re: /\bmenatap dengan tatapan\b/gi, rep: 'menatap' },
      { re: /\btersenyum dengan senyuman\b/gi, rep: 'tersenyum' },
      { re: /\bmelangkah dengan langkah\b/gi, rep: 'melangkah' },
      { re: /\bberkata dengan suara yang\b/gi, rep: 'berkata dengan nada' },
      { re: /\btertawa dengan tawa\b/gi, rep: 'tertawa' },
      { re: /\bsehubungan dengan hal tersebut,?\s*/gi, rep: '' },
      { re: /\bpada kesempatan kali ini,?\s*/gi, rep: '' },
      { re: /\bberkenaan dengan hal itu,?\s*/gi, rep: '' },
      { re: /\btatapan sarat makna\b/gi, rep: 'tatapan tajam yang bertahan dua detik terlalu lama' },
      { re: /\bkeheningan yang mencekam\b/gi, rep: 'hening hingga detak jam dinding terdengar jelas' },
      { re: /\baura yang menggetarkan\b/gi, rep: 'ketegangan yang membuat bahu orang-orang di ruangan menegang' }
    ];
    var count = 0;
    replacements.forEach(function (rule) {
      out = out.replace(rule.re, function () {
        count++;
        return rule.rep;
      });
    });
    /* Kapitalkan huruf pertama kalimat jika pembuka birokratis di awal baris/kalimat dihapus */
    out = out.replace(/(^|\n\n|[.!?]\s+)([a-z])/g, function (_, prefix, ch) {
      return prefix + ch.toUpperCase();
    });
    /* Rapikan spasi ganda tanpa mengubah struktur baris */
    var normalized = out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n');
    if (normalized !== out) count++;
    return { text: normalized, fixes: count };
  }

  function buildSimulatedDraftParagraph(ctx, mode) {
    var chId = ctx.chapterId || 'N001';
    var card = ctx.card || {};
    var fields = card.fields || {};
    var waktu = (ctx.chapter && ctx.chapter.timelineNote) || fields.waktu || 'pagi yang tenang';
    var tempat = fields.tempat || fields.lokasi || 'ruang utama adegan';
    var fokus = fields.fokus || fields.inti || 'peristiwa sentral bab ini';
    var title = (ctx.chapter && ctx.chapter.title) || card.title || chId;

    if (mode === 'expand') {
      return (
        '\n\n## Lanjutan Adegan — ' + title + '\n' +
        'Udara di sekitar ' + tempat + ' belum sepenuhnya bergeser sejak catatan waktu ' + waktu + '. ' +
        'Tidak ada penjelasan panjang yang diucapkan; hanya bunyi langkah pendek dan jeda sebelum keputusan diambil.\n\n' +
        '“Kita selesaikan satu hal dulu sebelum memikirkan sisanya,” ucapnya pelan, menahan pandangan tetap pada detail di depan mata—selaras dengan fokus ' + fokus.slice(0, 120) + '.'
      );
    }

    return (
      '## Pembuka — ' + title + '\n' +
      'Catatan ' + waktu + ' meninggalkan jejak yang masih terasa di ' + tempat + '. ' +
      'Semua benda berada tepat pada tempatnya, namun bobot adegan langsung mengarah pada satu pengalaman utama: ' + fokus.slice(0, 140) + '.\n\n' +
      '“Pastikan waktunya tepat. Jangan melompat ke informasi yang belum terjadi,” ujar suara di seberang meja, menjaga ritme adegan tetap membumi dan konkret.'
    );
  }

  function buildProposal(id, title, summary, beforeText, afterText) {
    var diff = TWWriterEngine
      ? TWWriterEngine.computeLineDiff(beforeText, afterText)
      : { chunks: [], addedLines: 0, removedLines: 0, unchangedLines: 0, deltaWords: 0, hasChanges: beforeText !== afterText };
    return {
      id: id,
      title: title,
      summary: summary,
      beforeText: beforeText,
      afterText: afterText,
      diff: diff,
      status: 'pending' // 'pending' | 'accepted' | 'rejected'
    };
  }

  function simulateAgentTurn(opts) {
    var cfg = opts || {};
    var role = getRole(cfg.roleId);
    var prompt = String(cfg.prompt || '').trim();
    var actionId = cfg.actionId || '';
    var ctx = cfg.context || {};
    var enabledContext = Array.isArray(cfg.enabledContext) ? cfg.enabledContext : ['chapter', 'card', 'audit', 'pins', 'continuity'];

    var chId = ctx.chapterId || 'N001';
    var card = ctx.card || { id: chId, title: chId, fields: {}, target: { min: 3000, max: 5000 } };
    var fields = card.fields || {};
    var ch = ctx.chapter || { title: card.title, content: '', handoverNote: '', authorNote: '' };
    var content = String(ch.content || '');
    var stats = ctx.stats || {
      words: TWWriterEngine ? TWWriterEngine.countWordsSimple(content) : 0,
      target: card.target || { min: 3000, max: 5000 }
    };
    var findings = Array.isArray(ctx.dictionFindings) ? ctx.dictionFindings : [];
    var gates = (ctx.meta && ctx.meta.gates) || {};
    var gateDefs = Array.isArray(ctx.gates) ? ctx.gates : [];
    var doneGates = gateDefs.filter(function (g) { return !!gates[g.key]; }).length;

    var usedLabels = DEFAULT_CONTEXT_PILLS
      .filter(function (p) { return enabledContext.indexOf(p.id) !== -1; })
      .map(function (p) { return p.id === 'chapter' ? (chId + ' (' + stats.words + ' kata)') : p.label; });

    var replyText = '';
    var proposal = null;
    var msgId = 'sim_' + Date.now() + '_' + Math.floor(Math.random() * 1000);

    if (role.id === 'director') {
      var remain = Math.max(0, stats.target.min - stats.words);
      if (actionId === 'scene-beats' || /beat|adegan|struktur/i.test(prompt)) {
        replyText =
          '[SIMULASI · AI Director] Rancangan 3 beat utama untuk ' + chId + ' (“' + (ch.title || card.title) + '”):\n' +
          '1. Pembuka Konkret (' + (fields.waktu || 'titik waktu kartu') + '): bangun orientasi ruang & jangkar sambungan dari bab sebelumnya.\n' +
          '2. Pengalaman Sentral: fokuskan 65% ruang kata pada inti bab (' + (fields.fokus || 'sesuai kartu V8') + ') tanpa memecah konflik.\n' +
          '3. Serah Terima Akhir: tutup dengan perubahan keadaan kecil yang langsung mengunci jangkar ke bab berikutnya.';
        var beatBlock = (content.trim() ? (content.trimEnd() + '\n\n') : '') +
          '## Adegan 1 — Pembuka & Orientasi\n\n* * *\n\n## Adegan 2 — Pengalaman Sentral\n\n* * *\n\n## Adegan 3 — Penutup & Serah Terima';
        proposal = buildProposal(
          'prop_' + msgId,
          'Sisipkan Kerangka 3 Beat Adegan (' + chId + ')',
          'Menambahkan penanda struktur 3 adegan (## Adegan) agar navigasi outline dan ritme bab terjaga.',
          content,
          beatBlock
        );
      } else {
        replyText =
          '[SIMULASI · AI Director] Evaluasi ritme ' + chId + ': naskah saat ini ' + stats.words.toLocaleString('id-ID') +
          ' kata terhadap target kartu ' + stats.target.min.toLocaleString('id-ID') + '–' + stats.target.max.toLocaleString('id-ID') + ' kata. ' +
          (remain > 0
            ? ('Masih dibutuhkan minimal ' + remain.toLocaleString('id-ID') + ' kata untuk memenuhi gerbang V9.K.2.')
            : 'Target minimal kata V9.K.2 telah terpenuhi — fokus pada ketajaman adegan dan pemangkasan redundansi.');
      }
    } else if (role.id === 'guardian') {
      var pinnedCount = Array.isArray(ctx.pinnedRefs) ? ctx.pinnedRefs.length : 0;
      replyText =
        '[SIMULASI · Canon Guardian] Pemeriksaan kanon untuk ' + chId + ':\n' +
        '• Penanda Waktu Kartu: ' + (fields.waktu || 'Belum terisi di kartu') + '\n' +
        '• Fokus Kanon: ' + (fields.fokus || 'Periksa tab Kartu Bab untuk detail penuh') + '\n' +
        '• Rujukan Tersemat Aktif: ' + pinnedCount + ' bagian Story Bible V1–V10.\n' +
        '• Pengingat V9.K.3 (POV Terbatas): pastikan tidak ada fakta dari tahun/bab sesudahnya bocor ke dialog atau pikiran tokoh pada tanggal adegan ini.';
    } else if (role.id === 'author') {
      var isExpand = actionId === 'expand-scene' || (content.trim().length > 0 && actionId !== 'draft-opening');
      var snippet = buildSimulatedDraftParagraph(ctx, isExpand ? 'expand' : 'opening');
      var nextText = isExpand
        ? (content.trimEnd() + snippet)
        : (content.trim() ? (snippet + '\n\n' + content) : snippet);
      replyText =
        '[SIMULASI · Author Agent] Disiapkan usulan ' + (isExpand ? 'lanjutan adegan' : 'paragraf pembuka') +
        ' untuk ' + chId + ' berdasarkan kartu bab V8 (mode simulasi offline). Tinjau pratinjau & diff di bawah sebelum menerima atau menolak.';
      proposal = buildProposal(
        'prop_' + msgId,
        (isExpand ? 'Usulan Lanjutan Adegan ' : 'Usulan Paragraf Pembuka ') + chId,
        'Draf simulasi konkret yang tetap menjaga format Markdown bab & kontrol penulis penuh.',
        content,
        nextText
      );
    } else if (role.id === 'editor') {
      var cleaned = cleanV9Diction(content);
      if (content.trim() && cleaned.text !== content) {
        replyText =
          '[SIMULASI · Editor Agent] Terdeteksi ' + cleaned.fixes + ' peluang pembersihan diksi V9.M (pleonasme D-14, pembuka birokratis D-11, klise D-15, atau spasi berlebih). Periksa diff perubahan di bawah.';
        proposal = buildProposal(
          'prop_' + msgId,
          'Revisi Kendali Diksi V9.M (' + cleaned.fixes + ' perbaikan)',
          'Menghapus frasa klise/pleonasme dan merapikan spasi tanpa mengubah substansi cerita.',
          content,
          cleaned.text
        );
      } else {
        replyText =
          '[SIMULASI · Editor Agent] ' + (content.trim()
            ? ('Naskah ' + chId + ' bersih dari pola klise/pleonasme D-11/D-14/D-15 dasar (' + findings.length + ' temuan audit aktif). Coba tulis atau tempel paragraf draf untuk menguji diff revisi otomatis.')
            : ('Kanvas ' + chId + ' masih kosong. Gunakan Author Agent atau ketik beberapa paragraf draf agar Editor Agent dapat menyusun usulan revisi & diff.'));
      }
    } else {
      /* Continuity Auditor */
      var handoverOut = (ch.handoverNote || '').trim();
      var prevHo = (ctx.prevHandover || '').trim();
      replyText =
        '[SIMULASI · Continuity Auditor] Ringkasan kesinambungan ' + chId + ':\n' +
        '• Sambungan N-1: ' + (prevHo ? prevHo.slice(0, 120) : 'Belum ada catatan serah terima dari bab sebelumnya.') + '\n' +
        '• Serah Terima ke N+1 (V8.E.3): ' + (handoverOut ? 'Terisi (' + handoverOut.slice(0, 100) + ')' : 'Belum diisi — disarankan mengisi kotak Kesinambungan ke N+1 di panel kiri.') + '\n' +
        '• Status 5 Gerbang Editorial V9.K: ' + doneGates + ' / ' + (gateDefs.length || 5) + ' terpenuhi.';
    }

    return {
      id: msgId,
      isSimulation: true,
      simulationNotice: SIMULATION_NOTICE,
      roleId: role.id,
      roleName: role.name,
      roleColor: role.color,
      userPrompt: prompt || (actionId ? ('Aksi Cepat: ' + actionId) : 'Analisis bab aktif'),
      text: replyText,
      usedContext: usedLabels,
      proposal: proposal,
      createdAt: new Date().toISOString()
    };
  }

  return {
    SIMULATION_NOTICE: SIMULATION_NOTICE,
    ROLES: ROLES,
    DEFAULT_CONTEXT_PILLS: DEFAULT_CONTEXT_PILLS,
    SHEET_SNAPS: SHEET_SNAPS,
    getRole: getRole,
    nextSheetSnap: nextSheetSnap,
    cleanV9Diction: cleanV9Diction,
    simulateAgentTurn: simulateAgentTurn
  };
});
