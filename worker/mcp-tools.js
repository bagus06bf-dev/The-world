/*
 * THE WORLD STUDIO — Remote MCP Server & 10 Read-Only Canon Tools (Tahap Pertama)
 * Menggunakan @modelcontextprotocol/server (Streamable HTTP) + struktur data aktual TWParser & Cloudflare KV.
 */

import {
  McpServer,
  WebStandardStreamableHTTPServerTransport,
  createMcpHandler,
  isLegacyRequest
} from '@modelcontextprotocol/server';
import { z } from 'zod';
import TWParser from '../js/parser.js';
import { oauthCorsHeaders } from './oauth.js';
import {
  auditStructuralIntegrity,
  resolveCanonReferencesInText,
  validateCanonVersion
} from './canon-knowledge-engine.js';

const VOLUME_DESCRIPTIONS = {
  0: 'Aturan kendali sumber, gerbang kerja, status kanon, dan catatan migrasi',
  1: 'Fondasi cerita, kematian 2 Juli 2026, Someone, 6 permintaan/gift & aturan dunia',
  2: 'Karakter utama & pendukung, silsilah keluarga, Dilireba, relasi & peta sapaan',
  3: 'Dunia, lokasi, Tanjung Agung, Madrid, Manchester, kompleks & kehidupan sehari-hari',
  4: 'Perusahaan, Sagara, NIT, Sutasoma, Æther, teknologi & ledger keuangan',
  5: 'Perjalanan sepak bola, La Fábrica, Real Madrid, Man United, Timnas Indonesia & statistik',
  6: 'Pendidikan, olimpiade IMO, Fields Medal, riset matematika & pembuktian P = NP',
  7: 'Timeline induk 2005–2026 & indeks kronologis 550 bab',
  8: 'Struktur naratif, 16 rangkaian utama (V8.B), pedoman serah terima & 550 kartu bab (N001–N550)',
  9: 'Pedoman penulisan, suara prosa, dialog, POV, 5 gerbang kelulusan V9.K, kendali diksi D-01–D-28 & E-01–E-23',
  10: 'Indeks tokoh, keputusan kanon, glosarium & direktori rujukan resmi'
};

const EDITORIAL_GATES = [
  { key: 'k1', code: 'V9.K.1', title: 'Kebenaran Dunia & Tanggal Kanon', desc: 'Fakta, usia, skor, dan tanggal sesuai pemilik fakta V1–V7.' },
  { key: 'k2', code: 'V9.K.2', title: 'Bobot Satu Pengalaman Utama (≥ 3.000 kata)', desc: 'Satu peristiwa sentral jelas dan memenuhi batas minimal 3.000 kata.' },
  { key: 'k3', code: 'V9.K.3', title: 'Disiplin POV Terbatas & Batas Informasi', desc: 'Tokoh hanya mengetahui hal yang dialami/diterima pada tanggal adegan.' },
  { key: 'k4', code: 'V9.K.4', title: 'Mutu Bahasa & Kendali Diksi D-01–D-28', desc: 'Bebas klise/pleonasme berlebih, dialog alami, dan sapaan tepat.' },
  { key: 'k5', code: 'V9.K.5', title: 'Serah Terima & Kesinambungan Antarbab', desc: 'Menyambung ending N-1 dan meninggalkan jangkar jelas untuk N+1.' }
];

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
};

const READ_ONLY_TOOL_META = {
  securitySchemes: [
    {
      type: 'oauth2',
      scopes: ['mcp:read']
    }
  ]
};

let cachedFingerprint = '';
let cachedDoc = null;

function fingerprintMarkdown(md) {
  return `${md.length}:${md.slice(0, 96)}:${md.slice(-96)}`;
}

async function getParsedCanonDoc(env, helpers) {
  const md = await helpers.loadBible(env);
  if (!md) {
    throw new Error('Story Bible belum tersedia di penyimpanan Cloud KV.');
  }
  const fp = fingerprintMarkdown(md);
  if (cachedDoc && cachedFingerprint === fp) {
    return cachedDoc;
  }
  const parsed = TWParser.parse(md);
  cachedFingerprint = fp;
  cachedDoc = parsed;
  return parsed;
}

function normalizeChapterId(raw) {
  const s = String(raw || '').trim().toUpperCase();
  const m = /^N?(\d{1,3})$/.exec(s);
  if (!m) return null;
  const num = parseInt(m[1], 10);
  if (num < 1 || num > 999) return null;
  return 'N' + String(num).padStart(3, '0');
}

function computeHealthScore(issues) {
  const list = issues || [];
  let errs = 0;
  let warns = 0;
  let infos = 0;
  for (const i of list) {
    if (i.sev === 'error') errs++;
    else if (i.sev === 'warn') warns++;
    else infos++;
  }
  const score = Math.max(0, Math.round(100 - (errs * 5 + warns * 1.5 + infos * 0.25)));
  return { score, errorCount: errs, warnCount: warns, infoCount: infos, totalIssues: list.length };
}

function renderNodeMarkdown(doc, nodeId, { hideAuditLogs = true, skipCardChildren = false } = {}) {
  const out = [];
  function walk(id) {
    const n = doc.nodes[id];
    if (!n) return;
    if (skipCardChildren && n.card) return;
    const hashes = '#'.repeat(Math.max(1, Math.min(6, n.level || 1)));
    out.push(`${hashes} ${n.title}`);
    for (const rawLine of n.lines || []) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        if (out.length && out[out.length - 1] !== '') out.push('');
        continue;
      }
      const plain = TWParser.unescapeMd(trimmed);
      if (hideAuditLogs && TWParser.AUDIT_RE.test(plain)) continue;
      out.push(TWParser.unescapeMd(rawLine));
    }
    if (out[out.length - 1] !== '') out.push('');
    for (const childId of n.children || []) {
      walk(childId);
    }
  }
  walk(nodeId);
  return out.join('\n').trim();
}

