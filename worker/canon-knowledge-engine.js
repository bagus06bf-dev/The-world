/*
 * THE WORLD STUDIO — Phase 4: Canon Knowledge Engine (TW-UI-AI-001)
 * Pusat pengambilan, resolusi, validasi, dan penganggaran konteks kanon untuk seluruh AI Agent.
 * Menggunakan sumber data internal yang sama dengan 10 MCP tools existing (TW_KV / Story Bible + Chapters + Workspace)
 * tanpa membuat database kanon duplikat.
 */

import TWParser from '../js/parser.js';

export const EDITORIAL_GATES = [
  { key: 'k1', code: 'V9.K.1', title: 'Kebenaran Dunia & Tanggal Kanon', desc: 'Fakta, usia, skor, dan tanggal sesuai pemilik fakta V1–V7.' },
  { key: 'k2', code: 'V9.K.2', title: 'Bobot Satu Pengalaman Utama (≥ 3.000 kata)', desc: 'Satu peristiwa sentral jelas dan memenuhi batas minimal 3.000 kata.' },
  { key: 'k3', code: 'V9.K.3', title: 'Disiplin POV Terbatas & Batas Informasi', desc: 'Tokoh hanya mengetahui hal yang dialami/diterima pada tanggal adegan.' },
  { key: 'k4', code: 'V9.K.4', title: 'Mutu Bahasa & Kendali Diksi D-01–D-28', desc: 'Bebas klise/pleonasme berlebih, dialog alami, dan sapaan tepat.' },
  { key: 'k5', code: 'V9.K.5', title: 'Serah Terima & Kesinambungan Antarbab', desc: 'Menyambung ending N-1 dan meninggalkan jangkar jelas untuk N+1.' }
];

export const DEMO_MOCK_FLKR_V1H_TEXT = [
  '### H. Framework Logika & Konsistensi Realitas (FLKR — Fixture Uji v1.19-Mock)',
  '[CATATAN: Ini adalah fixture uji lokal non-produksi untuk pengujian workflow Demo Mode tanpa mengubah data/bible.md maupun TW_KV produksi.]',
  '1. Pasal FLKR-01 (Batas Pengetahuan): Tokoh hanya mengetahui kejadian hingga tanggal adegan aktif dan memori regresi kehidupan pertama sesuai V1.G.',
  '2. Pasal FLKR-02 (Kausalitas & Efek Kupu-Kupu): Setiap intervensi dini harus meninggalkan jejak logis pada lini masa V7 tanpa kontradiksi pemilik fakta V1–V6.',
  '3. Pasal FLKR-03 (Enam Permintaan & Batas Fisik): Penggunaan 6 gift tetap tunduk pada batas energi, pemulihan biologis, dan kerahasiaan mutlak V1.D–V1.E.',
  '4. Pasal FLKR-04 (Disiplin POV Terbatas): Narasi tidak boleh membocorkan pikiran tokoh lain atau hasil masa depan di luar akses informasi adegan.'
].join('\n');

/* ---------- Utilitas Hash & Estimasi Token ---------- */

export function computeStableHash(input) {
  const str = String(input || '');
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

export function computeDraftRevisionId(chapter) {
  const ch = chapter && typeof chapter === 'object' ? chapter : {};
  const payload = [
    ch.id || '',
    ch.updatedAt || '',
    ch.title || '',
    ch.timelineNote || '',
    ch.content || '',
    ch.handoverNote || ''
  ].join('\u001f');
  return 'rev_' + computeStableHash(payload);
}

export function estimateTokens(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  // Pendekatan konservatif bahasa Indonesia + Markdown (~3.6 karakter per token)
  return Math.max(1, Math.ceil(s.length / 3.6));
}

export function normalizeChapterId(raw) {
  const s = String(raw || '').trim().toUpperCase();
  const m = /^N?(\d{1,3})$/.exec(s);
  if (!m) return null;
  const num = parseInt(m[1], 10);
  if (num < 1 || num > 999) return null;
  return 'N' + String(num).padStart(3, '0');
}

export function renderNodeCompact(doc, nodeId, { maxChars = 4200, hideAuditLogs = true, skipCardChildren = true } = {}) {
  const out = [];
  function walk(id) {
    const n = doc && doc.nodes ? doc.nodes[id] : null;
    if (!n) return;
    if (skipCardChildren && n.card && id !== nodeId) return;
    const hashes = '#'.repeat(Math.max(1, Math.min(6, n.level || 2)));
    out.push(`${hashes} ${n.title}`);
    for (const rawLine of n.lines || []) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      const plain = TWParser.unescapeMd(trimmed);
      if (hideAuditLogs && TWParser.AUDIT_RE.test(plain)) continue;
      out.push(plain);
    }
    for (const cid of n.children || []) {
      if (out.join('\n').length >= maxChars) break;
      walk(cid);
    }
  }
  walk(nodeId);
  const full = out.join('\n').trim();
  if (full.length <= maxChars) return { text: full, truncated: false, fullChars: full.length };
  return {
    text: full.slice(0, maxChars).trimEnd() + '\n[…diringkas pada batas karakter bagian…]',
    truncated: true,
    fullChars: full.length
  };
}

/* ---------- 1. Canon Version Validator ---------- */

