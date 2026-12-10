'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const DATA_DIR = process.env.NODE_ENV === 'test' && process.env.TW_TEST_DATA_DIR
  ? path.resolve(process.env.TW_TEST_DATA_DIR) : path.join(ROOT, 'data');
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
  '/js/ai-control-center.js': '/js/ai-control-center.js',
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

const BACKEND_APP_VERSION = process.env.BACKEND_APP_VERSION || 'v1.32-ai-intelligence-foundation';
let backupCreatedThisSession = false;
let cachedAiRuntimePromise = null;
let cachedIntelligencePromise = null;
let cachedOfflineBenchmarkPromise = null;
let cachedParsedBible = { mtimeMs: 0, md: '', doc: null };
const chapterJobs = new Map();

async function getAiRuntime() {
  if (!cachedAiRuntimePromise) {
    cachedAiRuntimePromise = (async () => {
      const TWParser = require('./js/parser.js');
      const [engine, providers, orch, gateway, smoke] = await Promise.all([
        import('./worker/canon-knowledge-engine.js'),
        import('./worker/ai-providers.js'),
        import('./worker/ai-orchestrator.js'),
        import('./worker/ai-security-gateway.js'),
        import('./worker/ai-smoke.js')
      ]);
      return {
        TWParser,
        engine,
        providers,
        gateway,
        smoke,
        service: orch.createAiAgentService({ requireDistributedStoreForLive: true, enforceHardBudgetCeilings: true })
      };
    })();
  }
  return cachedAiRuntimePromise;
}

function hasLocalIntelligence() {
  const environment = String(process.env.ENVIRONMENT || process.env.CLOUDFLARE_ENV || 'local').trim().toLowerCase();
  return process.env.NODE_ENV !== 'production' && ['local', 'dev', 'development', 'test'].includes(environment);
}

async function getLocalIntelligence() {
  if (!cachedIntelligencePromise) {
    cachedIntelligencePromise = (async () => {
      const [rt, knowledge, context, profiles, runtime, storage, roles, models] = await Promise.all([
        getAiRuntime(), import('./worker/intelligence-fixtures.js'), import('./worker/intelligence-context.js'),
        import('./worker/agent-profiles.js'), import('./local/collaboration-runtime.mjs'),
        import('./local/intelligence-store.mjs'), import('./local/specialized-agents.mjs'), import('./local/chapter-model-config.mjs')
      ]);
      const store = await knowledge.createSyntheticKnowledgeStore();
      const db = storage.openIntelligenceStore(process.env.TW_INTELLIGENCE_DB || path.join(DATA_DIR, 'intelligence', 'workflow.sqlite'));
      const authorized = new WeakMap();
      return {
        store, context, profiles, knowledge, runtime, roles, models,
        workflow: runtime.createCollaborationRuntime({ db, knowledge: store, service: rt.service, env: process.env,
          authorizeOwner: (token) => authorized.get(token),
          fullChapterFixtures: { N030: fs.readFileSync(path.join(ROOT, 'local', 'fixtures', 'n030-full-chapter.md'), 'utf8').trim() } }),
        issueOwnerAuthorization: (auth) => {
          const token = {};
          authorized.set(token, { id: auth.user.email, type: 'AUTHENTICATED_OWNER' });
          return token;
        },
        readiness: () => {
          const { md, doc } = loadLocalBibleParsed(rt.TWParser);
          const version = rt.engine.validateCanonVersion(doc, { sourceKind: 'local_fixture', rawMarkdown: md });
          const nodes = doc?.nodes ?? {};
          const detectedVolumes = Array.from({ length: 10 }, (_, i) => i + 1).filter((number) => nodes['v' + number]);
          const sha256 = md ? crypto.createHash('sha256').update(md).digest('hex') : null;
          const baselineHash = '54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092';
          const manuscripts = fs.readdirSync(CHAPTERS_DIR).filter((name) => /^N\d{3}\.json$/.test(name))
            .map((name) => readLocalChapter(name.slice(0, 4))).filter((chapter) => chapter?.content?.trim());
          return {
            status: 'INCOMPLETE', projectId: 'the-world', requiredCanonVersion: knowledge.REQUIRED_CANON_VERSION,
            detectedCanonVersion: version.canonVersion ?? null,
            integrity: { status: sha256 === baselineHash ? 'MATCHES_BASELINE_SHA256' : 'NOT_VERIFIED', sha256,
              authority: 'OFFICIAL_REGISTRY_IMPORT_PENDING' },
            detectedVolumes, importedVolumes: [], missingVolumes: Array.from({ length: 10 }, (_, i) => i + 1),
            outlineCoverage: { expected: 550, detectedChapterCards: doc?.cards?.length ?? 0, approvedOutlineImported: false },
            manuscriptCoverage: { detectedRecords: manuscripts.length, approvedImported: 0 },
            flkrCoverage: { sectionDetected: rt.engine.loadFlkrContext(doc).status === 'RESOLVED',
              approvedCategories: 0, expected: 95 },
            styleAndDictionCoverage: { styleDetected: !!nodes['v9-b'], dictionDetected: !!nodes['v9-m'], officialImport: false },
            unresolvedSourceConflicts: { status: 'NOT_EVALUATED', records: [] }
          };
        }
      };
    })().catch((error) => {
      cachedIntelligencePromise = null;
      throw error;
    });
  }
  return cachedIntelligencePromise;
}