function extractDraftMetrics(text, card) {
  const content = String(text || '');
  const words = TWParser.countWords(content);
  const paras = content.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const lines = content.split('\n').map((l) => l.trim()).filter(Boolean);
  const dialogLines = lines.filter((l) => /^[“"«—]/.test(l) || /[”"]/.test(l)).length;
  const dialogPercent = lines.length ? Math.round((dialogLines / lines.length) * 100) : 0;
  const estimatedReadMinutes = words ? Math.max(1, Math.round(words / 220)) : 0;
  const target = (card && card.target) ? card.target : { min: 3000, max: 5000 };
  const targetProgressPercent = Math.min(100, Math.round((words / Math.max(1, target.min)) * 100));

  // Ekstraksi adegan seperti di Ruang Tulis
  const rawLines = content.split('\n');
  const scenes = [];
  let cur = { label: 'Pembuka Bab', words: 0 };
  let buf = [];
  let sceneNum = 1;
  for (const l of rawLines) {
    const t = l.trim();
    const hMatch = /^#{1,3}\s+(.+)$/.exec(t);
    const isBreak = /^\*\s*\*\s*\*$/.test(t) || /^---+$/.test(t);
    if (hMatch || isBreak) {
      cur.words = TWParser.countWords(buf.join('\n'));
      if (cur.words > 0 || scenes.length > 0) scenes.push(cur);
      sceneNum++;
      cur = { label: hMatch ? hMatch[1] : `Adegan ${sceneNum}`, words: 0 };
      buf = [];
    } else {
      buf.push(l);
    }
  }
  cur.words = TWParser.countWords(buf.join('\n'));
  if (content.trim()) scenes.push(cur);

  return {
    wordCount: words,
    paragraphCount: paras.length,
    dialogPercent,
    estimatedReadMinutes,
    target,
    targetProgressPercent,
    meetsMinimumTarget: words >= target.min,
    scenes
  };
}

function analyzeChapterDiction(text) {
  const t = String(text || '');
  if (!t.trim()) return [];
  const findings = [];

  function scanPattern(code, label, re, desc) {
    re.lastIndex = 0;
    const matches = [];
    let m;
    while ((m = re.exec(t)) && matches.length < 20) {
      const start = Math.max(0, m.index - 24);
      const end = Math.min(t.length, m.index + m[0].length + 24);
      matches.push({ term: m[0], snippet: t.slice(start, end).replace(/\s+/g, ' ') });
    }
    if (matches.length) {
      findings.push({ code, severity: 'warn', label, count: matches.length, description: desc, examples: matches });
    }
  }

  scanPattern(
    'D-11',
    'Pembuka Birokratis / Administratif',
    /\b(sehubungan dengan hal tersebut|dalam rangka|oleh karena itu dapat disimpulkan|pada kesempatan kali ini|berkenaan dengan hal itu)\b/gi,
    'Hindari pembuka bergaya surat resmi di dalam narasi novel.'
  );
  scanPattern(
    'D-14',
    'Pleonasme Emosi & Gestur',
    /\b(menatap dengan tatapan|tersenyum dengan senyuman|melangkah dengan langkah|berkata dengan suara yang|tertawa dengan tawa)\b/gi,
    'Jangan ulangi keterangan emosi atau tindakan yang sudah terlihat dari kata kerja.'
  );
  scanPattern(
    'D-15',
    'Hiperbola & Klise Kosong',
    /\b(tatapan sarat makna|aura yang menggetarkan|keheningan yang mencekam|bak dewa|seakan dunia berhenti berputar|mengumumkan kedahsyatan)\b/gi,
    'Ganti abstraksi dramatis dengan detail konkret gerak, jarak, bunyi, atau benda.'
  );

  const passiveChecks = [
    { word: 'menghela napas', re: /\bmenghela napas\b/gi },
    { word: 'mengangguk pelan', re: /\bmengangguk pelan\b/gi },
    { word: 'terdiam sejenak', re: /\bterdiam sejenak\b/gi }
  ];
  for (const pc of passiveChecks) {
    const hits = t.match(pc.re);
    if (hits && hits.length >= 3) {
      findings.push({
        code: 'D-21',
        severity: 'warn',
        label: `Pengulangan Gestur Pasif (“${pc.word}”)`,
        count: hits.length,
        description: `Muncul ${hits.length}× dalam bab ini; hindari pengulangan gestur tanpa perubahan keadaan.`,
        examples: [{ term: pc.word, snippet: `Terdeteksi ${hits.length} kemunculan.` }]
      });
    }
  }

  const formalWords = t.match(/\b(tersebut|merupakan|secara|guna)\b/gi) || [];
  const totalWords = Math.max(1, TWParser.countWords(t));
  if (formalWords.length >= 8 && formalWords.length / totalWords > 0.025) {
    const pct = ((formalWords.length / totalWords) * 100).toFixed(1);
    findings.push({
      code: 'D-13',
      severity: 'info',
      label: 'Kepadatan Kata Formal Tinggi',
      count: formalWords.length,
      description: `Kata “tersebut/merupakan/secara/guna” mencapai ${pct}% dari naskah; pertimbangkan kata kerja konkret.`,
      examples: []
    });
  }

  return findings;
}

function jsonToolResult(data) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(data, null, 2)
      }
    ]
  };
}

function errorToolResult(message) {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: message
      }
    ]
  };
}

function resolveCrossRefsInText(doc, text) {
  const scan = resolveCanonReferencesInText(doc, text);
  return [...scan.resolved, ...scan.broken].map((r) => ({
    ref: r.ref,
    resolved: r.resolved,
    kind: r.kind || null,
    nodeId: r.nodeId || null,
    title: r.title || null,
    expandedFrom: r.expandedFrom || null,
    reason: r.reason || null
  }));
}