export function validateCanonVersion(doc, { sourceKind = 'local_fixture', expectedCanonVersion = null, expectedCanonRevisionId = null, rawMarkdown = '' } = {}) {
  if (!doc || typeof doc !== 'object') {
    return {
      ok: false,
      code: 'CANON_UNAVAILABLE',
      canonVersion: null,
      canonRevisionId: null,
      checkpointCode: null,
      sourceKind,
      isProductionLatest: false,
      reconciliationRequired: true,
      reconciliationNote: 'Story Bible belum dimuat dari penyimpanan aktif.',
      mismatchReason: 'Story Bible tidak tersedia.'
    };
  }

  const subtitle = String(doc.subtitle || '').trim();
  const introText = Array.isArray(doc.intro) ? doc.intro.join('\n') : '';
  let kendaliText = '';
  if (Array.isArray(doc.roots) && doc.roots.length && doc.nodes) {
    const firstRoot = doc.nodes[doc.roots[0]];
    if (firstRoot && !firstRoot.vol) {
      const lines = (firstRoot.lines || []).slice();
      for (const cid of firstRoot.children || []) {
        const cn = doc.nodes[cid];
        if (cn) {
          lines.push(cn.title || '');
          if (Array.isArray(cn.lines)) lines.push(...cn.lines);
        }
      }
      kendaliText = lines.join('\n');
    }
  }

  const searchSpace = [subtitle, introText, kendaliText].filter(Boolean).join('\n');
  const verMatch = /(?:Edisi\s+Konsolidasi\s+|Final\s+Master\s+v?|v)(\d+\.\d+(?:\.\d+)?)/i.exec(searchSpace);
  const canonVersion = verMatch ? `v${verMatch[1]}` : 'unknown';

  const cpMatches = searchSpace.match(/\bTW-(?:AUD|DEV|MCP-AUD)-\d+\b/g);
  const checkpointCode = cpMatches && cpMatches.length ? cpMatches[cpMatches.length - 1] : null;

  const revisionSeed = rawMarkdown
    ? `${rawMarkdown.length}:${rawMarkdown.slice(0, 128)}:${rawMarkdown.slice(-128)}`
    : `${doc.title || ''}:${doc.subtitle || ''}:${doc.stats ? doc.stats.words : 0}:${doc.order ? doc.order.length : 0}`;
  const canonRevisionId = 'canon_' + computeStableHash(revisionSeed);

  const hasV1H = Boolean(doc.nodes && doc.nodes['v1-h']);
  const hasV8J = Boolean(doc.nodes && doc.nodes['v8-j']);
  const hasV9O = Boolean(doc.nodes && doc.nodes['v9-o']);
  const isV118OrOlder = /^v1\.(0|1[0-8])(?:\.|$)/i.test(canonVersion);
  const reconciliationRequired = sourceKind !== 'cloud_kv' || isV118OrOlder || !hasV1H || !hasV8J || !hasV9O;

  const missingPostV118 = [];
  if (!hasV1H) missingPostV118.push('V1.H');
  if (!hasV8J) missingPostV118.push('V8.J');
  if (!hasV9O) missingPostV118.push('V9.O');

  const reconciliationNote = reconciliationRequired
    ? `Sumber aktif (${sourceKind}, ${canonVersion}) belum mencakup rekonsiliasi kanon produksi v1.19 + TW-DEV-003 (belum tersedia: ${missingPostV118.join(', ') || 'verifikasi sinkronisasi Cloud KV'}).`
    : `Kanon ${canonVersion} sinkron pada ${sourceKind} dengan V1.H, V8.J, dan V9.O lengkap.`;

  let ok = true;
  let code = 'OK';
  let mismatchReason = null;

  if (expectedCanonVersion && String(expectedCanonVersion).trim().toLowerCase() !== canonVersion.toLowerCase()) {
    ok = false;
    code = 'CANON_VERSION_MISMATCH';
    mismatchReason = `Versi kanon tidak cocok: klien mengharapkan ${expectedCanonVersion}, sedangkan server aktif memakai ${canonVersion}.`;
  } else if (expectedCanonRevisionId && String(expectedCanonRevisionId).trim() !== canonRevisionId) {
    ok = false;
    code = 'CANON_REVISION_MISMATCH';
    mismatchReason = `Revision ID kanon berubah: klien ${expectedCanonRevisionId}, server ${canonRevisionId}.`;
  }

  return {
    ok,
    code,
    canonVersion,
    canonRevisionId,
    checkpointCode,
    sourceKind,
    isProductionLatest: sourceKind === 'cloud_kv' && !reconciliationRequired,
    reconciliationRequired,
    missingPostV118,
    reconciliationNote,
    mismatchReason
  };
}

/* ---------- 2. Reference Resolver (TW-MCP-AUD-001 Fixed) ---------- */

function expandLetterRange(startChar, endChar) {
  const s = startChar.toUpperCase().charCodeAt(0);
  const e = endChar.toUpperCase().charCodeAt(0);
  if (e < s || e - s > 20) return [startChar.toUpperCase()];
  const out = [];
  for (let c = s; c <= e; c++) out.push(String.fromCharCode(c));
  return out;
}

function expandNumericSubRange(letter, startNum, endNum) {
  const s = parseInt(startNum, 10);
  const e = parseInt(endNum, 10);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s || e - s > 25) {
    return [`${letter}.${startNum}`];
  }
  const out = [];
  for (let n = s; n <= e; n++) out.push(`${letter}.${n}`);
  return out;
}