function createLocalIntelligenceTask(values, projectId) {
  const targetChapter = values.targetChapter ?? 'N001';
  const contextMode = values.contextMode ?? 'FULL_PRODUCTION';
  const quickAgent = contextMode === 'QUICK_ASSIST'
    ? values.quickAgent ?? (values.agentId === 'AGT-04' ? 'AGT-04' : 'AGT-02') : undefined;
  return {
    projectId, taskId: crypto.randomUUID(), targetChapter, contextMode,
    operation: contextMode === 'QUICK_ASSIST' ? (quickAgent === 'AGT-04' ? 'LINE_EDIT' : 'WORDING') : 'NEW_CHAPTER',
    materialChange: false, sceneAnchor: values.sceneAnchor, quickAgent, generationMode: values.generationMode, sourceWorkflowId: values.sourceWorkflowId,
    editorMode: values.editorMode, editorAnchor: values.editorAnchor, authorAnchor: values.authorAnchor,
    revisionBase: values.revisionBase, requestedIntents: values.requestedIntents
  };
}

function loadLocalBibleParsed(TWParser) {
  if (!fs.existsSync(BIBLE_PATH)) return { md: '', doc: null };
  const stat = fs.statSync(BIBLE_PATH);
  if (cachedParsedBible.doc && cachedParsedBible.mtimeMs === stat.mtimeMs) {
    return { md: cachedParsedBible.md, doc: cachedParsedBible.doc };
  }
  const md = fs.readFileSync(BIBLE_PATH, 'utf8');
  const doc = TWParser.parse(md);
  cachedParsedBible = { mtimeMs: stat.mtimeMs, md, doc };
  return { md, doc };
}

