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
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const SESSION_COOKIE = 'tw_session';
const OAUTH_STATE_COOKIE = 'tw_oauth_state';
const SESSION_TTL_SEC = 60 * 60 * 24 * 7;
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
    theme: 'cyber-hud',
    uiFont: 'jakarta',
    editorFont: 'serif',
    fontSize: 17,
    lineHeight: 1.85,
    radialSide: 'right',
    mobileNavMode: 'radial',
    reducedGlass: false,
    hideRadialInZen: true
  }
};

const STATIC_FILES = {
  '/': '/index.html',
  '/index.html': '/index.html',
  '/css/styles.css': '/css/styles.css',
  '/js/parser.js': '/js/parser.js',
  '/js/studio-meta.js': '/js/studio-meta.js',
  '/js/storage.js': '/js/storage.js',
  '/js/radial-nav.js': '/js/radial-nav.js',
  '/js/bible-view.js': '/js/bible-view.js',
  '/js/cards-view.js': '/js/cards-view.js',
  '/js/writer-engine.js': '/js/writer-engine.js',
  '/js/ai-agent-sim.js': '/js/ai-agent-sim.js',
  '/js/ai-agent-panel.js': '/js/ai-agent-panel.js',
  '/js/writer-view.js': '/js/writer-view.js',
  '/js/app.js': '/js/app.js'
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

let backupCreatedThisSession = false;

function sendJson(res, status, obj, extraHeaders = null) {
  const payload = JSON.stringify(obj);
  const headers = Object.assign({}, SECURITY_HEADERS, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }, extraHeaders || {});
  res.writeHead(status, headers);
  res.end(payload);
}

function sendRedirect(res, location, cookies = []) {
  const headers = Object.assign({}, SECURITY_HEADERS, {
    Location: location,
    'Cache-Control': 'no-store'
  });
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
  return crypto.createHash('sha256').update(String(str || '')).digest('base64url');
}