export function resolveSingleCanonRef(doc, token) {
  const raw = String(token || '').trim();
  if (!doc || !doc.nodes || !raw) {
    return { ref: raw, resolved: false, nodeId: null, volume: null, title: null, reason: 'EMPTY_REF' };
  }

  // 1) Volume-level reference (e.g., "V1", "V4", "V10")
  const volOnly = /^V(10|[1-9])$/i.exec(raw);
  if (volOnly) {
    const vol = parseInt(volOnly[1], 10);
    const nid = `v${vol}`;
    const node = doc.nodes[nid] || null;
    return {
      ref: `V${vol}`,
      resolved: Boolean(node),
      kind: 'volume',
      nodeId: node ? nid : null,
      volume: vol,
      title: node ? node.title : null,
      reason: node ? null : 'VOLUME_NOT_FOUND'
    };
  }

  // 2) Section / Subsection reference (e.g., "V1.H", "V1.C.2", "V5.D.4.b")
  const secMatch = /^V(10|[1-9])\.([A-Z])(?:\.(\d+))?(?:\.([a-z0-9]+))?$/i.exec(raw);
  if (secMatch) {
    const vol = parseInt(secMatch[1], 10);
    const letter = secMatch[2].toUpperCase();
    const num = secMatch[3] || null;
    const sub = secMatch[4] ? secMatch[4].toLowerCase() : null;

    const candidates = [];
    if (num && sub) candidates.push(`v${vol}-${letter.toLowerCase()}-${num}-${sub}`);
    if (num) candidates.push(`v${vol}-${letter.toLowerCase()}-${num}`);
    candidates.push(`v${vol}-${letter.toLowerCase()}`);

    // Exact match first (do not silently resolve V1.H to v1 if V1.H doesn't exist!)
    const exactId = num && sub
      ? `v${vol}-${letter.toLowerCase()}-${num}-${sub}`
      : (num ? `v${vol}-${letter.toLowerCase()}-${num}` : `v${vol}-${letter.toLowerCase()}`);
    if (doc.nodes[exactId]) {
      return {
        ref: raw.toUpperCase(),
        resolved: true,
        kind: num ? 'subsection' : 'section',
        nodeId: exactId,
        volume: vol,
        title: doc.nodes[exactId].title,
        reason: null
      };
    }

    // Fallback ke parent section hanya jika subsection numerik tidak berdiri sebagai heading terpisah,
    // tetapi JANGAN fallback untuk section tingkat huruf yang hilang seperti V1.H / V8.J / V9.O
    if (num && doc.nodes[`v${vol}-${letter.toLowerCase()}`]) {
      const parentId = `v${vol}-${letter.toLowerCase()}`;
      return {
        ref: raw.toUpperCase(),
        resolved: true,
        kind: 'section_parent_fallback',
        nodeId: parentId,
        volume: vol,
        title: doc.nodes[parentId].title,
        reason: `Sub-bagian ${raw.toUpperCase()} dimuat melalui induk ${parentId}.`
      };
    }

    const isKnownPostV118 = ['V1.H', 'V8.J', 'V9.O'].includes(raw.toUpperCase());
    return {
      ref: raw.toUpperCase(),
      resolved: false,
      kind: 'missing_section',
      nodeId: null,
      volume: vol,
      title: null,
      reason: isKnownPostV118
        ? `Rujukan ${raw.toUpperCase()} belum ada pada fixture lokal (terdaftar pada TW-DEV-002 / rekonsiliasi v1.19 + TW-DEV-003).`
        : `Rujukan silang ${raw.toUpperCase()} tidak ditemukan pada Story Bible aktif.`
    };
  }

  return { ref: raw, resolved: false, kind: 'invalid', nodeId: null, volume: null, title: null, reason: 'UNRECOGNIZED_REF_SYNTAX' };
}

export function resolveCanonReferencesInText(doc, text) {
  const input = String(text || '');
  const resolved = [];
  const broken = [];
  const seen = new Set();

  function addToken(tok, fromRange) {
    const norm = tok.toUpperCase();
    if (seen.has(norm)) return;
    seen.add(norm);
    const res = resolveSingleCanonRef(doc, norm);
    if (fromRange) res.expandedFrom = fromRange;
    if (res.resolved) resolved.push(res);
    else broken.push(res);
  }

  // 1) Rentang sub-bagian bernomor: mis. V1.C.2–C.4 atau V1.C.2-4
  const numRangeRe = /\bV(10|[1-9])\.([A-Z])\.(\d+)\s*[–-]\s*(?:V(?:10|[1-9])\.)?(?:([A-Z])\.)?(\d+)\b/g;
  let m;
  while ((m = numRangeRe.exec(input))) {
    const vol = m[1];
    const startLet = m[2].toUpperCase();
    const endLet = (m[4] || startLet).toUpperCase();
    if (startLet === endLet) {
      const expanded = expandNumericSubRange(startLet, m[3], m[5]);
      for (const part of expanded) addToken(`V${vol}.${part}`, m[0]);
    }
  }

  // 2) Rentang huruf: mis. V9.D–F atau V1.A–V1.G atau V1.D–E
  const letterRangeRe = /\bV(10|[1-9])\.([A-Z])\s*[–-]\s*(?:V\1\.)?([A-Z])\b/g;
  while ((m = letterRangeRe.exec(input))) {
    const vol = m[1];
    const letters = expandLetterRange(m[2], m[3]);
    for (const l of letters) addToken(`V${vol}.${l}`, m[0]);
  }

  // 3) Rujukan tunggal bagian/sub-bagian: V1.C.2, V1.H, V8.J, V9.O
  const singleSecRe = /\bV(10|[1-9])\.([A-Z])(?:\.(\d+))?(?:\.([a-z0-9]+))?\b/g;
  while ((m = singleSecRe.exec(input))) {
    addToken(m[0], null);
  }

  // 4) Rujukan tingkat volume mandiri: V1, V4, V7 (tidak diikuti titik)
  const volOnlyRe = /\bV(10|[1-9])(?![.\dA-Za-z])/g;
  while ((m = volOnlyRe.exec(input))) {
    addToken(m[0], null);
  }

  return { resolved, broken, totalFound: resolved.length + broken.length };
}

/* ---------- 3. Audit 24 Temuan Struktur (TW-MCP-AUD-001) ---------- */