function readLocalChapter(cid) {
  const file = path.join(CHAPTERS_DIR, `${cid}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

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

    if (String(process.env.ENVIRONMENT || process.env.CLOUDFLARE_ENV || '').trim().toLowerCase() === 'staging' ||
        String(process.env.SYNTHETIC_ONLY || '').trim().toLowerCase() === 'true') {
      return sendJson(res, 503, { ok: false, code: 'STAGING_WORKER_REQUIRED', error: 'Use the staging Worker with Cloudflare Access.' });
    }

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
        appVersion: '1.36.0',
        intelligenceRelease: 'v1.36-benchmark-ready',
        phase: 'phase5c-r3-closure',
        environment: process.env.ENVIRONMENT || 'local',
        syntheticOnly: process.env.SYNTHETIC_ONLY === 'true',
        backendVersion: BACKEND_APP_VERSION,
        intelligenceFoundation: hasLocalIntelligence(),
        assetDeliveryMode: 'local_disk',
        bibleStorageMode: 'local_fixture_only',
        githubRuntimeBibleFetch: false,
        frontendAssetRef: 'local-workspace',
        immutableAssetsConfigured: false,
        aiControlDbBound: false,
        oauthDiagnosticsEnabled: process.env.MCP_OAUTH_DIAGNOSTICS === '1',
        mcpEnabled: false,
        mcpToolsCount: 10,
        aiProviderStatus: 'NOT_CONFIGURED',
        authRequired: auth.authRequired,
        googleConfigured: auth.googleConfigured,
        googleOwnerConfigured: auth.googleOwnerConfigured,
        pinAllowed: !(process.env.PIN_AUTH_DISABLED === 'true' || process.env.SYNTHETIC_ONLY === 'true'),
        pinConfigured: auth.pinConfigured,
        unlocked: auth.unlocked,
        authMethod: auth.authMethod,
        user: auth.user,
        hasBible,
        updatedAt
      }, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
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
        const existingWs = readWorkspace();
        writeWorkspace({
          ...DEFAULT_WORKSPACE,
          ...(data && typeof data === 'object' ? data : {}),
          settings: {
            ...DEFAULT_WORKSPACE.settings,
            ...((data && data.settings) || {})
          },
          ...(existingWs && existingWs.aiConfig ? { aiConfig: existingWs.aiConfig } : {})
        });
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

    if (pathname.startsWith('/api/ai-agent')) {
      const clientVersion = String(req.headers['x-tw-frontend-version'] || '').trim();
      if (clientVersion && clientVersion !== BACKEND_APP_VERSION) {
        return sendJson(res, 426, {
          ok: false,
          code: 'VERSION_MISMATCH',
          error: `Versi frontend (${clientVersion}) tidak sinkron dengan backend (${BACKEND_APP_VERSION}).`,
          expectedBackendVersion: BACKEND_APP_VERSION,
          receivedFrontendVersion: clientVersion
        }, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
      }
    }

    if (/^\/api\/ai-agent\/intelligence(?:\/(?:run|review|control|history|detail|artifact|chapter-progress))?$/.test(pathname)) {
      if (!hasLocalIntelligence()) return sendJson(res, 404, { ok: false, code: 'INTELLIGENCE_LOCAL_ONLY' });
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      const inspect = pathname === '/api/ai-agent/intelligence' && req.method === 'GET';
      const history = req.method === 'GET' && /\/(?:history|detail|artifact|chapter-progress)$/.test(pathname);
      const mutation = req.method === 'POST' && /\/(?:run|review|control)$/.test(pathname);
      if (!inspect && !history && !mutation) return sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED' });
      if (mutation && !checkCsrfRequest(req, origin)) {
        return sendJson(res, 403, { ok: false, code: 'CSRF_REJECTED', error: 'Permintaan lintas origin ditolak.' });
      }
      try {
        const rt = await getLocalIntelligence();
        const actorKey = auth.user?.email || req.socket.remoteAddress || 'local';
        const sourceModes = ['SYNTHETIC', 'ACTUAL'];
        const query = reqUrl.searchParams;
        if (history) {
          if (pathname.endsWith('/history')) return sendJson(res, 200, { workflows: rt.workflow.list(actorKey) });
          if (pathname.endsWith('/chapter-progress')) {
            const id = query.get('runId');
            const progress = rt.workflow.chapterProgress(id, actorKey);
            return sendJson(res, 200, progress.active && !chapterJobs.has(id) ? {
              ...progress, active: false, status: 'RECOVERY_REQUIRED',
              block: { code: 'CHAPTER_JOB_INTERRUPTED', reason: 'Proses penulisan terhenti. Checkpoint terakhir tetap tersimpan.' }
            } : progress);
          }
          if (pathname.endsWith('/artifact')) return sendJson(res, 200,
            rt.workflow.getArtifact(query.get('runId'), actorKey, query.get('ref')));
          return sendJson(res, 200, rt.workflow.view(query.get('runId'), actorKey));
        }
        if (inspect) {
          const search = reqUrl.searchParams;
          const sourceMode = search.get('sourceMode') || 'SYNTHETIC';
          if (!sourceModes.includes(sourceMode)) {
            return sendJson(res, 400, { ok: false, code: 'SOURCE_MODE_INVALID', error: 'Mode sumber tidak valid.' });
          }
          const readiness = rt.readiness();
          const task = createLocalIntelligenceTask(Object.fromEntries(search), sourceMode === 'SYNTHETIC' ? rt.store.projectId : readiness.projectId);
          rt.context.normalizeContextTask(task);
          const agentId = search.get('agentId') || 'AGT-02';
          rt.profiles.getAgent(agentId);
          const profile = rt.roles.SPECIALIZED_PROFILES[agentId];
          const contextPackage = sourceMode === 'SYNTHETIC' ? await rt.context.compileContext(rt.store, task, agentId) : null;
          return sendJson(res, 200, { ok: true, profile, sourceMode, task, readiness, contextPackage,
            profiles: Object.values(rt.profiles.AGENT_REGISTRY).map(({ agentId, role }) => ({ agentId, role })),
            runtime: 'IMPLEMENTED_LOCAL', release: rt.runtime.RELEASE,
            specificationStatus: profile.specificationStatus, executionMode: 'PREVIEW',
            recentWorkflows: rt.workflow.list(actorKey), ownerAuthenticated: !!auth.user?.email && auth.user.canWrite,
            validationStatus: contextPackage?.validationStatus || 'BLOCKED',
            missingContext: contextPackage?.missingContext || ['Snapshot resmi v1.19 belum diimpor.'],
            semanticRetrieval: 'DEFERRED', realModel: 'NOT_YET_VALIDATED', paidInference: 'BLOCKED'
          });
        }
        const body = JSON.parse(await readBody(req, 8192));
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return sendJson(res, 400, { ok: false, code: 'INVALID_REQUEST', error: 'Payload harus berupa objek.' });
        }
        if (pathname.endsWith('/review')) {
          if (!auth.user?.email || !auth.user.canWrite) {
            return sendJson(res, 403, { ok: false, code: 'OWNER_APPROVAL_REQUIRED', error: 'Review memerlukan akun Project Owner.' });
          }
          return sendJson(res, 200, rt.workflow.decide({
            runId: body.runId, decision: body.decision, artifactVersion: body.artifactVersion,
            artifactHash: body.artifactHash, artifactId: body.artifactId, gateId: body.gateId, snapshotId: body.snapshotId,
            expectedVersion: body.expectedVersion, actorKey, authorization: rt.issueOwnerAuthorization(auth)
          }));
        }
        if (pathname.endsWith('/control')) {
          const step = body.action === 'STEP';
          const action = step ? 'RESUME' : body.action;
          rt.workflow.control(body.runId, actorKey, action, body.expectedVersion);
          const result = action === 'RESUME' ? await rt.workflow.advance(body.runId, {
            actorKey, workspace: readWorkspace(), limit: step ? 1 : 64
          }) : rt.workflow.view(body.runId, actorKey);
          return sendJson(res, 200, result);
        }
        const requestKey = req.headers['idempotency-key'];
        if (requestKey !== undefined && (typeof requestKey !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(requestKey))) {
          return sendJson(res, 400, { ok: false, code: 'IDEMPOTENCY_KEY_INVALID', error: 'Idempotency key tidak sah.' });
        }
        if (Object.hasOwn(body, 'command')) {
          const match = typeof body.command === 'string' && /^mulai\s+menulis\s+bab\s+(\d{1,3})[.!]?$/iu.exec(body.command.trim());
          const chapter = Number(match?.[1]);
          if (Object.keys(body).length !== 1 || !match || chapter < 1 || chapter > 550) {
            return sendJson(res, 400, { ok: false, code: 'CHAPTER_COMMAND_INVALID', error: 'Gunakan “Mulai menulis Bab” diikuti nomor 1–550.' });
          }
          const task = { ...createLocalIntelligenceTask({ targetChapter: 'N' + String(chapter).padStart(3, '0'),
            contextMode: 'FULL_PRODUCTION', generationMode: 'FULL_CHAPTER' }, rt.store.projectId),
            chapterCommand: true, chapterConfiguration: rt.models.CHAPTER_TRIAL };
          const id = rt.workflow.start(task, { actorKey, requestKey });
          const progress = rt.workflow.chapterProgress(id, actorKey);
          if (progress.status === 'RECEIVED' && !chapterJobs.has(id)) {
            const job = new Promise((resolve) => setImmediate(resolve)).then(() => rt.workflow.advance(id, { actorKey, workspace: readWorkspace() }))
              .catch((error) => rt.workflow.failChapterCommand(id, actorKey, error))
              .catch(() => console.warn('Unable to record a chapter workflow interruption.'))
              .finally(() => chapterJobs.delete(id));
            chapterJobs.set(id, job);
          }
          return sendJson(res, 202, progress);
        }
        if (Object.keys(body).some((key) => !['targetChapter', 'contextMode', 'sceneAnchor', 'quickAgent', 'defer', 'generationMode',
          'sourceWorkflowId', 'editorMode', 'editorAnchor', 'authorAnchor', 'revisionBase', 'requestedIntents'].includes(key))) {
          return sendJson(res, 400, { ok: false, code: 'INTELLIGENCE_CLIENT_OVERRIDE_FORBIDDEN', error: 'Gunakan hanya bab, mode, anchor adegan dan agent Quick Assist.' });
        }
        const task = createLocalIntelligenceTask(body, rt.store.projectId);
        if (body.generationMode !== undefined && !rt.roles.SPECIALIZED_PROFILES['AGT-02'].authorizedTaskTypes.includes(body.generationMode)) {
          return sendJson(res, 400, { ok: false, code: 'GENERATION_MODE_INVALID', error: 'Mode generasi tidak dikenal.' });
        }
        if (body.sourceWorkflowId !== undefined && (typeof body.sourceWorkflowId !== 'string' ||
            !/^[a-f0-9-]{36}$/.test(body.sourceWorkflowId))) {
          return sendJson(res, 400, { ok: false, code: 'INVALID_WORKFLOW_ID', error: 'ID workflow tidak sah.' });
        }
        for (const anchor of [body.editorAnchor, body.authorAnchor]) {
          if (anchor !== undefined && (!anchor || typeof anchor !== 'object' || Array.isArray(anchor) ||
            Object.keys(anchor).length !== 3 || !Number.isSafeInteger(anchor.start) ||
            !Number.isSafeInteger(anchor.end) || anchor.start < 0 || anchor.end <= anchor.start ||
            !/^[0-9a-f]{64}$/.test(anchor.hash))) {
            return sendJson(res, 400, { ok: false, code: 'EDITOR_SCOPE_INVALID', error: 'Anchor revisi tidak sah.' });
          }
        }
        if (body.authorAnchor !== undefined && (body.generationMode !== 'TARGETED_REVISION' || !body.revisionBase)) {
          return sendJson(res, 400, { ok: false, code: 'AUTHOR_REVISION_SCOPE', error: 'Anchor Author memerlukan revisi terarah dan base.' });
        }
        if (body.revisionBase !== undefined && (!body.sourceWorkflowId || !body.revisionBase ||
            Object.keys(body.revisionBase).length !== 3 || !/^[a-f0-9-]{36}$/.test(body.revisionBase.id) ||
            !Number.isSafeInteger(body.revisionBase.version) || !/^[0-9a-f]{64}$/.test(body.revisionBase.hash))) {
          return sendJson(res, 400, { ok: false, code: 'AUTHOR_REVISION_BASE_STALE', error: 'Referensi revisi tidak sah.' });
        }
        const result = await rt.workflow.runSimulation(task, { actorKey, workspace: readWorkspace(),
          requestKey, defer: body.defer === true });
        return sendJson(res, result.status === 'BLOCKED' ? 422 : 200, result);
      } catch (error) {
        const status = error.status || (error instanceof SyntaxError ? 400 : 500);
        return sendJson(res, status, { ok: false, code: error.code || 'INTELLIGENCE_REQUEST_FAILED',
          error: status < 500 ? error.message : 'Server tidak dapat menjalankan intelligence foundation.' });
      }
    }

    if (pathname === '/api/ai-agent/config') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      const rt = await getAiRuntime();
      if (req.method === 'GET') {
        const ws = readWorkspace();
        const summary = await rt.service.getConfigSummary(ws, process.env);
        return sendJson(res, 200, summary, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
      }
      if (req.method === 'PUT') {
        if (auth.authRequired && !checkCsrfRequest(req, origin)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
        }
        const raw = await readBody(req, 256 * 1024);
        const body = JSON.parse(raw || '{}');
        try {
          rt.gateway.inspectClientPolicyTampering(body, {
            source: 'local_http:/api/ai-agent/config',
            rejectKeys: [
              'verifiedByServer',
              'pricing',
              'strictZdrProviders',
              'configOverride',
              'reservationTtlMs',
              'experimentKey',
              'isSmokeTest'
            ]
          });
        } catch (err) {
          return sendJson(res, (err && err.status) || 403, {
            ok: false,
            code: (err && err.code) || 'CLIENT_POLICY_OVERRIDE_FORBIDDEN',
            error: err && err.message ? err.message : 'Override kebijakan klien ditolak.'
          }, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
        }
        const ws = readWorkspace();
        ws.aiConfig = rt.providers.sanitizeAiConfig(body, ws.aiConfig, {
          enforceHardBudgetCeilings: true,
          enforceExperimentPrivacyPolicy: true,
          env: process.env
        });
        writeWorkspace(ws);
        const summary = await rt.service.getConfigSummary(ws, process.env);
        return sendJson(res, 200, {
          ...summary,
          savedAt: new Date().toISOString()
        }, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
      }
      return sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    }

    if (pathname === '/api/ai-agent/history' && req.method === 'GET') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      const rt = await getAiRuntime();
      const hist = await rt.service.getActivityHistory({ env: process.env });
      return sendJson(res, 200, hist, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
    }

    if (pathname === '/api/ai-agent/audit-report' && req.method === 'GET') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      const rt = await getAiRuntime();
      const { md, doc } = loadLocalBibleParsed(rt.TWParser);
      if (!doc) return sendJson(res, 404, { ok: false, error: 'Story Bible lokal belum ditemukan.' });
      return sendJson(res, 200, {
        ok: true,
        version: rt.engine.validateCanonVersion(doc, { sourceKind: 'local_fixture', rawMarkdown: md }),
        integrity: rt.engine.auditStructuralIntegrity(doc)
      });
    }

    if (pathname === '/api/ai-agent/emergency-stop' && req.method === 'POST') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (auth.authRequired && !checkCsrfRequest(req, origin)) {
        return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
      }
      const rt = await getAiRuntime();
      const raw = await readBody(req, 64 * 1024);
      const body = JSON.parse(raw || '{}');
      const active = Boolean(body && body.active);
      const ws = readWorkspace();
      ws.aiConfig = rt.providers.sanitizeAiConfig(
        { ...(ws.aiConfig || {}), emergencyStop: active },
        ws.aiConfig,
        { enforceHardBudgetCeilings: true, enforceExperimentPrivacyPolicy: true, env: process.env }
      );
      writeWorkspace(ws);
      const stopRes = await rt.service.setEmergencyStop(active, {
        updatedBy: (auth.user && auth.user.email) || 'local',
        env: process.env
      });
      const summary = await rt.service.getConfigSummary(ws, process.env);
      return sendJson(res, 200, { ...stopRes, summary }, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
    }

    if (pathname === '/api/ai-agent/test-connection' && req.method === 'POST') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (auth.authRequired && !checkCsrfRequest(req, origin)) {
        return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
      }
      const rt = await getAiRuntime();
      const raw = await readBody(req, 64 * 1024);
      const body = JSON.parse(raw || '{}');
      const ws = readWorkspace();
      const result = await rt.service.testConnection({
        providerId: body && typeof body.providerId === 'string' ? body.providerId : undefined,
        explicitConsent: Boolean(body && body.explicitConsent === true),
        workspace: ws,
        env: process.env
      });
      return sendJson(res, result.status, result.payload);
    }

    if (pathname === '/api/ai-agent/models' && req.method === 'GET') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      const rt = await getAiRuntime();
      const ws = readWorkspace();
      const providerId = reqUrl.searchParams.get('provider') || undefined;
      const result = await rt.service.discoverModels({
        providerId,
        workspace: ws,
        env: process.env
      });
      return sendJson(res, result.status, result.payload);
    }

    if (pathname === '/api/ai-agent/benchmark/offline') {
      if (!hasLocalIntelligence()) return sendJson(res, 404, { ok: false, code: 'BENCHMARK_LOCAL_ONLY' });
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED' });
      if (!['GET', 'POST'].includes(req.method)) return sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED' });
      if (req.method === 'POST' && !checkCsrfRequest(req, origin)) {
        return sendJson(res, 403, { ok: false, code: 'CSRF_REJECTED', error: 'Permintaan lintas origin ditolak.' });
      }
      try {
        const { openOfflineBenchmarkLab, planOfflineBenchmarkBudget } = await import('./local/offline-benchmark-lab.mjs');
        if (!cachedOfflineBenchmarkPromise) {
          cachedOfflineBenchmarkPromise = Promise.resolve().then(() => openOfflineBenchmarkLab(
            process.env.TW_OFFLINE_BENCHMARK_DB || path.join(DATA_DIR, 'intelligence', 'offline-benchmark.sqlite')
          )).catch((error) => { cachedOfflineBenchmarkPromise = null; throw error; });
        }
        const lab = await cachedOfflineBenchmarkPromise;
        const actor = auth.user?.email || req.socket.remoteAddress || 'local';
        const reviewer = !!auth.user?.email && auth.user.canWrite;
        if (req.method === 'GET') return sendJson(res, 200, { ...lab.getDashboard(actor), reviewer });

        const body = JSON.parse(await readBody(req, 8192));
        const fields = new Map([
          ['run', ['split']], ['pair', ['runId', 'fixtureId']], ['review', ['id', 'pairHash', 'preference', 'scores']],
          ['budget', ['inputTokens', 'outputTokens', 'extraTokens', 'trials', 'inputMicrosPerMillion', 'outputMicrosPerMillion', 'prior', 'smoke', 'outcomeCertain']],
          ['reveal', ['id']], ['literary-reference', ['fixtureId']], ['study', ['fixtureId']],
          ['segment-review', ['fixtureId', 'artifactHash', 'artifactVersion', 'rubricVersion', 'sourceSnapshot', 'segmentId', 'scores', 'reviewMode']],
          ['qualification', ['reviewId']]
        ]);
        const allowed = fields.get(body?.action);
        if (!allowed || Object.keys(body).some((key) => key !== 'action' && !allowed.includes(key))) {
          return sendJson(res, 400, { ok: false, code: 'BENCHMARK_OFFLINE_ACTION_INVALID' });
        }
        if (body.action === 'run') return sendJson(res, 200, lab.run(actor, body.split));
        if (body.action === 'budget') return sendJson(res, 200, planOfflineBenchmarkBudget(body));
        if (!reviewer) return sendJson(res, 403, { ok: false, code: 'BENCHMARK_REVIEW_AUTH_REQUIRED' });
        if (body.action === 'pair') return sendJson(res, 200, lab.openPair(actor, body.runId, body.fixtureId));
        if (body.action === 'review') return sendJson(res, 200, lab.recordReview(actor, body));
        if (body.action === 'reveal') return sendJson(res, 200, lab.revealPair(actor, body.id));
        if (body.action === 'literary-reference') return sendJson(res, 200, lab.referenceFor(actor, body.fixtureId));
        if (body.action === 'segment-review') {
          if (!Number.isSafeInteger(body.artifactVersion) || typeof body.rubricVersion !== 'string') {
            return sendJson(res, 400, { ok: false, code: 'BENCHMARK_SEGMENT_BINDING' });
          }
          return sendJson(res, 200, lab.recordSegmentReview(actor, body));
        }
        if (body.action === 'study') return sendJson(res, 200, await lab.runStudy(actor, body.fixtureId));
        return sendJson(res, 200, lab.recordQualificationDisposition(actor, body.reviewId));
      } catch (error) {
        return sendJson(res, error.status || (error instanceof SyntaxError ? 400 : 500), {
          ok: false, code: error.code || 'BENCHMARK_OFFLINE_ERROR',
          error: error.status < 500 ? error.message : 'Benchmark offline tidak dapat diproses.'
        });
      }
    }

    if (pathname === '/api/ai-agent/benchmark' && req.method === 'POST') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (auth.authRequired && !checkCsrfRequest(req, origin)) {
        return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
      }
      const rt = await getAiRuntime();
      const raw = await readBody(req, 64 * 1024);
      const body = JSON.parse(raw || '{}');
      let cleanBenchmark = null;
      try {
        cleanBenchmark = rt.gateway.sanitizeClientBenchmarkBody(body || {}, process.env);
      } catch (err) {
        return sendJson(res, (err && err.status) || 403, {
          ok: false,
          code: (err && err.code) || 'CLIENT_POLICY_OVERRIDE_FORBIDDEN',
          error: err && err.message ? err.message : 'Payload benchmark ditolak gateway.'
        }, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
      }
      const ws = readWorkspace();
      const actorKey = (auth.user && auth.user.email) || req.socket.remoteAddress || 'local';
      const result = await rt.service.runBenchmark({
        candidates: cleanBenchmark.candidates,
        suite: cleanBenchmark.suite,
        includeNegativeControls: cleanBenchmark.includeNegativeControls,
        caseIds: cleanBenchmark.caseIds,
        idempotencyKey: cleanBenchmark.idempotencyKey,
        requestBody: body || {},
        actorKey,
        workspace: ws,
        env: process.env
      });
      return sendJson(res, result.status, result.payload, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
    }

    if (pathname === '/api/ai-agent/smoke' && req.method === 'POST') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (auth.authRequired && !checkCsrfRequest(req, origin)) {
        return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
      }
      const rt = await getAiRuntime();
      const raw = await readBody(req, 64 * 1024);
      const body = JSON.parse(raw || '{}');
      let cleanSmoke = null;
      try {
        cleanSmoke = rt.gateway.sanitizeClientSmokeBody(body || {}, process.env);
      } catch (err) {
        return sendJson(res, (err && err.status) || 403, {
          ok: false,
          code: (err && err.code) || 'CLIENT_POLICY_OVERRIDE_FORBIDDEN',
          error: err && err.message ? err.message : 'Payload smoke test ditolak gateway.'
        }, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
      }
      const ws = readWorkspace();
      const actorKey = (auth.user && auth.user.email) || req.socket.remoteAddress || 'local';
      const smokeRes = await rt.smoke.runOpenRouterSmokePlan({
        env: process.env,
        config: ws.aiConfig,
        requestBody: body || {},
        explicitOwnerApproval: Boolean(cleanSmoke.explicitOwnerApproval),
        modelId: cleanSmoke.targetModel,
        actorKey,
        idempotencyKey: cleanSmoke.idempotencyKey || ''
      });
      return sendJson(
        res,
        smokeRes.status || (smokeRes.ok ? 200 : 400),
        smokeRes.payload || smokeRes,
        { 'X-TW-Backend-Version': BACKEND_APP_VERSION }
      );
    }

    if (pathname === '/api/ai-agent' && req.method === 'POST') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (auth.authRequired && !checkCsrfRequest(req, origin)) {
        return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
      }
      const rt = await getAiRuntime();
      const raw = await readBody(req, 512 * 1024);
      let body = null;
      try { body = JSON.parse(raw || '{}'); } catch { body = null; }
      const { md, doc } = loadLocalBibleParsed(rt.TWParser);
      const ws = readWorkspace();
      const actorKey = (auth.user && auth.user.email) || req.socket.remoteAddress || 'local';
      const controller = new AbortController();
      req.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });

      const result = await rt.service.handleAgentRequest({
        body,
        actorKey,
        doc,
        rawMarkdown: md,
        sourceKind: 'local_fixture',
        workspace: ws,
        loadChapter: async (cid) => readLocalChapter(cid),
        env: process.env,
        signal: controller.signal
      });
      return sendJson(res, result.status, result.payload, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
    }

    if (pathname === '/api/ai-agent/reconcile' && req.method === 'GET') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      const rt = await getAiRuntime();
      const limit = Math.max(1, Math.min(200, Number(reqUrl.searchParams.get('limit') || 50) || 50));
      const list = await rt.service.getPendingReconciliations({ limit });
      return sendJson(res, 200, list, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
    }

    if (pathname === '/api/ai-agent/reconcile' && req.method === 'POST') {
      const auth = getLocalAuthStatus(req);
      if (!auth.unlocked) {
        return sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', error: 'Autentikasi diperlukan.' });
      }
      if (auth.authRequired && !checkCsrfRequest(req, origin)) {
        return sendJson(res, 403, { ok: false, error: 'Permintaan lintas origin ditolak.' });
      }
      const rt = await getAiRuntime();
      const raw = await readBody(req, 64 * 1024);
      let body = null;
      try { body = JSON.parse(raw || '{}'); } catch { body = null; }
      if (!body || typeof body !== 'object' || !body.reservationId) {
        return sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: 'reservationId wajib disertakan untuk rekonsiliasi.' });
      }
      const result = await rt.service.reconcileReservation({
        reservationId: String(body.reservationId).trim(),
        reconciliationId: typeof body.reconciliationId === 'string' ? body.reconciliationId.trim() : null,
        outcome: typeof body.outcome === 'string' ? body.outcome.trim() : 'settled',
        actualUsd: Number(body.actualUsd || 0),
        estimatedUsd: Number(body.estimatedUsd || 0),
        stagesCompleted: body.stagesCompleted === undefined || body.stagesCompleted === null ? null : Number(body.stagesCompleted),
        stageLedger: Array.isArray(body.stageLedger) ? body.stageLedger : null,
        note: typeof body.note === 'string' ? body.note : '',
        idempotencyStatus: typeof body.idempotencyStatus === 'string' ? body.idempotencyStatus : null
      });
      return sendJson(res, result.status, result.payload, { 'X-TW-Backend-Version': BACKEND_APP_VERSION });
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
      'Cache-Control': 'no-store',
      'X-TW-Backend-Version': BACKEND_APP_VERSION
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