function timingSafeEqualStr(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  const ha = crypto.createHash('sha256').update(sa).digest();
  const hb = crypto.createHash('sha256').update(sb).digest();
  return sa.length === sb.length && crypto.timingSafeEqual(ha, hb);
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
  return String(email || '')
    .trim()
    .replace(/^["'<]+|[>"']+$/g, '')
    .trim()
    .toLowerCase();
}

function isValidEmail(email) {
  const e = normalizeEmail(email);
  if (e.length < 5 || e.length > 254) return false;
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(e);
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
  for (const part of raw.split(/[\s,;\[\]"']+/)) {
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

function checkCsrfRequest(req, origin) {
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site') return false;
  if (req.headers.origin && req.headers.origin !== origin) return false;
  if (!req.headers.origin && req.headers.referer) {
    try {
      if (new URL(req.headers.referer).origin !== origin) return false;
    } catch {
      return false;
    }
  }
  return req.headers['x-requested-with'] === 'TWStudio';
}

function getLocalAuthStatus(req) {
  const googleConfigured = isGoogleConfigured();
  const requireAuth = process.env.REQUIRE_AUTH === 'true';
  const envEmails = getEnvAllowedEmails();
  const kvEmails = readLocalAllowedEmails();
  const allowedSet = new Set([...envEmails, ...kvEmails]);
  const googleOwnerConfigured = allowedSet.size > 0;

  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE] || '';
  const tokenHash = rawToken ? sha256Base64Url(rawToken) : '';
  let user = null;
  let unlockedByGoogle = false;

  if (tokenHash && sessions.has(tokenHash)) {
    const s = sessions.get(tokenHash);
    const email = normalizeEmail(s.email);
    if (s.expiresAt > Date.now() && allowedSet.has(email)) {
      unlockedByGoogle = true;
      user = {
        email,
        name: s.name,
        picture: s.picture || '',
        canWrite: true
      };
    } else {
      sessions.delete(tokenHash);
    }
  }

  const unlocked = requireAuth ? unlockedByGoogle : true;
  return {
    googleConfigured,
    googleOwnerConfigured,
    authRequired: requireAuth,
    pinConfigured: false,
    unlocked,
    authMethod: unlockedByGoogle ? 'google' : null,
    user: unlocked ? user : null,
    envEmails,
    kvEmails
  };
}

function getRequestOrigin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim() || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `127.0.0.1:${PORT}`;
  return `${proto}://${host}`;
}

function verifyIdTokenClaims(idToken, expectedClientId, expectedNonce) {
  if (typeof idToken !== 'string') return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') return null;
    if (Array.isArray(claims.aud) ? !claims.aud.includes(expectedClientId) : claims.aud !== expectedClientId) return null;
    if (typeof claims.exp !== 'number' || claims.exp <= Math.floor(Date.now() / 1000) - 30) return null;
    if (!claims.sub || claims.email_verified !== true) return null;
    if (!timingSafeEqualStr(String(claims.nonce || ''), expectedNonce)) return null;
    return claims;
  } catch {
    return null;
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const origin = getRequestOrigin(req);
    const reqUrl = new URL(req.url, origin);
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === '/api/status' && req.method === 'GET') {
      const auth = getLocalAuthStatus(req);
      let updatedAt = null;
      let hasBible = false;
      if (auth.unlocked && fs.existsSync(BIBLE_PATH)) {
        hasBible = true;
        updatedAt = fs.statSync(BIBLE_PATH).mtime.toISOString();
      }
      return sendJson(res, 200, {
        ok: true,
        mode: auth.authRequired ? 'cloud' : 'disk',
        storageBackend: 'disk',
        appVersion: '1.20.0',
        mcpEnabled: false,
        mcpToolsCount: 10,
        aiProviderStatus: 'NOT_CONFIGURED',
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
      const nonce = randomToken(24);
      const codeVerifier = randomToken(32);
      const codeChallenge = sha256Base64Url(codeVerifier);
      const redirectUri = `${origin}/api/auth/google/callback`;
      oauthStates.set(sha256Base64Url(state), {
        codeVerifier,
        nonce,
        redirectUri,
        expiresAt: Date.now() + OAUTH_STATE_TTL_MS
      });

      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID.trim());
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', 'openid email profile');
      authUrl.searchParams.set('state', state);
      authUrl.searchParams.set('nonce', nonce);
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
      const stateHash = state ? sha256Base64Url(state) : '';
      const saved = stateHash ? oauthStates.get(stateHash) : null;
      if (stateHash) oauthStates.delete(stateHash);

      if (
        !code ||
        !state ||
        !cookies[OAUTH_STATE_COOKIE] ||
        !timingSafeEqualStr(state, cookies[OAUTH_STATE_COOKIE]) ||
        !saved ||
        saved.expiresAt < Date.now()
      ) {
        return sendRedirect(res, '/?auth_error=invalid_state', [clearState]);
      }

      const clientId = process.env.GOOGLE_CLIENT_ID.trim();
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(),
          code,
          code_verifier: saved.codeVerifier,
          grant_type: 'authorization_code',
          redirect_uri: saved.redirectUri
        }).toString()
      });
      if (!tokenRes.ok) return sendRedirect(res, '/?auth_error=token_exchange_failed', [clearState]);
      const tokenJson = await tokenRes.json();
      if (!tokenJson.access_token || !tokenJson.id_token) {
        return sendRedirect(res, '/?auth_error=token_exchange_failed', [clearState]);
      }

      const idClaims = verifyIdTokenClaims(tokenJson.id_token, clientId, saved.nonce);
      if (!idClaims) return sendRedirect(res, '/?auth_error=invalid_token', [clearState]);

      const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: 'Bearer ' + tokenJson.access_token }
      });
      if (!userRes.ok) return sendRedirect(res, '/?auth_error=userinfo_failed', [clearState]);
      const profile = await userRes.json();
      if (!profile || String(profile.sub || '') !== String(idClaims.sub)) {
        return sendRedirect(res, '/?auth_error=invalid_token', [clearState]);
      }

      const email = normalizeEmail(profile.email || idClaims.email);
      if (!isValidEmail(email) || profile.email_verified !== true) {
        return sendRedirect(res, '/?auth_error=unverified_email', [clearState]);
      }

      const envEmails = getEnvAllowedEmails();
      const kvEmails = readLocalAllowedEmails();
      const allowedSet = new Set([...envEmails, ...kvEmails]);
      if (!allowedSet.has(email)) {
        return sendRedirect(res, '/?auth_error=unauthorized_email', [clearState, clearCookie(SESSION_COOKIE)]);
      }

      const sessionToken = randomToken(32);
      sessions.set(sha256Base64Url(sessionToken), {
        email,
        name: String(profile.name || email.split('@')[0]),
        picture: typeof profile.picture === 'string' && profile.picture.startsWith('https://') ? profile.picture : '',
        expiresAt: Date.now() + SESSION_TTL_SEC * 1000
      });

      return sendRedirect(res, '/?auth_login=google', [
        clearState,
        buildCookie(SESSION_COOKIE, sessionToken, SESSION_TTL_SEC)
      ]);
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      if (!checkCsrfRequest(req, origin)) {
        return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
      }
      const cookies = parseCookies(req);
      if (cookies[SESSION_COOKIE]) sessions.delete(sha256Base64Url(cookies[SESSION_COOKIE]));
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
        if (!checkCsrfRequest(req, origin)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
        }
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

    if (pathname.startsWith('/data/')) {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (pathname === '/data/bible.md' && req.method === 'GET') {
        if (!fs.existsSync(BIBLE_PATH)) return sendJson(res, 404, { error: 'bible.md belum ditemukan' });
        const md = fs.readFileSync(BIBLE_PATH, 'utf8');
        res.writeHead(200, Object.assign({}, SECURITY_HEADERS, {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Cache-Control': 'no-store'
        }));
        return res.end(md);
      }
      return sendJson(res, 404, { error: 'Berkas privat tidak ditemukan' });
    }

    if (pathname === '/api/bible') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (req.method === 'GET') {
        if (!fs.existsSync(BIBLE_PATH)) return sendJson(res, 404, { error: 'bible.md belum ditemukan' });
        const md = fs.readFileSync(BIBLE_PATH, 'utf8');
        res.writeHead(200, Object.assign({}, SECURITY_HEADERS, {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Cache-Control': 'no-store'
        }));
        return res.end(md);
      }
      if (req.method === 'PUT') {
        if (auth.authRequired && !checkCsrfRequest(req, origin)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
        }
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
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (req.method === 'GET') {
        return sendJson(res, 200, readWorkspace());
      }
      if (req.method === 'PUT') {
        if (auth.authRequired && !checkCsrfRequest(req, origin)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
        }
        const raw = await readBody(req);
        const data = JSON.parse(raw || '{}');
        writeWorkspace(data);
        return sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
      }
    }

    const chMatch = /^\/api\/chapters\/(N\d{3})$/.exec(pathname);
    if (chMatch) {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      const id = chMatch[1];
      const file = path.join(CHAPTERS_DIR, `${id}.json`);
      if (req.method === 'GET') {
        if (fs.existsSync(file)) {
          const raw = fs.readFileSync(file, 'utf8');
          res.writeHead(200, Object.assign({}, SECURITY_HEADERS, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
          }));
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
        if (auth.authRequired && !checkCsrfRequest(req, origin)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
        }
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

    /* Static frontend files (Allowlist ketat — mencegah kebocoran berkas internal) */
    const mappedFile = STATIC_FILES[pathname];
    if (!mappedFile || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404, Object.assign({}, SECURITY_HEADERS, { 'Content-Type': 'text/plain; charset=utf-8' }));
      return res.end('Berkas tidak ditemukan');
    }
    const safePath = path.join(ROOT, mappedFile);
    if (!fs.existsSync(safePath)) {
      res.writeHead(404, Object.assign({}, SECURITY_HEADERS, { 'Content-Type': 'text/plain; charset=utf-8' }));
      return res.end('Berkas tidak ditemukan');
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, Object.assign({}, SECURITY_HEADERS, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    }));
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(safePath).pipe(res);
  } catch {
    sendJson(res, 500, { error: 'Terjadi kesalahan server' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`THE WORLD Studio server berjalan di http://${HOST}:${PORT}`);
});