export function auditStructuralIntegrity(doc) {
  const issues = (doc && Array.isArray(doc.issues)) ? doc.issues : [];
  const countsByType = {};
  const brokenRefs = [];
  const hierarchyIssues = [];
  const emptySections = [];

  for (const iss of issues) {
    countsByType[iss.type] = (countsByType[iss.type] || 0) + 1;
    if (iss.type === 'rujukan-putus') {
      brokenRefs.push({ node: iss.node, msg: iss.msg, detail: iss.detail });
    } else if (iss.type === 'hierarki-kode') {
      hierarchyIssues.push({ node: iss.node, msg: iss.msg, detail: iss.detail });
    } else if (iss.type === 'bagian-kosong') {
      emptySections.push({ node: iss.node, msg: iss.msg, detail: iss.detail });
    }
  }

  let errs = 0;
  let warns = 0;
  let infos = 0;
  for (const iss of issues) {
    if (iss.sev === 'error') errs++;
    else if (iss.sev === 'warn') warns++;
    else infos++;
  }
  const healthScore = Math.max(0, Math.round(100 - (errs * 5 + warns * 1.5 + infos * 0.25)));

  return {
    totalIssues: issues.length,
    healthScore,
    severityBreakdown: { error: errs, warn: warns, info: infos },
    countsByType,
    brokenRefs,
    emptySections,
    hierarchyCount: hierarchyIssues.length,
    explanation: {
      hierarkiKode: `${hierarchyIssues.length} temuan level heading kode pada V4 (B.2.a, B.2.a.1) dan V5 (sub-kode D/B/C & Lampiran A–C di bawah V5.H.1) memakai H3/H4 padahal secara kedalaman kode semestinya H4/H5. Seluruhnya berstatus info dan tidak mengubah substansi kanon.`,
      bagianKosong: `${emptySections.length} bagian induk (v4-b-2-a) tampak kosong karena sub-bagian B.2.a.1 di bawahnya juga memakai H3 sehingga tidak diparentkan ke B.2.a oleh parser.`,
      rujukanPutus: `${brokenRefs.length} rujukan silang putus (V1.H, V8.J, V9.O) berasal dari entri keputusan TW-DEV-002 di V10.M yang sudah menunjuk ke bagian FLKR & protokol v1.19, sementara fixture lokal data/bible.md masih berada pada v1.18.`
    }
  };
}

/* ---------- 4. FLKR Context Loader ---------- */

export function loadFlkrContext(doc, { allowDemoFixtureStub = false } = {}) {
  const v1h = doc && doc.nodes ? doc.nodes['v1-h'] : null;
  if (v1h) {
    const rendered = renderNodeCompact(doc, 'v1-h', { maxChars: 4200, hideAuditLogs: true });
    return {
      status: 'RESOLVED',
      mandatory: true,
      isDemoStub: false,
      code: 'V1.H',
      nodeId: 'v1-h',
      title: v1h.title,
      text: rendered.text,
      tokens: estimateTokens(rendered.text),
      reason: null
    };
  }

  // Cari referensi TW-DEV-002 di V10.M sebagai bukti audit
  const v10m = doc && doc.nodes ? doc.nodes['v10-m'] : null;
  const dev002Line = v10m
    ? (v10m.lines || []).map((l) => TWParser.unescapeMd(l)).find((l) => /TW-DEV-002|FLKR/i.test(l)) || ''
    : '';

  if (allowDemoFixtureStub) {
    return {
      status: 'DEMO_STUB_RESOLVED',
      mandatory: true,
      isDemoStub: true,
      code: 'V1.H (DEMO-FIXTURE)',
      nodeId: 'v1-h-demo-mock',
      title: 'FLKR V1.H (Fixture Uji v1.19-Mock — Demo Mode)',
      text: DEMO_MOCK_FLKR_V1H_TEXT,
      tokens: estimateTokens(DEMO_MOCK_FLKR_V1H_TEXT),
      reason: 'Menggunakan fixture uji FLKR v1.19-mock khusus Demo Mode karena data/bible.md lokal masih v1.18.'
    };
  }

  return {
    status: 'MISSING',
    mandatory: true,
    isDemoStub: false,
    code: 'V1.H',
    nodeId: null,
    title: 'FLKR (V1.H)',
    text: '',
    tokens: 0,
    auditEvidence: dev002Line.slice(0, 220),
    reason: 'Aturan wajib FLKR V1.H tidak ditemukan pada sumber kanon aktif (fixture lokal v1.18 belum direkonsiliasi ke v1.19 / TW-DEV-003).'
  };
}

/* ---------- 5. Chapter Context Loader ---------- */