export function buildTheWorldMcpServer(env, helpers) {
  const server = new McpServer({
    name: 'the-world-studio',
    version: '1.20.0'
  });

  /* 1. get_project_status */
  server.registerTool(
    'get_project_status',
    {
      title: 'Status Proyek & Statistik Kanon',
      description: 'Mengambil ringkasan status proyek novel The World, statistik Story Bible v1.18, skor kesehatan struktur kanon, serta progres penulisan 550 bab di Cloud KV.',
      inputSchema: z.object({}),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async () => {
      const [doc, ws, bibleMeta] = await Promise.all([
        getParsedCanonDoc(env, helpers),
        helpers.readWorkspaceFromKv(env),
        env.TW_KV.get('meta:bible', 'json')
      ]);

      const metaMap = ws.chapterMeta || {};
      const statusCounts = { belum: 0, kerangka: 0, draf: 0, revisi: 0, lulus: 0 };
      let totalManuscriptWords = 0;
      let activeChaptersCount = 0;

      for (const card of doc.cards) {
        const m = metaMap[card.id];
        const st = (m && m.status) || 'belum';
        if (statusCounts[st] !== undefined) statusCounts[st]++;
        else statusCounts.belum++;
        if (m && m.wordCount) totalManuscriptWords += Number(m.wordCount) || 0;
        if (st === 'draf' || st === 'revisi' || st === 'lulus') activeChaptersCount++;
      }

      const health = computeHealthScore(doc.issues);
      const versionInfo = validateCanonVersion(doc, { sourceKind: 'cloud_kv' });
      return jsonToolResult({
        project: {
          title: doc.title,
          subtitle: doc.subtitle,
          canonVersion: versionInfo.canonVersion,
          canonRevisionId: versionInfo.canonRevisionId,
          checkpointCode: versionInfo.checkpointCode,
          reconciliationRequired: versionInfo.reconciliationRequired,
          reconciliationNote: versionInfo.reconciliationNote,
          bibleUpdatedAt: bibleMeta ? bibleMeta.updatedAt : null,
          mode: 'read-only-mcp-v1'
        },
        canonStats: {
          totalWords: doc.stats.words,
          volumesCount: doc.stats.volumes,
          totalStructuredSections: doc.stats.sections,
          headingLevels: doc.stats.levels,
          chapterCardsCount: doc.stats.cards,
          narrativeArcsCount: doc.arcs.length,
          timelineYearsCount: doc.years.length,
          paragraphsCount: doc.stats.paragraphs
        },
        structureHealth: health,
        manuscriptProgress: {
          totalChapters: doc.cards.length,
          writtenOrRevisedCount: activeChaptersCount,
          completionPercent: Number(((activeChaptersCount / Math.max(1, doc.cards.length)) * 100).toFixed(2)),
          totalManuscriptWords,
          targetWordsPerChapter: '3.000–5.000 kata (V9.A.4)',
          statusBreakdown: statusCounts,
          lastActiveChapter: ws.lastChapter || 'N001',
          recentChapters: ws.recentChapters || []
        }
      });
    }
  );

  /* 2. list_story_bible_volumes */
  server.registerTool(
    'list_story_bible_volumes',
    {
      title: 'Daftar Volume Story Bible',
      description: 'Menampilkan daftar seluruh 10 Volume kanon Story Bible beserta bagian Kendali Sumber, jumlah kata, deskripsi cakupan, dan daftar sub-bagian utamanya.',
      inputSchema: z.object({
        include_sections: z
          .boolean()
          .optional()
          .describe('Sertakan daftar sub-bagian level atas (misal V1.A–V1.G) di setiap volume (default: true).')
      }),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async ({ include_sections = true }) => {
      const doc = await getParsedCanonDoc(env, helpers);
      const volumes = doc.roots.map((rid) => {
        const r = doc.nodes[rid];
        const volNum = r.vol || 0;
        const entry = {
          nodeId: rid,
          volumeNumber: r.vol,
          code: r.vol ? `V${r.vol}` : 'KENDALI',
          title: r.title,
          description: VOLUME_DESCRIPTIONS[volNum] || '',
          totalWords: r.totalWords || 0,
          directSectionCount: r.children.length
        };
        if (include_sections) {
          entry.sections = r.children.map((cid) => {
            const cn = doc.nodes[cid];
            return {
              nodeId: cid,
              code: cn.volNum && cn.code ? `V${cn.volNum}.${cn.code}` : (cn.code || null),
              title: cn.title,
              totalWords: cn.totalWords || 0,
              childCount: cn.children.length
            };
          });
        }
        return entry;
      });

      return jsonToolResult({
        title: doc.title,
        subtitle: doc.subtitle,
        totalVolumes: doc.stats.volumes,
        volumes
      });
    }
  );

  /* 3. read_story_bible_volume */
  server.registerTool(
    'read_story_bible_volume',
    {
      title: 'Baca Volume / Bagian Story Bible',
      description: 'Membaca isi teks kanon dari salah satu Volume Story Bible (0 untuk Kendali Sumber, 1–10 untuk Volume 1–10) atau sub-bagian spesifik (misal section_code="C" atau "D" atau "V1.D").',
      inputSchema: z.object({
        volume: z
          .union([z.number().int().min(0).max(10), z.string()])
          .describe('Nomor volume (1–10, atau 0/"kendali" untuk Kendali Sumber, atau kode seperti "V1").'),
        section_code: z
          .string()
          .optional()
          .describe('Opsional: kode sub-bagian spesifik di dalam volume, misalnya "A", "C.2", "M", atau "V5.C".'),
        hide_audit_logs: z
          .boolean()
          .optional()
          .describe('Sembunyikan baris log audit internal TW-AUD (default: true).'),
        max_chars: z
          .number()
          .int()
          .min(2000)
          .max(150000)
          .optional()
          .describe('Batas maksimum karakter teks yang dikembalikan (default: 60000).')
      }),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async ({ volume, section_code, hide_audit_logs = true, max_chars = 60000 }) => {
      const doc = await getParsedCanonDoc(env, helpers);

      let volNum = null;
      const rawVol = String(volume).trim();
      if (rawVol === '0' || /^kendali/i.test(rawVol)) {
        volNum = 0;
      } else {
        const vm = /^v?(\d{1,2})(?:\.([A-Za-z0-9.]+))?$/i.exec(rawVol);
        if (vm) {
          volNum = parseInt(vm[1], 10);
          if (!section_code && vm[2]) section_code = vm[2];
        }
      }

      if (volNum === null || volNum < 0 || volNum > 10) {
        return errorToolResult('Parameter volume tidak valid. Gunakan angka 0 (Kendali Sumber) atau 1–10.');
      }

      const rootId = volNum === 0
        ? doc.roots.find((r) => !doc.nodes[r].vol)
        : `v${volNum}`;
      const rootNode = rootId ? doc.nodes[rootId] : null;
      if (!rootNode) {
        return errorToolResult(`Volume ${volume} tidak ditemukan di Story Bible.`);
      }

      let targetNode = rootNode;
      if (section_code && section_code.trim()) {
        let cleanCode = section_code.trim();
        const prefMatch = /^v\d{1,2}\.(.+)$/i.exec(cleanCode);
        if (prefMatch) cleanCode = prefMatch[1];
        const normCode = cleanCode.toUpperCase();

        // Cari node di bawah volume ini yang cocok dengan kode bagian atau nodeId
        let found = null;
        for (const nid of doc.order) {
          const n = doc.nodes[nid];
          if ((volNum === 0 && n.volNum !== null) || (volNum > 0 && n.volNum !== volNum)) continue;
          if (
            (n.code && n.code.toUpperCase() === normCode) ||
            nid.toLowerCase() === cleanCode.toLowerCase() ||
            nid.toLowerCase() === `v${volNum}-${cleanCode.toLowerCase().replace(/\./g, '-')}`
          ) {
            found = n;
            break;
          }
        }
        if (!found) {
          return errorToolResult(
            `Bagian "${section_code}" tidak ditemukan pada ${rootNode.title}. Gunakan list_story_bible_volumes untuk melihat kode bagian yang tersedia.`
          );
        }
        targetNode = found;
      }

      // Untuk Volume 8 penuh tanpa section_code, lewati 550 kartu bab individual agar ringkas (gunakan list_chapter_cards / get_chapter_outline untuk kartu bab)
      const skipCards = volNum === 8 && targetNode.id === 'v8';
      const fullMarkdown = renderNodeMarkdown(doc, targetNode.id, {
        hideAuditLogs: hide_audit_logs,
        skipCardChildren: skipCards
      });

      const truncated = fullMarkdown.length > max_chars;
      const contentText = truncated ? fullMarkdown.slice(0, max_chars) + '\n\n[... Dipotong sesuai batas max_chars. Gunakan section_code spesifik untuk membaca sub-bagian selanjutnya ...]' : fullMarkdown;

      return jsonToolResult({
        nodeId: targetNode.id,
        volume: volNum,
        code: targetNode.volNum && targetNode.code ? `V${targetNode.volNum}.${targetNode.code}` : (targetNode.vol ? `V${targetNode.vol}` : 'KENDALI'),
        title: targetNode.title,
        totalWords: targetNode.totalWords || targetNode.words || 0,
        skippedIndividualChapterCards: skipCards,
        truncated,
        totalChars: fullMarkdown.length,
        markdown: contentText
      });
    }
  );

  /* 4. search_canon */
  server.registerTool(
    'search_canon',
    {
      title: 'Pencarian Kanon Global',
      description: 'Mencari istilah, tokoh, aturan dunia, peristiwa linimasa, kode rujukan (misal V1.D, V5.C), atau kartu bab di seluruh Story Bible v1.18.',
      inputSchema: z.object({
        query: z.string().min(1).describe('Kata kunci, nama tokoh, lokasi, istilah kanon, atau kode bagian yang dicari.'),
        scope: z
          .enum(['all', 'sections', 'paragraphs', 'cards', 'timeline'])
          .optional()
          .describe('Cakupan pencarian (default: "all").'),
        volume: z
          .number()
          .int()
          .min(1)
          .max(10)
          .optional()
          .describe('Opsional: batasi pencarian pada nomor Volume tertentu (1–10).'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Jumlah hasil maksimum yang dikembalikan (default: 20, maks: 50).')
      }),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async ({ query, scope = 'all', volume, limit = 20 }) => {
      const doc = await getParsedCanonDoc(env, helpers);
      const q = query.trim().toLowerCase();
      const results = [];

      if (scope === 'all' || scope === 'sections') {
        for (const nid of doc.order) {
          if (results.length >= limit && scope === 'sections') break;
          const n = doc.nodes[nid];
          if (n.card) continue;
          if (volume && n.volNum !== volume) continue;
          const codeStr = n.volNum ? `v${n.volNum}${n.code ? '.' + n.code : ''}` : '';
          if ((n.title || '').toLowerCase().includes(q) || codeStr.toLowerCase().includes(q)) {
            results.push({
              type: 'section',
              nodeId: n.id,
              volume: n.volNum,
              code: n.volNum ? `V${n.volNum}${n.code ? '.' + n.code : ''}` : 'KENDALI',
              title: n.title,
              totalWords: n.totalWords || n.words || 0,
              snippet: (n.lines || [])
                .map((l) => TWParser.unescapeMd(l.trim()))
                .filter(Boolean)
                .slice(0, 2)
                .join(' ')
                .slice(0, 280)
            });
            if (results.length >= limit * 2) break;
          }
        }
      }

      if (scope === 'all' || scope === 'cards') {
        if (!volume || volume === 8) {
          for (const c of doc.cards) {
            const hay = `${c.id} ${c.title} ${c.fields.waktu || ''} ${c.fields.fokus || ''} ${c.fields.tokoh || ''} ${c.fields.worldbuilding || ''}`.toLowerCase();
            if (hay.includes(q)) {
              results.push({
                type: 'chapter_card',
                chapterId: c.id,
                arc: c.arc,
                year: c.year,
                title: c.title,
                waktu: c.fields.waktu || '',
                fokus: c.fields.fokus || '',
                tokoh: c.fields.tokoh || ''
              });
              if (results.length >= limit * 2) break;
            }
          }
        }
      }

      if (scope === 'all' || scope === 'timeline') {
        if (!volume || volume === 7) {
          for (const yr of doc.years) {
            for (const ev of yr.events) {
              const plain = TWParser.unescapeMd(ev.raw);
              if (plain.toLowerCase().includes(q) || String(yr.year) === q) {
                results.push({
                  type: 'timeline_event',
                  volume: 7,
                  year: yr.year,
                  date: ev.date,
                  tag: ev.tag,
                  event: plain
                });
                if (results.length >= limit * 2) break;
              }
            }
          }
        }
      }

      if (scope === 'all' || scope === 'paragraphs') {
        for (const p of doc.paragraphs) {
          const n = doc.nodes[p.node];
          if (!n || n.card) continue;
          if (volume && n.volNum !== volume) continue;
          if (p.text.toLowerCase().includes(q)) {
            results.push({
              type: 'paragraph',
              nodeId: n.id,
              volume: n.volNum,
              code: n.volNum ? `V${n.volNum}${n.code ? '.' + n.code : ''}` : 'KENDALI',
              sectionTitle: n.title,
              snippet: p.text.slice(0, 360)
            });
            if (results.length >= limit * 3) break;
          }
        }
      }

      return jsonToolResult({
        query,
        scope,
        volumeFilter: volume || null,
        returnedCount: Math.min(limit, results.length),
        results: results.slice(0, limit)
      });
    }
  );

  /* 5. get_chapter_outline */
  server.registerTool(
    'get_chapter_outline',
    {
      title: 'Outline Bab & Rangkaian Naratif (V8)',
      description: 'Mengambil outline detail 10 bidang kanon untuk satu bab (N001–N550) beserta konteks bab sebelum/sesudahnya, atau mengambil daftar 16 rangkaian utama (Arc B.1–B.16).',
      inputSchema: z.object({
        chapter_id: z
          .string()
          .optional()
          .describe('ID bab, misalnya "N001", "N063", atau angka "63". Jika dikosongkan, mengembalikan outline rangkaian (Arc).'),
        arc_index: z
          .number()
          .int()
          .min(1)
          .max(16)
          .optional()
          .describe('Opsional: nomor rangkaian utama V8.B (1–16) untuk melihat ringkasan rangkaian beserta daftar babnya.')
      }),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async ({ chapter_id, arc_index }) => {
      const [doc, ws] = await Promise.all([
        getParsedCanonDoc(env, helpers),
        helpers.readWorkspaceFromKv(env)
      ]);

      if (chapter_id && chapter_id.trim()) {
        const cid = normalizeChapterId(chapter_id);
        if (!cid || !doc.cardMap[cid]) {
          return errorToolResult(`Kartu bab "${chapter_id}" tidak ditemukan. Gunakan rentang N001 hingga N550.`);
        }
        const card = doc.cardMap[cid];
        const arcObj = card.arc ? doc.arcs.find((a) => a.index === card.arc) : null;
        const prevCard = card.num > 1 ? doc.cardMap['N' + String(card.num - 1).padStart(3, '0')] : null;
        const nextCard = card.num < doc.cards.length ? doc.cardMap['N' + String(card.num + 1).padStart(3, '0')] : null;
        const meta = (ws.chapterMeta && ws.chapterMeta[cid]) || { status: 'belum', wordCount: 0, gates: {} };

        return jsonToolResult({
          chapterId: card.id,
          number: card.num,
          title: card.title,
          group: card.group,
          year: card.year,
          targetWords: card.target,
          arc: arcObj
            ? {
                index: arcObj.index,
                code: `V8.B.${arcObj.index}`,
                range: `N${String(arcObj.from).padStart(3, '0')}–N${String(arcObj.to).padStart(3, '0')}`,
                years: arcObj.years,
                title: arcObj.title,
                summary: arcObj.summary
              }
            : null,
          outlineFields: {
            waktuDanRuang: card.fields.waktu || '',
            rujukanDanTarget: card.fields.sumber || '',
            fokusBab: card.fields.fokus || '',
            emosiDanTensi: card.fields.emosi || '',
            komediAtauJeda: card.fields.jeda || '',
            rujukanWorldbuilding: card.fields.worldbuilding || '',
            tokohTerlibat: card.fields.tokoh || '',
            tokohBerdialog: card.fields.dialog || '',
            kedudukanDanPorsiTokoh: card.fields.porsi || '',
            endingDanSambungan: card.fields.ending || ''
          },
          extraNotes: card.extra || [],
          resolvedCanonReferences: resolveCrossRefsInText(doc, `${card.fields.worldbuilding || ''} ${card.fields.sumber || ''}`),
          continuityContext: {
            previousChapter: prevCard
              ? { id: prevCard.id, title: prevCard.title, ending: prevCard.fields.ending || '' }
              : null,
            nextChapter: nextCard
              ? { id: nextCard.id, title: nextCard.title, waktu: nextCard.fields.waktu || '', fokus: nextCard.fields.fokus || '' }
              : null
          },
          writingStatus: meta
        });
      }

      if (arc_index) {
        const arc = doc.arcs.find((a) => a.index === arc_index);
        if (!arc) {
          return errorToolResult(`Rangkaian B.${arc_index} tidak ditemukan (tersedia 1–16).`);
        }
        const chapters = doc.cards
          .filter((c) => c.num >= arc.from && c.num <= arc.to)
          .map((c) => ({
            id: c.id,
            title: c.title,
            year: c.year,
            waktu: c.fields.waktu || '',
            fokus: c.fields.fokus || '',
            status: (ws.chapterMeta && ws.chapterMeta[c.id] && ws.chapterMeta[c.id].status) || 'belum'
          }));

        return jsonToolResult({
          arc: {
            index: arc.index,
            code: `V8.B.${arc.index}`,
            range: `N${String(arc.from).padStart(3, '0')}–N${String(arc.to).padStart(3, '0')}`,
            years: arc.years,
            title: arc.title,
            summary: arc.summary,
            chapterCount: chapters.length
          },
          chapters
        });
      }

      return jsonToolResult({
        totalArcs: doc.arcs.length,
        totalChapters: doc.cards.length,
        arcs: doc.arcs.map((a) => ({
          index: a.index,
          code: `V8.B.${a.index}`,
          range: `N${String(a.from).padStart(3, '0')}–N${String(a.to).padStart(3, '0')}`,
          years: a.years,
          title: a.title,
          chapterCount: a.to - a.from + 1,
          summary: a.summary
        }))
      });
    }
  );

  /* 6. list_chapter_cards */
  server.registerTool(
    'list_chapter_cards',
    {
      title: 'Daftar & Filter 550 Kartu Bab',
      description: 'Menyaring dan menampilkan daftar kartu bab (N001–N550) berdasarkan rangkaian (arc 1–16), tahun linimasa (2005–2026), status naskah, rentang nomor bab, atau kata kunci.',
      inputSchema: z.object({
        arc: z.number().int().min(1).max(16).optional().describe('Filter berdasarkan nomor Rangkaian V8.B (1–16).'),
        year: z.number().int().min(2005).max(2026).optional().describe('Filter berdasarkan tahun linimasa cerita (2005–2026).'),
        status: z
          .enum(['all', 'belum', 'kerangka', 'draf', 'revisi', 'lulus'])
          .optional()
          .describe('Filter berdasarkan status penulisan naskah (default: "all").'),
        from_chapter: z.number().int().min(1).max(550).optional().describe('Nomor bab awal (1–550).'),
        to_chapter: z.number().int().min(1).max(550).optional().describe('Nomor bab akhir (1–550).'),
        query: z.string().optional().describe('Kata kunci pencarian pada judul, fokus, tokoh, atau waktu bab.'),
        limit: z.number().int().min(1).max(100).optional().describe('Jumlah kartu maksimum yang dikembalikan (default: 35, maks: 100).'),
        offset: z.number().int().min(0).optional().describe('Offset paginasi (default: 0).')
      }),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async ({ arc, year, status = 'all', from_chapter, to_chapter, query, limit = 35, offset = 0 }) => {
      const [doc, ws] = await Promise.all([
        getParsedCanonDoc(env, helpers),
        helpers.readWorkspaceFromKv(env)
      ]);
      const metaMap = ws.chapterMeta || {};
      const q = String(query || '').trim().toLowerCase();

      const matched = doc.cards.filter((c) => {
        const meta = metaMap[c.id] || { status: 'belum', wordCount: 0 };
        if (arc !== undefined && c.arc !== arc) return false;
        if (year !== undefined && c.year !== year) return false;
        if (status !== 'all' && meta.status !== status) return false;
        if (from_chapter !== undefined && c.num < from_chapter) return false;
        if (to_chapter !== undefined && c.num > to_chapter) return false;
        if (q) {
          const hay = `${c.id} ${c.title} ${c.fields.fokus || ''} ${c.fields.tokoh || ''} ${c.fields.waktu || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const slice = matched.slice(offset, offset + limit).map((c) => {
        const meta = metaMap[c.id] || { status: 'belum', wordCount: 0, gates: {}, updatedAt: null };
        const gatesPassed = Object.values(meta.gates || {}).filter(Boolean).length;
        return {
          id: c.id,
          num: c.num,
          title: c.title,
          arc: c.arc,
          year: c.year,
          waktu: c.fields.waktu || '',
          fokus: c.fields.fokus || '',
          tokoh: c.fields.tokoh || '',
          targetWords: c.target,
          status: meta.status || 'belum',
          manuscriptWords: meta.wordCount || 0,
          gatesPassed,
          updatedAt: meta.updatedAt || null
        };
      });

      return jsonToolResult({
        totalMatched: matched.length,
        offset,
        limit,
        returnedCount: slice.length,
        cards: slice
      });
    }
  );

  /* 7. read_chapter */
  server.registerTool(
    'read_chapter',
    {
      title: 'Baca Naskah Bab & Catatan Serah Terima',
      description: 'Membaca naskah bab aktual yang tersimpan di Cloud KV (N001–N550), lengkap dengan metrik kata, daftar adegan, catatan serah terima antarbab (V8.E.3), catatan penulis, dan kartu kanon bab tersebut.',
      inputSchema: z.object({
        chapter_id: z.string().describe('ID bab yang ingin dibaca, misalnya "N001" atau "1".'),
        include_card: z
          .boolean()
          .optional()
          .describe('Sertakan 10 bidang kartu kanon V8 untuk bab ini (default: true).'),
        include_snapshots_meta: z
          .boolean()
          .optional()
          .describe('Sertakan daftar metadata snapshot revisi bab (default: true).')
      }),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async ({ chapter_id, include_card = true, include_snapshots_meta = true }) => {
      const cid = normalizeChapterId(chapter_id);
      if (!cid) {
        return errorToolResult('Format chapter_id tidak valid. Gunakan format seperti "N001" hingga "N550".');
      }

      const [doc, ws, rawChapter] = await Promise.all([
        getParsedCanonDoc(env, helpers),
        helpers.readWorkspaceFromKv(env),
        env.TW_KV.get(`chapter:${cid}`, 'json')
      ]);

      const card = doc.cardMap[cid] || null;
      if (!card && !rawChapter) {
        return errorToolResult(`Bab ${cid} tidak ditemukan dalam registri 550 kartu bab maupun penyimpanan naskah.`);
      }

      const prevId = card && card.num > 1 ? 'N' + String(card.num - 1).padStart(3, '0') : null;
      const prevChapterRaw = prevId ? await env.TW_KV.get(`chapter:${prevId}`, 'json') : null;

      const chapter = rawChapter && typeof rawChapter === 'object'
        ? rawChapter
        : {
            id: cid,
            title: card ? card.title : '',
            timelineNote: card ? (card.fields.waktu || '') : '',
            content: '',
            handoverNote: '',
            authorNote: '',
            snapshots: [],
            updatedAt: null
          };

      const meta = (ws.chapterMeta && ws.chapterMeta[cid]) || {
        status: chapter.content && chapter.content.trim() ? 'draf' : 'belum',
        wordCount: 0,
        gates: {},
        updatedAt: chapter.updatedAt || null
      };

      const metrics = extractDraftMetrics(chapter.content || '', card);
      const hasManuscriptContent = Boolean(chapter.content && chapter.content.trim());
      const result = {
        chapterId: cid,
        canonicalTitle: card ? card.title : chapter.title,
        manuscriptTitle: chapter.title || (card ? card.title : ''),
        timelineNote: chapter.timelineNote || (card ? card.fields.waktu || '' : ''),
        status: meta.status || 'belum',
        manuscriptStatus: hasManuscriptContent ? (meta.status || 'draf') : 'BELUM_TERSEDIA',
        manuscriptNotice: hasManuscriptContent
          ? null
          : `Naskah bab ${cid} belum tersedia di penyimpanan aktif (0 kata).`,
        updatedAt: chapter.updatedAt || meta.updatedAt || null,
        hasManuscriptContent,
        metrics,
        gatesChecklist: EDITORIAL_GATES.map((g) => ({
          code: g.code,
          title: g.title,
          passed: Boolean(meta.gates && meta.gates[g.key])
        })),
        previousChapterHandover: prevId
          ? {
              previousChapterId: prevId,
              handoverNote: (prevChapterRaw && prevChapterRaw.handoverNote) || '',
              canonicalEndingAnchor: (doc.cardMap[prevId] && doc.cardMap[prevId].fields.ending) || ''
            }
          : null,
        handoverNoteForNextChapter: chapter.handoverNote || '',
        authorNote: chapter.authorNote || '',
        content: chapter.content || ''
      };

      if (include_card && card) {
        result.canonicalCard = {
          arc: card.arc,
          group: card.group,
          year: card.year,
          targetWords: card.target,
          fields: card.fields
        };
      }

      if (include_snapshots_meta) {
        result.snapshots = Array.isArray(chapter.snapshots)
          ? chapter.snapshots.map((s, idx) => ({
              index: idx,
              label: s.label || '',
              words: s.words || 0
            }))
          : [];
      }

      return jsonToolResult(result);
    }
  );

  /* 8. get_editorial_guidelines */
  server.registerTool(
    'get_editorial_guidelines',
    {
      title: 'Pedoman Gaya Prosa & Standar Editorial (Volume 9)',
      description: 'Mengambil pedoman penulisan resmi Volume 9 Story Bible v1.18: suara novel, dialog, POV terbatas, dramaturgi sepak bola, sapaan bahasa, alur kerja co-writer, 5 Gerbang Kelulusan V9.K, Kendali Diksi D-01–D-28 (V9.M), dan Kehidupan Adegan E-01–E-23 (V9.N).',
      inputSchema: z.object({
        topic: z
          .enum([
            'all',
            'overview',
            'voice',
            'dialogue',
            'pov',
            'staging',
            'football',
            'science_business',
            'media_celebrity',
            'address_terms',
            'workflow',
            'gates_v9k',
            'diction_v9m',
            'scene_life_v9n'
          ])
          .optional()
          .describe('Topik spesifik pedoman Volume 9 (default: "all").'),
        section_code: z
          .string()
          .optional()
          .describe('Opsional: kode sub-bagian Volume 9 spesifik seperti "A", "K", "M", atau "N".')
      }),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async ({ topic = 'all', section_code }) => {
      const doc = await getParsedCanonDoc(env, helpers);
      const topicToCode = {
        overview: 'v9-a',
        voice: 'v9-b',
        dialogue: 'v9-c',
        pov: 'v9-d',
        staging: 'v9-e',
        football: 'v9-f',
        science_business: 'v9-g',
        media_celebrity: 'v9-h',
        address_terms: 'v9-i',
        workflow: 'v9-j',
        gates_v9k: 'v9-k',
        diction_v9m: 'v9-m',
        scene_life_v9n: 'v9-n'
      };

      let targetNodeId = 'v9';
      if (section_code && section_code.trim()) {
        const clean = section_code.trim().replace(/^v9\./i, '').toLowerCase().replace(/\./g, '-');
        const candidate = `v9-${clean}`;
        if (doc.nodes[candidate]) {
          targetNodeId = candidate;
        } else {
          return errorToolResult(`Sub-bagian Volume 9 "${section_code}" tidak ditemukan (tersedia A hingga N).`);
        }
      } else if (topic !== 'all' && topicToCode[topic]) {
        targetNodeId = topicToCode[topic];
      }

      if (!doc.nodes[targetNodeId]) {
        return errorToolResult('Bagian Volume 9 tidak ditemukan di Story Bible.');
      }

      const markdown = renderNodeMarkdown(doc, targetNodeId, { hideAuditLogs: true });
      return jsonToolResult({
        volume: 9,
        nodeId: targetNodeId,
        title: doc.nodes[targetNodeId].title,
        fiveEditorialGatesSummary: EDITORIAL_GATES,
        markdown
      });
    }
  );

  /* 9. get_audit_results */
  server.registerTool(
    'get_audit_results',
    {
      title: 'Hasil Audit Struktur Story Bible & Audit Editorial Bab',
      description: 'Menjalankan pemeriksaan audit struktur Story Bible (skor kesehatan, daftar temuan heading/kode/rujukan/kartu bab) serta opsional mengaudit naskah bab tertentu terhadap aturan diksi V9.M dan target kata V9.K.',
      inputSchema: z.object({
        chapter_id: z
          .string()
          .optional()
          .describe('Opsional: ID bab (misal "N001") jika ingin menjalankan audit diksi V9.M & kelengkapan 5 gerbang pada naskah bab tersebut.'),
        severity: z
          .enum(['all', 'error', 'warn', 'info'])
          .optional()
          .describe('Filter tingkat keparahan temuan struktur Story Bible (default: "all").'),
        issue_type: z
          .string()
          .optional()
          .describe('Opsional: filter jenis temuan (misal "rujukan-putus", "lompat-level", "hierarki-kode", "kartu-tidak-lengkap").'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe('Jumlah maksimum temuan audit yang ditampilkan (default: 50).')
      }),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async ({ chapter_id, severity = 'all', issue_type, limit = 50 }) => {
      const [doc, ws] = await Promise.all([
        getParsedCanonDoc(env, helpers),
        helpers.readWorkspaceFromKv(env)
      ]);

      const health = computeHealthScore(doc.issues);
      const byType = {};
      for (const iss of doc.issues || []) {
        byType[iss.type] = (byType[iss.type] || 0) + 1;
      }

      const filteredIssues = (doc.issues || [])
        .filter((i) => {
          if (severity !== 'all' && i.sev !== severity) return false;
          if (issue_type && i.type !== issue_type.trim()) return false;
          return true;
        })
        .slice(0, limit)
        .map((i) => {
          const node = i.node ? doc.nodes[i.node] : null;
          return {
            severity: i.sev,
            type: i.type,
            nodeId: i.node,
            sectionTitle: node ? node.title : null,
            volume: node ? node.volNum : null,
            message: i.msg,
            detail: i.detail
          };
        });

      let chapterAudit = null;
      if (chapter_id && chapter_id.trim()) {
        const cid = normalizeChapterId(chapter_id);
        if (!cid || !doc.cardMap[cid]) {
          return errorToolResult(`Bab "${chapter_id}" tidak ditemukan dalam registri N001–N550.`);
        }
        const card = doc.cardMap[cid];
        const rawCh = await env.TW_KV.get(`chapter:${cid}`, 'json');
        const content = (rawCh && rawCh.content) || '';
        const metrics = extractDraftMetrics(content, card);
        const dictionFindings = analyzeChapterDiction(content);
        const meta = (ws.chapterMeta && ws.chapterMeta[cid]) || { status: 'belum', gates: {} };

        chapterAudit = {
          chapterId: cid,
          title: card.title,
          status: meta.status || 'belum',
          wordCount: metrics.wordCount,
          targetWords: card.target,
          meetsWordTargetV9K2: metrics.meetsMinimumTarget,
          hasHandoverNoteV9K5: Boolean(rawCh && rawCh.handoverNote && rawCh.handoverNote.trim()),
          dictionFindingsCount: dictionFindings.length,
          dictionFindings,
          gatesStatus: EDITORIAL_GATES.map((g) => ({
            code: g.code,
            title: g.title,
            checkedByAuthor: Boolean(meta.gates && meta.gates[g.key])
          }))
        };
      }

      const integrity = auditStructuralIntegrity(doc);
      const versionInfo = validateCanonVersion(doc, { sourceKind: 'cloud_kv' });
      return jsonToolResult({
        canonVersion: versionInfo.canonVersion,
        canonRevisionId: versionInfo.canonRevisionId,
        reconciliationRequired: versionInfo.reconciliationRequired,
        storyBibleAudit: {
          ...health,
          countsByType: byType,
          explanation: integrity.explanation,
          returnedIssuesCount: filteredIssues.length,
          issues: filteredIssues
        },
        chapterAudit
      });
    }
  );

  /* 10. get_project_checkpoint */
  server.registerTool(
    'get_project_checkpoint',
    {
      title: 'Checkpoint Kerja & Konteks Co-Writer',
      description: 'Mengambil posisi kerja terkini penulis (bab terakhir yang dikerjakan, catatan serah terima bab sebelumnya, bab berikutnya yang perlu ditulis, progres rangkaian aktif, dan daftar rujukan kanon tersemat).',
      inputSchema: z.object({
        chapter_id: z
          .string()
          .optional()
          .describe('Opsional: fokuskan checkpoint pada bab tertentu (default: bab terakhir aktif di ruang kerja).')
      }),
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: READ_ONLY_TOOL_META
    },
    async ({ chapter_id }) => {
      const [doc, ws] = await Promise.all([
        getParsedCanonDoc(env, helpers),
        helpers.readWorkspaceFromKv(env)
      ]);

      const metaMap = ws.chapterMeta || {};
      const activeId = (chapter_id ? normalizeChapterId(chapter_id) : null) || ws.lastChapter || 'N001';
      const activeCard = doc.cardMap[activeId] || doc.cards[0];

      const prevId = activeCard.num > 1 ? 'N' + String(activeCard.num - 1).padStart(3, '0') : null;
      const nextId = activeCard.num < doc.cards.length ? 'N' + String(activeCard.num + 1).padStart(3, '0') : null;

      const [activeDraft, prevDraft] = await Promise.all([
        env.TW_KV.get(`chapter:${activeCard.id}`, 'json'),
        prevId ? env.TW_KV.get(`chapter:${prevId}`, 'json') : Promise.resolve(null)
      ]);

      // Cari bab pertama yang belum selesai ('belum' atau 'kerangka')
      let nextUnwrittenCard = null;
      for (const c of doc.cards) {
        const st = (metaMap[c.id] && metaMap[c.id].status) || 'belum';
        if (st === 'belum' || st === 'kerangka') {
          nextUnwrittenCard = c;
          break;
        }
      }

      const activeArc = activeCard.arc ? doc.arcs.find((a) => a.index === activeCard.arc) : null;
      let arcProgress = null;
      if (activeArc) {
        let doneInArc = 0;
        for (let n = activeArc.from; n <= activeArc.to; n++) {
          const id = 'N' + String(n).padStart(3, '0');
          const st = metaMap[id] && metaMap[id].status;
          if (st === 'draf' || st === 'revisi' || st === 'lulus') doneInArc++;
        }
        const totalInArc = activeArc.to - activeArc.from + 1;
        arcProgress = {
          index: activeArc.index,
          code: `V8.B.${activeArc.index}`,
          title: activeArc.title,
          years: activeArc.years,
          range: `N${String(activeArc.from).padStart(3, '0')}–N${String(activeArc.to).padStart(3, '0')}`,
          writtenCount: doneInArc,
          totalChapters: totalInArc,
          percent: Math.round((doneInArc / totalInArc) * 100)
        };
      }

      const pinnedReferences = (ws.pinnedRefs || []).map((pid) => {
        const n = doc.nodes[pid];
        return {
          nodeId: pid,
          volume: n ? n.volNum : null,
          code: n && n.volNum ? `V${n.volNum}${n.code ? '.' + n.code : ''}` : null,
          title: n ? n.title : pid
        };
      });

      const recentActivity = (ws.recentChapters || []).map((rid) => {
        const c = doc.cardMap[rid];
        const m = metaMap[rid] || {};
        return {
          chapterId: rid,
          title: c ? c.title : '',
          status: m.status || 'belum',
          wordCount: m.wordCount || 0,
          updatedAt: m.updatedAt || null
        };
      });

      const activeMeta = metaMap[activeCard.id] || { status: 'belum', wordCount: 0, gates: {} };
      return jsonToolResult({
        checkpointChapter: {
          id: activeCard.id,
          title: activeCard.title,
          year: activeCard.year,
          status: activeMeta.status || 'belum',
          wordCount: activeDraft && activeDraft.content ? TWParser.countWords(activeDraft.content) : (activeMeta.wordCount || 0),
          targetWords: activeCard.target,
          handoverNote: (activeDraft && activeDraft.handoverNote) || '',
          authorNote: (activeDraft && activeDraft.authorNote) || '',
          updatedAt: (activeDraft && activeDraft.updatedAt) || activeMeta.updatedAt || null,
          outline: activeCard.fields,
          resolvedCanonReferences: resolveCrossRefsInText(doc, activeCard.fields.worldbuilding || '')
        },
        previousChapterContext: prevId
          ? {
              id: prevId,
              title: doc.cardMap[prevId] ? doc.cardMap[prevId].title : '',
              endingAnchor: doc.cardMap[prevId] ? doc.cardMap[prevId].fields.ending || '' : '',
              handoverNote: (prevDraft && prevDraft.handoverNote) || ''
            }
          : null,
        immediateNextChapter: nextId && doc.cardMap[nextId]
          ? {
              id: nextId,
              title: doc.cardMap[nextId].title,
              waktu: doc.cardMap[nextId].fields.waktu || '',
              fokus: doc.cardMap[nextId].fields.fokus || ''
            }
          : null,
        nextUnwrittenChapterInQueue: nextUnwrittenCard
          ? {
              id: nextUnwrittenCard.id,
              title: nextUnwrittenCard.title,
              arc: nextUnwrittenCard.arc,
              waktu: nextUnwrittenCard.fields.waktu || '',
              fokus: nextUnwrittenCard.fields.fokus || ''
            }
          : null,
        activeArcProgress: arcProgress,
        pinnedCanonReferences: pinnedReferences,
        recentChapters: recentActivity
      });
    }
  );

  return server;
}

function normalizeMcpPostRequest(request) {
  const accept = request.headers.get('Accept') || '';
  if (accept.includes('application/json') && accept.includes('text/event-stream')) {
    return request;
  }
  const headers = new Headers(request.headers);
  headers.set('Accept', 'application/json, text/event-stream');
  return new Request(request, { headers });
}

function withMcpCors(response) {
  const headers = new Headers(response.headers);
  const cors = oauthCorsHeaders();
  for (const [k, v] of Object.entries(cors)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  headers.delete('Access-Control-Allow-Origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export async function handleMcpHttpRequest(request, env, ctx, authInfo, helpers) {
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: oauthCorsHeaders() });
  }

  // Stateless Streamable HTTP (sesuai spesifikasi MCP §2.1.3 & Cloudflare Workers stateless pattern):
  // Kembalikan 405 pada GET/DELETE agar tidak membuka koneksi SSE gantung tanpa batas waktu.
  if (method === 'GET' || method === 'DELETE') {
    return new Response(JSON.stringify({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method Not Allowed: Server MCP ini berjalan dalam mode stateless Streamable HTTP (gunakan POST).' },
      id: null
    }), {
      status: 405,
      headers: oauthCorsHeaders({
        Allow: 'POST, OPTIONS',
        'Content-Type': 'application/json; charset=utf-8'
      })
    });
  }

  if (method !== 'POST') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: oauthCorsHeaders({ Allow: 'POST, OPTIONS' })
    });
  }

  const normalizedReq = normalizeMcpPostRequest(request);
  const factory = () => buildTheWorldMcpServer(env, helpers);

  if (await isLegacyRequest(normalizedReq)) {
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    });
    const server = factory();
    await server.connect(transport);
    try {
      const response = await transport.handleRequest(normalizedReq, { authInfo });
      return withMcpCors(response);
    } finally {
      const closePromise = server.close().catch(() => {});
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(closePromise);
      else await closePromise;
    }
  }

  const modernHandler = createMcpHandler(factory, {
    legacy: 'reject'
  });
  const response = await modernHandler.fetch(normalizedReq, { authInfo });
  return withMcpCors(response);
}
