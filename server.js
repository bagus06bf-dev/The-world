'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const CHAPTERS_DIR = path.join(DATA_DIR, 'chapters');
const BIBLE_PATH = path.join(DATA_DIR, 'bible.md');
const BACKUP_PATH = path.join(DATA_DIR, 'bible.backup.md');
const WORKSPACE_PATH = path.join(DATA_DIR, 'workspace.json');
const OWNERS_PATH = path.join(DATA_DIR, 'auth-owners.json');
const PORT = Number(process.env.PORT) || 3456;

const SESSION_COOKIE = 'tw_session';
const OAUTH_STATE_COOKIE = 'tw_oauth_state';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30;
const OAUTH_STATE_TTL_MS = 1000 * 60 * 10;

const oauthStates = new Map();
const sessions = new Map();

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

function sendJson(res, status, obj, extraHeaders = null) {
  const payload = JSON.stringify(obj);
  const headers = Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }, extraHeaders || {});
  res.writeHead(status, headers);
  res.end(payload);
}

function sendRedirect(res, location, cookies = []) {
  const headers = {
    Location: location,
    'Cache-Control': 'no-store'
  };
  if (cookies.length) headers['Set-Cookie'] = cookies;
  res.writeHead(302, headers);
  res.end();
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

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function sha256Base64Url(str) {
  return crypto.createHash('sha256').update(str).digest('base64url');
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
  }
  return out;
}

function buildCookie(name, value, maxAge = SESSION_TTL_SEC) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

function clearCookie(name) {
  return buildCookie(name, '', 0);
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  const e = normalizeEmail(email);
  return e.length >= 5 && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

function isGoogleConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_ID.trim() &&
    process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_CLIENT_SECRET.trim()
  );
}

function getEnvAllowedEmails() {
  const raw = String(process.env.GOOGLE_ALLOWED_EMAILS || '').trim();
  if (!raw) return [];
  const set = new Set();
  for (const part of raw.split(/[\s,;]+/)) {
    const e = normalizeEmail(part);
    if (isValidEmail(e)) set.add(e);
  }
  return Array.from(set);
}

function readLocalAllowedEmails() {
  try {
    if (!fs.existsSync(OWNERS_PATH)) return [];
    const arr = JSON.parse(fs.readFileSync(OWNERS_PATH, 'utf8'));
    if (!Array.isArray(arr)) return [];
    return Array.from(new Set(arr.map(normalizeEmail).filter(isValidEmail)));
  } catch {
    return [];
  }
}

function writeLocalAllowedEmails(list) {
  const clean = Array.from(new Set((list || []).map(normalizeEmail).filter(isValidEmail)));
  fs.writeFileSync(OWNERS_PATH, JSON.stringify(clean, null, 2), 'utf8');
  return clean;
}

function getLocalAuthStatus(req) {
  const googleConfigured = isGoogleConfigured();
  const requireAuth = process.env.REQUIRE_AUTH === 'true';
  const envEmails = getEnvAllowedEmails();
  const kvEmails = readLocalAllowedEmails();
  const allowedSet = new Set([...envEmails, ...kvEmails]);
  const googleOwnerConfigured = allowedSet.size > 0;

  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  let user = null;
  let unlockedByGoogle = false;

  if (token && sessions.has(token)) {
    const s = sessions.get(token);
    if (s.expiresAt > Date.now()) {
      const canWrite = !requireAuth || !googleOwnerConfigured || allowedSet.has(s.email);
      unlockedByGoogle = allowedSet.has(s.email) || (!requireAuth);
      user = {
        email: s.email,
        name: s.name,
        picture: s.picture || '',
        canWrite
      };
    } else {
      sessions.delete(token);
    }
  }

  return {
    googleConfigured,
    googleOwnerConfigured,
    authRequired: requireAuth,
    pinConfigured: false,
    unlocked: requireAuth ? unlockedByGoogle : true,
    authMethod: user ? 'google' : null,
    user,
    envEmails,
    kvEmails
  };
}

function getRequestOrigin(req) {
  const host = req.headers.host || `127.0.0.1:${PORT}`;
  return `http://${host}`;
}