export async function loadChapterContext(doc, chapterId, { loadChapter, workspace } = {}) {
  const cid = normalizeChapterId(chapterId);
  if (!cid || !doc || !doc.cardMap || !doc.cardMap[cid]) {
    return {
      found: false,
      chapterId: cid || String(chapterId || ''),
      reason: `Kartu bab "${chapterId}" tidak ditemukan pada registri N001–N550.`
    };
  }

  const card = doc.cardMap[cid];
  const prevId = card.num > 1 ? 'N' + String(card.num - 1).padStart(3, '0') : null;
  const nextId = card.num < doc.cards.length ? 'N' + String(card.num + 1).padStart(3, '0') : null;
  const prevCard = prevId ? doc.cardMap[prevId] : null;
  const nextCard = nextId ? doc.cardMap[nextId] : null;

  const [activeDraftRaw, prevDraftRaw] = await Promise.all([
    loadChapter ? loadChapter(cid) : null,
    prevId && loadChapter ? loadChapter(prevId) : null
  ]);

  const activeDraft = activeDraftRaw && typeof activeDraftRaw === 'object'
    ? activeDraftRaw
    : { id: cid, title: card.title, timelineNote: card.fields.waktu || '', content: '', handoverNote: '', authorNote: '', updatedAt: null };

  const prevDraft = prevDraftRaw && typeof prevDraftRaw === 'object' ? prevDraftRaw : null;
  const content = String(activeDraft.content || '');
  const hasManuscript = content.trim().length > 0;
  const wordCount = TWParser.countWords(content);
  const draftRevisionId = computeDraftRevisionId(activeDraft);

  const wsMeta = workspace && workspace.chapterMeta && workspace.chapterMeta[cid]
    ? workspace.chapterMeta[cid]
    : { status: hasManuscript ? 'draf' : 'belum', gates: {} };

  const cardText = [
    `# KARTU BAB ${card.id} — ${card.title}`,
    `Rangkaian: Arc B.${card.arc || '?'} | Tahun: ${card.year || '?'} | Target: ${card.target.min}–${card.target.max} kata`,
    `Waktu & Ruang: ${card.fields.waktu || '-'}`,
    `Rujukan & Target: ${card.fields.sumber || '-'}`,
    `Fokus Bab: ${card.fields.fokus || '-'}`,
    `Emosi & Tensi: ${card.fields.emosi || '-'}`,
    `Komedi/Jeda: ${card.fields.jeda || '-'}`,
    `Rujukan Kanon & Worldbuilding: ${card.fields.worldbuilding || '-'}`,
    `Tokoh Terlibat: ${card.fields.tokoh || '-'}`,
    `Tokoh Berdialog: ${card.fields.dialog || '-'}`,
    `Kedudukan & Porsi Tokoh: ${card.fields.porsi || '-'}`,
    `Ending & Sambungan: ${card.fields.ending || '-'}`
  ].join('\n');

  const prevExcerpt = prevDraft && prevDraft.content
    ? String(prevDraft.content).trim().slice(-1400)
    : '';

  return {
    found: true,
    chapterId: cid,
    card,
    cardText,
    activeDraft,
    draftRevisionId,
    hasManuscript,
    manuscriptStatus: hasManuscript ? (wsMeta.status || 'draf') : 'BELUM_TERSEDIA',
    manuscriptNotice: hasManuscript
      ? null
      : `Naskah untuk bab ${cid} belum tersedia (0 kata). Mode penulisan bab baru / penyusunan kerangka direkomendasikan.`,
    wordCount,
    gates: wsMeta.gates || {},
    previousChapter: prevCard
      ? {
          id: prevCard.id,
          title: prevCard.title,
          canonicalEndingAnchor: prevCard.fields.ending || '',
          handoverNote: (prevDraft && prevDraft.handoverNote) || '',
          hasManuscript: Boolean(prevExcerpt),
          tailExcerpt: prevExcerpt
        }
      : null,
    nextChapter: nextCard
      ? {
          id: nextCard.id,
          title: nextCard.title,
          waktu: nextCard.fields.waktu || '',
          fokus: nextCard.fields.fokus || ''
        }
      : null
  };
}

/* ---------- 6. Timeline Validator ---------- */

export function validateTimelineContext(doc, card, draftText = '') {
  const chapterYear = card && card.year ? Number(card.year) : null;
  const waktuField = card && card.fields ? String(card.fields.waktu || '') : '';
  const matchedYears = [];

  if (doc && Array.isArray(doc.years)) {
    for (const yr of doc.years) {
      if (!chapterYear || yr.year === chapterYear || yr.year === chapterYear - 1) {
        matchedYears.push({
          year: yr.year,
          label: yr.label,
          events: yr.events.slice(0, 14).map((ev) => `${ev.date ? ev.date + ' ' : ''}${ev.tag ? '[' + ev.tag + '] ' : ''}${TWParser.unescapeMd(ev.raw)}`)
        });
      }
    }
  }

  // Deteksi kemungkinan anakronisme (menyebut tahun di masa depan di luar batas bab, kecuali konteks regresi 2 Juli 2026)
  const warnings = [];
  const text = String(draftText || '');
  if (chapterYear && text.trim()) {
    const yearMatches = text.match(/\b(20\d{2})\b/g) || [];
    const seenFuture = new Set();
    for (const ym of yearMatches) {
      const y = parseInt(ym, 10);
      if (y > chapterYear && y !== 2026 && !seenFuture.has(y)) {
        seenFuture.add(y);
        warnings.push({
          code: 'TIMELINE_BOUNDARY_WARN',
          severity: 'warn',
          message: `Naskah bab ${card.id} (tahun ${chapterYear}) menyebut tahun ${y} yang melampaui batas kronologis bab aktif (periksa disiplin POV & batas informasi V1.G / V9.K.3).`
        });
      }
    }
  }

  const timelineSummary = matchedYears.length
    ? matchedYears.map((y) => `## Linimasa ${y.year} (${y.label})\n` + y.events.join('\n')).join('\n\n')
    : `Batas linimasa bab aktif: ${waktuField || (chapterYear ? `Tahun ${chapterYear}` : 'Belum ditentukan')}`;

  return {
    chapterYear,
    waktuBoundary: waktuField || (chapterYear ? `Tahun ${chapterYear}` : 'Tidak tercatat'),
    matchedYearsCount: matchedYears.length,
    text: timelineSummary,
    warnings
  };
}

/* ---------- 7. Editorial Rules Loader (V9) ---------- */

