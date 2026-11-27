'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const CHAPTERS_DIR = path.join(DATA_DIR, 'chapters');
const BIBLE_PATH = path.join(DATA_DIR, 'bible.md');
const BACKUP_PATH = path.join(DATA_DIR, 'bible.backup.md');
const WORKSPACE_PATH = path.join(DATA_DIR, 'workspace.json');
const PORT = Number(process.env.PORT) || 3456;

fs.mkdirSync(CHAPTERS_DIR, { recursive: true });

const DEFAULT_WORKSPACE = {
  chapterMeta: {},
  pinnedRefs: ['v1-d', 'v2-a', 'v7-a', 'v8-a', 'v9-m', 'v9-n'],
  recentChapters: [],
  lastChapter: 'N001',
  settings: {
    hideAuditLogs: true,
    theme: 'dark',
    editorFont: 'serif',
    fontSize: 17
  }
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

let backupCreatedThisSession = false;

function sendJson(res, status, obj) {
  const payload = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

function readBody(req, limitBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('Payload terlalu besar'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function readWorkspace() {
  try {
    if (!fs.existsSync(WORKSPACE_PATH)) return JSON.parse(JSON.stringify(DEFAULT_WORKSPACE));
    const raw = fs.readFileSync(WORKSPACE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_WORKSPACE,
      ...parsed,
      settings: { ...DEFAULT_WORKSPACE.settings, ...(parsed.settings || {}) }
    };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_WORKSPACE));
  }
}

function writeWorkspace(ws) {
  fs.writeFileSync(WORKSPACE_PATH, JSON.stringify(ws, null, 2), 'utf8');
}

function countWords(text) {
  const m = String(text || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu);
  return m ? m.length : 0;
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === '/api/status' && req.method === 'GET') {
      let updatedAt = null;
      let hasBible = false;
      if (fs.existsSync(BIBLE_PATH)) {
        hasBible = true;
        updatedAt = fs.statSync(BIBLE_PATH).mtime.toISOString();
      }
      return sendJson(res, 200, { ok: true, mode: 'disk', hasBible, updatedAt });
    }

    if (pathname === '/api/bible') {
      if (req.method === 'GET') {
        if (!fs.existsSync(BIBLE_PATH)) return sendJson(res, 404, { error: 'bible.md belum ditemukan' });
        const md = fs.readFileSync(BIBLE_PATH, 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(md);
      }
      if (req.method === 'PUT') {
        const md = await readBody(req);
        if (!md || md.trim().length < 20) return sendJson(res, 400, { error: 'Konten story bible tidak valid' });
        if (fs.existsSync(BIBLE_PATH) && !backupCreatedThisSession) {
          fs.copyFileSync(BIBLE_PATH, BACKUP_PATH);
          backupCreatedThisSession = true;
        }
        fs.writeFileSync(BIBLE_PATH, md, 'utf8');
        return sendJson(res, 200, {
          ok: true,
          bytes: Buffer.byteLength(md, 'utf8'),
          savedAt: new Date().toISOString()
        });
      }
    }

    if (pathname === '/api/workspace') {
      if (req.method === 'GET') {
        return sendJson(res, 200, readWorkspace());
      }
      if (req.method === 'PUT') {
        const raw = await readBody(req);
        const data = JSON.parse(raw || '{}');
        writeWorkspace(data);
        return sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
      }
    }

    const chMatch = /^\/api\/chapters\/(N\d{3})$/.exec(pathname);
    if (chMatch) {
      const id = chMatch[1];
      const file = path.join(CHAPTERS_DIR, `${id}.json`);
      if (req.method === 'GET') {
        if (fs.existsSync(file)) {
          const raw = fs.readFileSync(file, 'utf8');
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(raw);
        }
        return sendJson(res, 200, {
          id,
          title: '',
          timelineNote: '',
          content: '',
          handoverNote: '',
          authorNote: '',
          snapshots: [],
          updatedAt: null
        });
      }
      if (req.method === 'PUT') {
        const raw = await readBody(req);
        const chapter = JSON.parse(raw || '{}');
        chapter.id = id;
        chapter.updatedAt = new Date().toISOString();
        fs.writeFileSync(file, JSON.stringify(chapter, null, 2), 'utf8');

        const ws = readWorkspace();
        const prev = ws.chapterMeta[id] || {};
        ws.chapterMeta[id] = {
          status: prev.status || (chapter.content && chapter.content.trim() ? 'draf' : 'belum'),
          gates: prev.gates || {},
          wordCount: countWords(chapter.content),
          updatedAt: chapter.updatedAt
        };
        if (chapter.status) ws.chapterMeta[id].status = chapter.status;
        writeWorkspace(ws);

        return sendJson(res, 200, {
          ok: true,
          id,
          wordCount: ws.chapterMeta[id].wordCount,
          savedAt: chapter.updatedAt
        });
      }
    }

    /* Static files */
    let relPath = pathname === '/' ? '/index.html' : pathname;
    const safePath = path.normalize(path.join(ROOT, relPath));
    if (!safePath.startsWith(ROOT)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Akses ditolak');
    }
    if (!fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Berkas tidak ditemukan');
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(safePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Terjadi kesalahan server' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`THE WORLD Studio server berjalan di http://127.0.0.1:${PORT}`);
});