const server = http.createServer(async (req, res) => {
  try {
    const origin = getRequestOrigin(req);
    const reqUrl = new URL(req.url, origin);
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === '/api/status' && req.method === 'GET') {
      let updatedAt = null;
      let hasBible = false;
      if (fs.existsSync(BIBLE_PATH)) {
        hasBible = true;
        updatedAt = fs.statSync(BIBLE_PATH).mtime.toISOString();
      }
      const auth = getLocalAuthStatus(req);
      return sendJson(res, 200, {
        ok: true,
        mode: auth.authRequired ? 'cloud' : 'disk',
        authRequired: auth.authRequired,
        googleConfigured: auth.googleConfigured,
        googleOwnerConfigured: auth.googleOwnerConfigured,
        pinConfigured: auth.pinConfigured,
        unlocked: auth.unlocked,
        authMethod: auth.authMethod,
        user: auth.user,
        hasBible,
        updatedAt
      });
    }

    if (pathname === '/api/auth/google/login' && req.method === 'GET') {
      if (!isGoogleConfigured()) {
        return sendRedirect(res, '/?auth_error=google_not_configured');
      }
      const state = randomToken(24);
      const codeVerifier = randomToken(32);
      const codeChallenge = sha256Base64Url(codeVerifier);
      const redirectUri = `${origin}/api/auth/google/callback`;
      oauthStates.set(state, { codeVerifier, redirectUri, expiresAt: Date.now() + OAUTH_STATE_TTL_MS });

      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID.trim());
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', 'openid email profile');
      authUrl.searchParams.set('state', state);
      authUrl.searchParams.set('code_challenge', codeChallenge);
      authUrl.searchParams.set('code_challenge_method', 'S256');
      authUrl.searchParams.set('prompt', 'select_account');

      return sendRedirect(res, authUrl.toString(), [buildCookie(OAUTH_STATE_COOKIE, state, 600)]);
    }

    if (pathname === '/api/auth/google/callback' && req.method === 'GET') {
      const clearState = clearCookie(OAUTH_STATE_COOKIE);
      if (!isGoogleConfigured()) {
        return sendRedirect(res, '/?auth_error=google_not_configured', [clearState]);
      }
      const oauthErr = reqUrl.searchParams.get('error');
      if (oauthErr) {
        return sendRedirect(res, '/?auth_error=' + (oauthErr === 'access_denied' ? 'cancelled' : 'oauth_failed'), [clearState]);
      }
      const code = reqUrl.searchParams.get('code') || '';
      const state = reqUrl.searchParams.get('state') || '';
      const cookies = parseCookies(req);
      const saved = oauthStates.get(state);
      oauthStates.delete(state);
      if (!code || !state || cookies[OAUTH_STATE_COOKIE] !== state || !saved || saved.expiresAt < Date.now()) {
        return sendRedirect(res, '/?auth_error=invalid_state', [clearState]);
      }

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID.trim(),
          client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(),
          code,
          code_verifier: saved.codeVerifier,
          grant_type: 'authorization_code',
          redirect_uri: saved.redirectUri
        }).toString()
      });
      if (!tokenRes.ok) return sendRedirect(res, '/?auth_error=token_exchange_failed', [clearState]);
      const tokenJson = await tokenRes.json();
      if (!tokenJson.access_token) return sendRedirect(res, '/?auth_error=token_exchange_failed', [clearState]);

      const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: 'Bearer ' + tokenJson.access_token }
      });
      if (!userRes.ok) return sendRedirect(res, '/?auth_error=userinfo_failed', [clearState]);
      const profile = await userRes.json();
      const email = normalizeEmail(profile && profile.email);
      if (!isValidEmail(email) || !profile.email_verified) {
        return sendRedirect(res, '/?auth_error=unverified_email', [clearState]);
      }

      const envEmails = getEnvAllowedEmails();
      let kvEmails = readLocalAllowedEmails();
      if (envEmails.length === 0 && kvEmails.length === 0) {
        kvEmails = writeLocalAllowedEmails([email]);
      }
      const canWrite = envEmails.includes(email) || kvEmails.includes(email);

      const sessionToken = randomToken(32);
      sessions.set(sessionToken, {
        email,
        name: String(profile.name || email.split('@')[0]),
        picture: typeof profile.picture === 'string' && profile.picture.startsWith('https://') ? profile.picture : '',
        expiresAt: Date.now() + SESSION_TTL_SEC * 1000
      });

      return sendRedirect(res, canWrite ? '/?auth_login=google' : '/?auth_login=readonly', [
        clearState,
        buildCookie(SESSION_COOKIE, sessionToken, SESSION_TTL_SEC)
      ]);
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const cookies = parseCookies(req);
      if (cookies[SESSION_COOKIE]) sessions.delete(cookies[SESSION_COOKIE]);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie(SESSION_COOKIE) });
    }

    if (pathname === '/api/auth/owners') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (req.method === 'GET') {
        return sendJson(res, 200, { ok: true, envEmails: auth.envEmails, kvEmails: auth.kvEmails });
      }
      if (req.method === 'POST') {
        const raw = await readBody(req);
        const body = JSON.parse(raw || '{}');
        const action = String(body.action || '').trim();
        const email = normalizeEmail(body.email);
        if (!isValidEmail(email)) return sendJson(res, 400, { ok: false, error: 'Format alamat email tidak valid.' });
        const kvEmails = readLocalAllowedEmails();
        if (action === 'add') {
          const next = writeLocalAllowedEmails([...kvEmails, email]);
          return sendJson(res, 200, { ok: true, envEmails: auth.envEmails, kvEmails: next });
        }
        if (action === 'remove') {
          const next = writeLocalAllowedEmails(kvEmails.filter((e) => e !== email));
          return sendJson(res, 200, { ok: true, envEmails: auth.envEmails, kvEmails: next });
        }
        return sendJson(res, 400, { ok: false, error: 'Aksi tidak dikenal.' });
      }
    }

    if (pathname === '/api/bible') {
      if (req.method === 'GET') {
        if (!fs.existsSync(BIBLE_PATH)) return sendJson(res, 404, { error: 'bible.md belum ditemukan' });
        const md = fs.readFileSync(BIBLE_PATH, 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(md);
      }
      if (req.method === 'PUT') {
        const auth = getLocalAuthStatus(req);
        if (!auth.unlocked) return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Masuk dengan Google terlebih dahulu.' });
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
        const auth = getLocalAuthStatus(req);
        if (!auth.unlocked) return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Masuk dengan Google terlebih dahulu.' });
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
        const auth = getLocalAuthStatus(req);
        if (!auth.unlocked) return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Masuk dengan Google terlebih dahulu.' });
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