const WORKFLOW_V9_SECTIONS = {
  new_chapter: ['v9-a', 'v9-b', 'v9-d', 'v9-k', 'v9-m'],
  continue_paragraph: ['v9-b', 'v9-d', 'v9-e', 'v9-m'],
  edit_dialogue: ['v9-c', 'v9-i', 'v9-m'],
  substantive_revision: ['v9-b', 'v9-d', 'v9-e', 'v9-k', 'v9-m', 'v9-n'],
  audit_canon: ['v9-a', 'v9-j', 'v9-k'],
  audit_pov: ['v9-d', 'v9-k'],
  audit_flkr: ['v9-a', 'v9-d', 'v9-k'],
  audit_continuity: ['v9-e', 'v9-k'],
  audit_v9k: ['v9-k', 'v9-m', 'v9-n']
};

export function loadEditorialRules(doc, workflow = 'new_chapter') {
  const wanted = WORKFLOW_V9_SECTIONS[workflow] || ['v9-a', 'v9-k', 'v9-m'];
  const loaded = [];
  const missing = [];

  for (const nid of wanted) {
    if (doc && doc.nodes && doc.nodes[nid]) {
      const rendered = renderNodeCompact(doc, nid, { maxChars: 1800, hideAuditLogs: true });
      loaded.push({
        nodeId: nid,
        code: nid.replace(/^v(\d+)-/, (_, v) => `V${v}.`).toUpperCase(),
        title: doc.nodes[nid].title,
        text: rendered.text
      });
    } else {
      missing.push(nid);
    }
  }

  return {
    workflow,
    loaded,
    missing,
    gates: EDITORIAL_GATES,
    text: loaded.map((s) => `[${s.code}] ${s.text}`).join('\n\n')
  };
}

/* ---------- 8. Canon Retriever (Volume 1 Foundation + Card Refs + Fact Owners + Decisions) ---------- */

export function retrieveCanonBlocks(doc, card, { pinnedRefs = [] } = {}) {
  const v1Root = doc && doc.nodes ? doc.nodes['v1'] : null;
  const v1Foundation = v1Root
    ? renderNodeCompact(doc, 'v1', { maxChars: 3400, hideAuditLogs: true })
    : null;

  const refSourceText = card
    ? `${card.fields.worldbuilding || ''} ${card.fields.sumber || ''} ${card.fields.fokus || ''}`
    : '';
  const refScan = resolveCanonReferencesInText(doc, refSourceText);

  const cardRefBlocks = [];
  const factOwnerVolumes = new Set();
  for (const r of refScan.resolved) {
    if (!r.nodeId || r.nodeId === 'v1') continue;
    if (r.volume && r.volume >= 2 && r.volume <= 6) factOwnerVolumes.add(r.volume);
    const rendered = renderNodeCompact(doc, r.nodeId, { maxChars: 1800, hideAuditLogs: true });
    cardRefBlocks.push({
      ref: r.ref,
      nodeId: r.nodeId,
      volume: r.volume,
      title: r.title,
      expandedFrom: r.expandedFrom || null,
      text: rendered.text
    });
  }

  // Volume pemilik fakta tambahan (berdasarkan bidang kartu atau pinnedRefs)
  const supplementalBlocks = [];
  for (const vol of factOwnerVolumes) {
    const vn = doc && doc.nodes ? doc.nodes[`v${vol}`] : null;
    if (!vn) continue;
    const overview = renderNodeCompact(doc, `v${vol}`, { maxChars: 1100, hideAuditLogs: true });
    supplementalBlocks.push({
      ref: `V${vol}`,
      nodeId: `v${vol}`,
      title: vn.title,
      text: overview.text
    });
  }

  // Keputusan pengarang terbaru (V10.M + Kendali Sumber)
  const latestDecisions = [];
  const v10m = doc && doc.nodes ? doc.nodes['v10-m'] : null;
  if (v10m) {
    const rendered = renderNodeCompact(doc, 'v10-m', { maxChars: 1600, hideAuditLogs: true });
    latestDecisions.push({ nodeId: 'v10-m', code: 'V10.M', title: v10m.title, text: rendered.text });
  }
  if (Array.isArray(pinnedRefs)) {
    for (const pid of pinnedRefs.slice(0, 4)) {
      if (doc && doc.nodes && doc.nodes[pid] && pid !== 'v1-d' && !cardRefBlocks.some((b) => b.nodeId === pid)) {
        const rendered = renderNodeCompact(doc, pid, { maxChars: 900, hideAuditLogs: true });
        supplementalBlocks.push({
          ref: pid.toUpperCase(),
          nodeId: pid,
          title: doc.nodes[pid].title,
          text: rendered.text
        });
      }
    }
  }

  return {
    v1Found: Boolean(v1Foundation),
    v1FoundationText: v1Foundation ? v1Foundation.text : '',
    cardRefBlocks,
    brokenCardRefs: refScan.broken,
    factOwnerVolumes: Array.from(factOwnerVolumes),
    supplementalBlocks,
    latestDecisions
  };
}

/* ---------- 9. Context Budget Manager ---------- */

export function applyContextBudget(blocks, { maxInputTokens = 16000, reservedForPromptAndReply = 2400 } = {}) {
  const usableBudget = Math.max(1000, Number(maxInputTokens || 16000) - Number(reservedForPromptAndReply || 2400));
  const mandatoryBlocks = blocks.filter((b) => b.tier === 'mandatory');
  const supplementalBlocks = blocks.filter((b) => b.tier !== 'mandatory');

  const mandatoryTokens = mandatoryBlocks.reduce((acc, b) => acc + estimateTokens(b.text), 0);

  // ATURAN KERAS: Jangan pernah memotong atau membuang blok kanon wajib demi memenuhi batas token!
  if (mandatoryTokens > usableBudget) {
    return {
      ok: false,
      blockedReason: 'MANDATORY_BUDGET_OVERFLOW',
      message: `Konteks kanon wajib (${mandatoryTokens.toLocaleString('id-ID')} token) melebihi anggaran input aktif (${usableBudget.toLocaleString('id-ID')} token). Naikkan batas input token; sistem menolak memotong aturan kanon wajib.`,
      usableBudget,
      mandatoryTokens,
      supplementalTokens: 0,
      totalTokens: mandatoryTokens,
      included: mandatoryBlocks.map((b) => ({ ...b, tokens: estimateTokens(b.text), trimmed: false })),
      omittedSupplemental: supplementalBlocks.map((b) => ({ id: b.id, label: b.label, reason: 'BUDGET_EXCEEDED' }))
    };
  }

  let remaining = usableBudget - mandatoryTokens;
  const included = mandatoryBlocks.map((b) => ({ ...b, tokens: estimateTokens(b.text), trimmed: false }));
  const omittedSupplemental = [];
  let supplementalTokens = 0;

  // Prioritaskan blok tambahan berdasarkan priority (angka kecil = lebih penting)
  const sortedSupp = supplementalBlocks.slice().sort((a, b) => (a.priority || 50) - (b.priority || 50));
  for (const b of sortedSupp) {
    const t = estimateTokens(b.text);
    if (t <= remaining) {
      included.push({ ...b, tokens: t, trimmed: false });
      remaining -= t;
      supplementalTokens += t;
    } else if (remaining >= 220) {
      const allowedChars = Math.floor(remaining * 3.4);
      const clipped = String(b.text || '').slice(0, allowedChars).trimEnd() + '\n[…ringkasan tambahan dipadatkan sesuai anggaran token…]';
      const ct = estimateTokens(clipped);
      included.push({ ...b, text: clipped, tokens: ct, trimmed: true });
      remaining -= ct;
      supplementalTokens += ct;
    } else {
      omittedSupplemental.push({ id: b.id, label: b.label, tokens: t, reason: 'TOKEN_BUDGET_TRIMMED' });
    }
  }

  return {
    ok: true,
    blockedReason: null,
    message: null,
    usableBudget,
    mandatoryTokens,
    supplementalTokens,
    totalTokens: mandatoryTokens + supplementalTokens,
    included,
    omittedSupplemental
  };
}

/* ---------- 10. Context Builder (Orchestrator of All 11 Required Sources) ---------- */

export async function buildCanonContextPackage({
  doc,
  rawMarkdown = '',
  sourceKind = 'local_fixture',
  chapterId = 'N001',
  workflow = 'new_chapter',
  workspace = null,
  loadChapter = null,
  expectedCanonVersion = null,
  expectedCanonRevisionId = null,
  maxInputTokens = 16000,
  allowDemoFixtureStub = false
}) {
  const versionReport = validateCanonVersion(doc, {
    sourceKind,
    expectedCanonVersion,
    expectedCanonRevisionId,
    rawMarkdown
  });

  const structuralAudit = auditStructuralIntegrity(doc);
  const missingMandatory = [];

  if (!doc || !doc.nodes) {
    missingMandatory.push({ code: 'STORY_BIBLE', reason: 'Story Bible belum dimuat dari penyimpanan server.' });
  }

  const chapterCtx = await loadChapterContext(doc, chapterId, { loadChapter, workspace });
  if (!chapterCtx.found) {
    missingMandatory.push({ code: 'CHAPTER_CARD', reason: chapterCtx.reason });
  }

  const flkr = loadFlkrContext(doc, { allowDemoFixtureStub });
  if (flkr.status === 'MISSING') {
    missingMandatory.push({ code: 'FLKR_V1_H', reason: flkr.reason });
  }

  const retrieved = retrieveCanonBlocks(doc, chapterCtx.card || null, {
    pinnedRefs: (workspace && workspace.pinnedRefs) || []
  });
  if (!retrieved.v1Found) {
    missingMandatory.push({ code: 'VOLUME_1_FOUNDATION', reason: 'Volume 1 (Fondasi Cerita dan Aturan Dunia) tidak ditemukan pada Story Bible.' });
  }

  const timeline = validateTimelineContext(
    doc,
    chapterCtx.card || null,
    chapterCtx.activeDraft ? chapterCtx.activeDraft.content : ''
  );

  const editorial = loadEditorialRules(doc, workflow);
  if (!editorial.loaded.length) {
    missingMandatory.push({ code: 'EDITORIAL_V9', reason: 'Pedoman penulisan Volume 9 tidak ditemukan pada Story Bible.' });
  }

  // Susun 11 sumber konteks dengan pemisahan tegas Mandatory vs Supplemental
  const blocks = [];

  // 1. Versi canon aktif & revision ID (Mandatory)
  blocks.push({
    id: 'canon-version',
    slot: 1,
    tier: 'mandatory',
    label: `Versi Kanon Aktif (${versionReport.canonVersion || 'unknown'})`,
    code: versionReport.canonRevisionId || 'unknown',
    text: `Versi Kanon: ${versionReport.canonVersion}\nRevision ID: ${versionReport.canonRevisionId}\nSumber: ${versionReport.sourceKind}\nCheckpoint: ${versionReport.checkpointCode || '-'}\nStatus Rekonsiliasi: ${versionReport.reconciliationNote}`
  });

  // 2. Volume 1 fondasi wajib (Mandatory)
  if (retrieved.v1Found) {
    blocks.push({
      id: 'v1-foundation',
      slot: 2,
      tier: 'mandatory',
      label: 'Volume 1 — Fondasi Cerita & Aturan Dunia',
      code: 'V1',
      text: retrieved.v1FoundationText
    });
  }

  // 3. FLKR V1.H (Mandatory)
  if (flkr.status !== 'MISSING') {
    blocks.push({
      id: 'flkr-v1-h',
      slot: 3,
      tier: 'mandatory',
      label: flkr.title,
      code: flkr.code,
      text: flkr.text
    });
  }

  // 4. Kartu bab aktif (Mandatory)
  if (chapterCtx.found) {
    blocks.push({
      id: `card-${chapterCtx.chapterId}`,
      slot: 4,
      tier: 'mandatory',
      label: `Kartu Bab ${chapterCtx.chapterId}`,
      code: chapterCtx.chapterId,
      text: chapterCtx.cardText
    });
  }

  // 5. Seluruh rujukan kanon pada kartu bab (Mandatory untuk rujukan inti kartu)
  for (const rb of retrieved.cardRefBlocks) {
    blocks.push({
      id: `ref-${rb.nodeId}`,
      slot: 5,
      tier: 'mandatory',
      label: `Rujukan Kartu ${rb.ref} — ${rb.title}`,
      code: rb.ref,
      text: rb.text
    });
  }

  // 7. Timeline & batas waktu informasi (Mandatory)
  blocks.push({
    id: 'timeline-boundary',
    slot: 7,
    tier: 'mandatory',
    label: `Timeline & Batas Informasi (${timeline.waktuBoundary})`,
    code: 'V7',
    text: timeline.text
  });

  // 10. Pedoman V9 relevan terhadap workflow (Mandatory)
  if (editorial.loaded.length) {
    blocks.push({
      id: 'editorial-v9',
      slot: 10,
      tier: 'mandatory',
      label: `Pedoman Editorial V9 (${editorial.loaded.map((l) => l.code).join(', ')})`,
      code: 'V9',
      text: editorial.text
    });
  }

  // 8. Naskah & catatan serah terima bab sebelumnya (Supplemental priority 10)
  if (chapterCtx.found && chapterCtx.previousChapter) {
    const p = chapterCtx.previousChapter;
    const prevText = [
      `Bab Sebelumnya: ${p.id} — ${p.title}`,
      `Ending Kanon: ${p.canonicalEndingAnchor || '-'}`,
      `Catatan Serah Terima (V8.E.3): ${p.handoverNote || '(belum diisi)'}`,
      p.tailExcerpt ? `Cuplikan Akhir Naskah ${p.id}:\n${p.tailExcerpt}` : `Status Naskah ${p.id}: Belum tersedia`
    ].join('\n');
    blocks.push({
      id: `prev-${p.id}`,
      slot: 8,
      tier: 'supplemental',
      priority: 10,
      label: `Serah Terima & Naskah ${p.id}`,
      code: p.id,
      text: prevText
    });
  }

  // 9. Jangkar bab berikutnya (Supplemental priority 20)
  if (chapterCtx.found && chapterCtx.nextChapter) {
    const n = chapterCtx.nextChapter;
    blocks.push({
      id: `next-${n.id}`,
      slot: 9,
      tier: 'supplemental',
      priority: 20,
      label: `Jangkar Bab Berikutnya (${n.id})`,
      code: n.id,
      text: `Bab Berikutnya: ${n.id} — ${n.title}\nWaktu: ${n.waktu || '-'}\nFokus: ${n.fokus || '-'}`
    });
  }

  // 11. Keputusan pengarang terbaru (Supplemental priority 25)
  for (const dec of retrieved.latestDecisions) {
    blocks.push({
      id: `decision-${dec.nodeId}`,
      slot: 11,
      tier: 'supplemental',
      priority: 25,
      label: `Keputusan Pengarang Terbaru (${dec.code})`,
      code: dec.code,
      text: dec.text
    });
  }

  // 6. Volume pemilik fakta tambahan & pinned refs (Supplemental priority 35)
  for (const sb of retrieved.supplementalBlocks) {
    blocks.push({
      id: `supp-${sb.nodeId}`,
      slot: 6,
      tier: 'supplemental',
      priority: 35,
      label: `Pemilik Fakta Tambahan (${sb.ref})`,
      code: sb.ref,
      text: sb.text
    });
  }

  const budget = applyContextBudget(blocks, { maxInputTokens });

  let status = 'READY';
  let blockedCode = null;
  let blockedReasons = [];

  if (!versionReport.ok) {
    status = 'CANON_BLOCKED';
    blockedCode = versionReport.code;
    blockedReasons.push(versionReport.mismatchReason);
  }
  if (missingMandatory.length > 0) {
    status = 'CANON_BLOCKED';
    blockedCode = blockedCode || 'MISSING_MANDATORY_CONTEXT';
    for (const mm of missingMandatory) blockedReasons.push(`${mm.code}: ${mm.reason}`);
  }
  if (!budget.ok) {
    status = 'CANON_BLOCKED';
    blockedCode = blockedCode || budget.blockedReason;
    blockedReasons.push(budget.message);
  }

  const fullBibleApproxTokens = doc && doc.stats ? Math.round((doc.stats.words || 0) * 1.35) : 0;
  const reductionPercent = fullBibleApproxTokens > 0
    ? Number((100 - (budget.totalTokens / fullBibleApproxTokens) * 100).toFixed(1))
    : 0;

  return {
    status,
    blocked: status === 'CANON_BLOCKED',
    blockedCode,
    blockedReasons,
    versionReport,
    structuralAudit,
    flkr,
    chapterCtx,
    timeline,
    editorial,
    brokenCardRefs: retrieved.brokenCardRefs,
    budget,
    contextMinimization: {
      fullBibleApproxTokens,
      packagedTokens: budget.totalTokens,
      reductionPercent: Math.max(0, reductionPercent)
    },
    sources: budget.included.map((b) => ({
      id: b.id,
      slot: b.slot,
      tier: b.tier,
      code: b.code,
      label: b.label,
      tokens: b.tokens,
      trimmed: Boolean(b.trimmed)
    }))
  };
}
