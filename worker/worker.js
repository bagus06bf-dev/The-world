import { authStore } from './auth-store.js';
import {
  flowLabel,
  oauthTrace,
  readBrowserTransaction,
  handleDynamicClientRegistration,
  handleOAuthAuthorize,
  handleOAuthConsentGet,
  handleOAuthConsentPost,
  handleOAuthDiscovery,
  handleOAuthRevoke,
  handleOAuthToken,
  randomToken,
  sha256Base64Url,
  timingSafeEqualStrings,
  verifyMcpBearerToken
} from './oauth.js';
import { handleMcpHttpRequest } from './mcp-tools.js';
import TWParser from '../js/parser.js';
import { auditStructuralIntegrity, validateCanonVersion } from './canon-knowledge-engine.js';
import { createDefaultAiConfig, sanitizeAiConfig } from './ai-providers.js';
import { createAiAgentService } from './ai-orchestrator.js';
import { createD1AiControlStore } from './ai-control-store.js';

const BACKEND_APP_VERSION = 'v1.26-phase5a-hardening';
const AI_AGENT_SERVICE = createAiAgentService({ requireDistributedStoreForLive: true });

function getRequestAiControlStore(env) {
  return env && env.AI_CONTROL_DB ? createD1AiControlStore(env.AI_CONTROL_DB) : null;
}

const BIBLE_KEY = 'bible:main';
const BIBLE_META_KEY = 'meta:bible';
const WORKSPACE_KEY = 'workspace:main';
const PIN_KEY = 'auth:pin';
const GOOGLE_OWNERS_KEY = 'auth:google_owners';
const OAUTH_STATE_PREFIX = 'oauth_state:';
const SESSION_PREFIX = 'session:';
const CHAPTER_PREFIX = 'chapter:';

const SESSION_COOKIE_SECURE = '__Host-tw_session';
const SESSION_COOKIE_DEV = 'tw_session';
const OAUTH_STATE_COOKIE_SECURE = '__Host-tw_oauth_state';
const OAUTH_STATE_COOKIE_DEV = 'tw_oauth_state';

const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 hari
const OAUTH_STATE_TTL_SEC = 60 * 10; // 10 menit
const ASSET_MEM_TTL_MS = 60 * 1000; // 60 detik
const PIN_MAX_FAILURES = 5;
const PIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 menit

const GITHUB_RAW_REPO = 'https://raw.githubusercontent.com/bagus06bf-dev/The-world';
const PBKDF2_ITERATIONS = 100000;

const MEMORY_ASSETS = new Map();
const PIN_FAILURES = new Map();

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

const HTML_CSP =
  "default-src 'self'; " +
  "script-src 'self'; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' https://fonts.gstatic.com data:; " +
  "img-src 'self' https://*.googleusercontent.com data: blob:; " +
  "connect-src 'self'; " +
  "frame-ancestors 'none'; " +
  "base-uri 'self'; " +
  "form-action 'self'";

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

const STATIC_ASSETS = {
  '/': { file: '/index.html', type: 'text/html; charset=utf-8', cache: 'no-store', isHtml: true },
  '/index.html': { file: '/index.html', type: 'text/html; charset=utf-8', cache: 'no-store', isHtml: true },
  '/css/styles.css': { file: '/css/styles.css', type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/js/parser.js': { file: '/js/parser.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/studio-meta.js': { file: '/js/studio-meta.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/storage.js': { file: '/js/storage.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/radial-nav.js': { file: '/js/radial-nav.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/bible-view.js': { file: '/js/bible-view.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/cards-view.js': { file: '/js/cards-view.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/writer-engine.js': { file: '/js/writer-engine.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/ai-agent-sim.js': { file: '/js/ai-agent-sim.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/ai-control-center.js': { file: '/js/ai-control-center.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/ai-agent-panel.js': { file: '/js/ai-agent-panel.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/writer-view.js': { file: '/js/writer-view.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/app.js': { file: '/js/app.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' }
};

function withSecurityHeaders(initHeaders = {}, isHtml = false) {
  const headers = new Headers(SECURITY_HEADERS);
  if (isHtml) headers.set('Content-Security-Policy', HTML_CSP);
  for (const [k, v] of Object.entries(initHeaders || {})) {
    if (Array.isArray(v)) {
      for (const item of v) headers.append(k, item);
    } else if (v !== undefined && v !== null) {
      headers.set(k, v);
    }
  }
  return headers;
}

function jsonResponse(data, status = 200, extraHeaders = null) {
  const headers = withSecurityHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(extraHeaders || {})
  });
  return new Response(JSON.stringify(data), { status, headers });
}

function redirectResponse(location, cookies = []) {
  const headers = withSecurityHeaders({
    Location: location,
    'Cache-Control': 'no-store',
    'Set-Cookie': cookies
  });
  return new Response(null, { status: 302, headers });
}

function countWords(text) {
  const m = String(text || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu);
  return m ? m.length : 0;
}

function byteLengthUtf8(str) {
  return new TextEncoder().encode(String(str || '')).byteLength;
}

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeBase64UrlUtf8(b64url) {
  let b64 = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  return new TextDecoder().decode(fromBase64(b64));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function parseCookies(request) {
  const raw = request.headers.get('Cookie') || '';
  const map = {};
  if (!raw) return map;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        map[key] = decodeURIComponent(val);
      } catch {
        map[key] = val;
      }
    }
  }
  return map;
}

function getSessionCookieName(isSecure) {
  return isSecure ? SESSION_COOKIE_SECURE : SESSION_COOKIE_DEV;
}

function getOauthStateCookieName(isSecure) {
  return isSecure ? OAUTH_STATE_COOKIE_SECURE : OAUTH_STATE_COOKIE_DEV;
}

function buildCookie(name, value, { maxAge = SESSION_TTL_SEC, secure = true } = {}) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function clearCookie(name, secure = true) {
  return buildCookie(name, '', { maxAge: 0, secure });
}

function clearAllSessionCookies(isSecure) {
  const out = [clearCookie(SESSION_COOKIE_DEV, isSecure)];
  if (isSecure) out.push(clearCookie(SESSION_COOKIE_SECURE, true));
  return out;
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

function parseEnvAllowedEmails(env) {
  const raw = String((env && env.GOOGLE_ALLOWED_EMAILS) || '').trim();
  if (!raw) return [];
  const set = new Set();
  for (const part of raw.split(/[\s,;\[\]"']+/)) {
    const e = normalizeEmail(part);
    if (isValidEmail(e)) set.add(e);
  }
  return Array.from(set);
}

async function readKvAllowedEmails(env) {
  try {
    const raw = await env.TW_KV.get(GOOGLE_OWNERS_KEY, 'json');
    if (!Array.isArray(raw)) return [];
    const set = new Set();
    for (const item of raw) {
      const e = normalizeEmail(item);
      if (isValidEmail(e)) set.add(e);
    }
    return Array.from(set);
  } catch {
    return [];
  }
}

async function writeKvAllowedEmails(env, emails) {
  const set = new Set();
  for (const item of emails || []) {
    const e = normalizeEmail(item);
    if (isValidEmail(e)) set.add(e);
  }
  const clean = Array.from(set);
  await env.TW_KV.put(GOOGLE_OWNERS_KEY, JSON.stringify(clean));
  return clean;
}

async function isEmailAllowed(email, env) {
  const norm = normalizeEmail(email);
  if (!isValidEmail(norm)) return false;
  const envEmails = parseEnvAllowedEmails(env);
  if (envEmails.includes(norm)) return true;
  const kvEmails = await readKvAllowedEmails(env);
  return kvEmails.includes(norm);
}

function isGoogleConfigured(env) {
  return Boolean(
    env &&
    typeof env.GOOGLE_CLIENT_ID === 'string' &&
    env.GOOGLE_CLIENT_ID.trim() &&
    typeof env.GOOGLE_CLIENT_SECRET === 'string' &&
    env.GOOGLE_CLIENT_SECRET.trim()
  );
}

function getClientIp(request) {
  return String(request.headers.get('CF-Connecting-IP') || 'local').trim();
}

function isPinRateLimited(request) {
  const ip = getClientIp(request);
  const rec = PIN_FAILURES.get(ip);
  if (!rec) return false;
  if (rec.resetAt <= Date.now()) {
    PIN_FAILURES.delete(ip);
    return false;
  }
  return rec.count >= PIN_MAX_FAILURES;
}

function recordPinFailure(request) {
  const ip = getClientIp(request);
  const now = Date.now();
  const rec = PIN_FAILURES.get(ip);
  if (!rec || rec.resetAt <= now) {
    PIN_FAILURES.set(ip, { count: 1, resetAt: now + PIN_LOCKOUT_MS });
  } else {
    rec.count += 1;
  }
}

function clearPinFailures(request) {
  PIN_FAILURES.delete(getClientIp(request));
}

async function derivePinHash(pin, saltBytes, iterations = PBKDF2_ITERATIONS) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    key,
    256
  );
  return new Uint8Array(bits);
}

async function createPinRecord(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePinHash(pin, salt, PBKDF2_ITERATIONS);
  return {
    v: 1,
    iter: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    hash: toBase64(derived),
    createdAt: new Date().toISOString()
  };
}

async function verifyPinRecord(pin, record) {
  if (!pin || !record || !record.salt || !record.hash) return false;
  try {
    const salt = fromBase64(record.salt);
    const expected = fromBase64(record.hash);
    const actual = await derivePinHash(pin, salt, Number(record.iter) || PBKDF2_ITERATIONS);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

async function getGoogleSession(request, env, isSecure) {
  const cookies = parseCookies(request);
  const token = cookies[getSessionCookieName(isSecure)] || (!isSecure ? cookies[SESSION_COOKIE_SECURE] : '') || '';
  if (!token || token.length < 24 || token.length > 128) return null;
  try {
    const tokenHash = await sha256Base64Url(token);
    const kvKey = SESSION_PREFIX + tokenHash;
    const session = await authStore(env).read(kvKey);
    if (!session || !session.email) {
      await oauthTrace(request, env, 'session', 'session_missing_or_expired', null, { storage: 'miss' });
      return null;
    }
    const expMs = Date.parse(session.expiresAt || '');
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      await authStore(env).consume(kvKey);
      return null;
    }
    return { kvKey, ...session };
  } catch {
    await oauthTrace(request, env, 'session', 'session_read_failed', null, { storage: 'error' });
    throw new Error('Session storage unavailable');
  }
}

async function getAuthStatus(request, env, isSecure) {
  const googleConfigured = isGoogleConfigured(env);
  const envEmails = parseEnvAllowedEmails(env);
  const [pinRecord, kvEmails, session] = await Promise.all([
    env.TW_KV.get(PIN_KEY, 'json'),
    readKvAllowedEmails(env),
    getGoogleSession(request, env, isSecure)
  ]);

  const pinConfigured = Boolean(pinRecord);
  const allAllowed = new Set([...envEmails, ...kvEmails]);
  const googleOwnerConfigured = allAllowed.size > 0;

  let user = null;
  let unlockedByGoogle = false;
  if (session && session.email) {
    const email = normalizeEmail(session.email);
    if (allAllowed.has(email)) {
      unlockedByGoogle = true;
      user = {
        email,
        name: String(session.name || email.split('@')[0]),
        picture: typeof session.picture === 'string' && session.picture.startsWith('https://') ? session.picture : '',
        canWrite: true
      };
    } else if (session.kvKey) {
      await authStore(env).consume(session.kvKey);
    }
  }

  let unlockedByPin = false;
  if (pinRecord && !unlockedByGoogle && !isPinRateLimited(request)) {
    const writerKey = String(request.headers.get('X-Writer-Key') || '').trim();
    if (writerKey) {
      unlockedByPin = await verifyPinRecord(writerKey, pinRecord);
      if (unlockedByPin) clearPinFailures(request);
      else recordPinFailure(request);
    }
  }

  const unlocked = unlockedByGoogle || unlockedByPin;
  const authMethod = unlockedByGoogle ? 'google' : (unlockedByPin ? 'pin' : null);

  return {
    googleConfigured,
    googleOwnerConfigured,
    pinConfigured,
    unlocked,
    unlockedByGoogle,
    unlockedByPin,
    authMethod,
    user: unlocked ? user : null,
    envEmails,
    kvEmails,
    pinRecord,
    session
  };
}

function checkCsrfRequest(request, url) {
  const fetchSite = (request.headers.get('Sec-Fetch-Site') || '').toLowerCase();
  if (fetchSite === 'cross-site') return false;

  const origin = request.headers.get('Origin');
  if (origin) {
    if (origin !== url.origin) return false;
  } else {
    const referer = request.headers.get('Referer');
    if (referer) {
      try {
        if (new URL(referer).origin !== url.origin) return false;
      } catch {
        return false;
      }
    }
  }

  const requestedWith = request.headers.get('X-Requested-With');
  if (requestedWith !== 'TWStudio') return false;

  return true;
}

async function requireAuth(request, env, url, isMutation = false) {
  if (isMutation && !checkCsrfRequest(request, url)) {
    return {
      denied: jsonResponse({ ok: false, error: 'Permintaan lintas origin atau header keamanan tidak valid.' }, 403),
      status: null
    };
  }
  const isSecure = url.protocol === 'https:';
  const status = await getAuthStatus(request, env, isSecure);
  if (status.unlocked) return { denied: null, status };

  const errorMsg = status.googleConfigured
    ? 'Autentikasi diperlukan. Silakan Masuk dengan Google terlebih dahulu.'
    : 'Autentikasi diperlukan untuk mengakses Studio.';

  return {
    denied: jsonResponse(
      {
        ok: false,
        code: 'AUTH_REQUIRED',
        googleConfigured: status.googleConfigured,
        googleOwnerConfigured: status.googleOwnerConfigured,
        pinConfigured: status.pinConfigured,
        error: errorMsg
      },
      401
    ),
    status
  };
}

function mergeWorkspace(parsed) {
  const obj = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    ...DEFAULT_WORKSPACE,
    ...obj,
    chapterMeta: obj.chapterMeta && typeof obj.chapterMeta === 'object' ? obj.chapterMeta : {},
    pinnedRefs: Array.isArray(obj.pinnedRefs) ? obj.pinnedRefs : DEFAULT_WORKSPACE.pinnedRefs.slice(),
    recentChapters: Array.isArray(obj.recentChapters) ? obj.recentChapters : [],
    settings: { ...DEFAULT_WORKSPACE.settings, ...(obj.settings || {}) },
    aiConfig: sanitizeAiConfig(obj.aiConfig, createDefaultAiConfig())
  };
}

async function readWorkspaceFromKv(env) {
  try {
    const raw = await env.TW_KV.get(WORKSPACE_KEY, 'json');
    if (!raw) return mergeWorkspace(null);
    return mergeWorkspace(raw);
  } catch {
    return mergeWorkspace(null);
  }
}

async function saveBibleToKv(env, md) {
  const updatedAt = new Date().toISOString();
  const bytes = byteLengthUtf8(md);
  await env.TW_KV.put(BIBLE_KEY, md);
  await env.TW_KV.put(BIBLE_META_KEY, JSON.stringify({ hasBible: true, bytes, updatedAt }));
  return { bytes, updatedAt };
}

function resolveStaticAssetConfig(env) {
  if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
    return {
      mode: 'cloudflare_static_assets',
      immutable: true,
      ref: 'cloudflare-assets-bundle',
      baseUrl: null
    };
  }
  const sha = env && typeof env.FRONTEND_ASSET_SHA === 'string' ? env.FRONTEND_ASSET_SHA.trim() : '';
  if (/^[0-9a-f]{40}$/i.test(sha)) {
    const cleanSha = sha.toLowerCase();
    return {
      mode: 'pinned_commit_sha',
      immutable: true,
      ref: cleanSha,
      baseUrl: `${GITHUB_RAW_REPO}/${cleanSha}`
    };
  }
  // SEC-06: Tolak pengambilan aset dari branch mutable "main" secara fail-closed!
  return {
    mode: 'unconfigured_fail_closed',
    immutable: false,
    ref: null,
    baseUrl: null
  };
}

function getEffectiveBackendVersion(env) {
  const v = env && typeof env.BACKEND_APP_VERSION === 'string' ? env.BACKEND_APP_VERSION.trim() : '';
  return v || BACKEND_APP_VERSION;
}

function checkFrontendVersionSync(request, env) {
  const clientVersion = String(request.headers.get('X-TW-Frontend-Version') || '').trim();
  if (!clientVersion) return null;
  const expected = getEffectiveBackendVersion(env);
  if (clientVersion !== expected) {
    return jsonResponse(
      {
        ok: false,
        code: 'VERSION_MISMATCH',
        error: `Versi frontend (${clientVersion}) tidak sinkron dengan backend (${expected}). Muat ulang halaman agar aset imutabel selaras dengan server.`,
        expectedBackendVersion: expected,
        receivedFrontendVersion: clientVersion
      },
      426,
      { 'X-TW-Backend-Version': expected }
    );
  }
  return null;
}

async function loadOrSeedBible(env) {
  const cached = await env.TW_KV.get(BIBLE_KEY, 'text');
  if (cached && cached.length >= 20) return cached;

  // SEC-06 & CAN-01: Jangan pernah menimpa Cloud KV Story Bible dari branch mutable "main".
  // Seeding hanya diizinkan bila ALLOW_BIBLE_SEED="1" DAN FRONTEND_ASSET_SHA berupa 40-char commit SHA imutabel.
  if (!env || env.ALLOW_BIBLE_SEED !== '1') return null;
  const assetCfg = resolveStaticAssetConfig(env);
  if (assetCfg.mode !== 'pinned_commit_sha' || !assetCfg.baseUrl) return null;

  const ghRes = await fetch(assetCfg.baseUrl + '/data/bible.md', { cf: { cacheTtl: 60 } });
  if (!ghRes.ok) return null;
  const md = await ghRes.text();
  if (!md || md.trim().length < 20) return null;

  await saveBibleToKv(env, md);
  return md;
}

async function loadStaticAsset(assetMeta, request, env) {
  const cfg = resolveStaticAssetConfig(env);
  if (cfg.mode === 'cloudflare_static_assets') {
    try {
      const assetUrl = new URL(assetMeta.file, request.url);
      const res = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
      if (!res.ok) return { ok: false, status: res.status, ref: cfg.ref, mode: cfg.mode, body: null };
      return { ok: true, status: 200, ref: cfg.ref, mode: cfg.mode, body: await res.text() };
    } catch {
      return { ok: false, status: 502, ref: cfg.ref, mode: cfg.mode, body: null };
    }
  }

  if (cfg.mode !== 'pinned_commit_sha' || !cfg.baseUrl) {
    return {
      ok: false,
      status: 503,
      code: 'IMMUTABLE_ASSET_REF_REQUIRED',
      ref: null,
      mode: cfg.mode,
      body: null
    };
  }

  const memKey = cfg.ref + ':' + assetMeta.file;
  const cached = MEMORY_ASSETS.get(memKey);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return { ok: true, status: 200, ref: cfg.ref, mode: cfg.mode, body: cached.body };
  }

  const ghRes = await fetch(cfg.baseUrl + assetMeta.file, { cf: { cacheTtl: 3600 } });
  if (!ghRes.ok) {
    return cached
      ? { ok: true, status: 200, ref: cfg.ref, mode: cfg.mode, body: cached.body }
      : { ok: false, status: 502, ref: cfg.ref, mode: cfg.mode, body: null };
  }
  const body = await ghRes.text();
  if (!body) {
    return cached
      ? { ok: true, status: 200, ref: cfg.ref, mode: cfg.mode, body: cached.body }
      : { ok: false, status: 502, ref: cfg.ref, mode: cfg.mode, body: null };
  }

  MEMORY_ASSETS.set(memKey, { body, expiresAt: now + ASSET_MEM_TTL_MS });
  return { ok: true, status: 200, ref: cfg.ref, mode: cfg.mode, body };
}

async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function parseJwtClaimsUnsafe(jwt) {
  if (typeof jwt !== 'string') return null;
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(decodeBase64UrlUtf8(parts[1]));
  } catch {
    return null;
  }
}

async function verifyGoogleIdTokenClaims(idToken, expectedClientId, expectedNonce) {
  const claims = parseJwtClaimsUnsafe(idToken);
  if (!claims || typeof claims !== 'object') return null;

  const iss = String(claims.iss || '');
  if (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') {
    return null;
  }

  const aud = claims.aud;
  if (Array.isArray(aud)) {
    if (!aud.includes(expectedClientId)) return null;
    if (claims.azp && claims.azp !== expectedClientId) return null;
  } else if (aud !== expectedClientId) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== 'number' || claims.exp <= nowSec - 30) {
    return null;
  }

  if (!claims.sub || typeof claims.sub !== 'string') {
    return null;
  }

  if (claims.email_verified !== true) {
    return null;
  }

  const nonceOk = await timingSafeEqualStrings(String(claims.nonce || ''), expectedNonce);
  if (!nonceOk) {
    return null;
  }

  return claims;
}

async function startUpstreamGoogleAuth(request, env, url, mcpTxId = null, extraCookies = []) {
  const isSecure = url.protocol === 'https:';
  if (!isGoogleConfigured(env)) {
    return redirectResponse('/?auth_error=google_not_configured', extraCookies);
  }

  const state = randomToken(24);
  const nonce = randomToken(24);
  const codeVerifier = randomToken(32);
  const [codeChallenge, stateHash] = await Promise.all([
    sha256Base64Url(codeVerifier),
    sha256Base64Url(state)
  ]);
  const redirectUri = url.origin + '/api/auth/google/callback';
  const now = Date.now();

  await authStore(env).create(
    OAUTH_STATE_PREFIX + stateHash,
    {
      codeVerifier,
      nonce,
      redirectUri,
      mcpTxId: mcpTxId || null,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + OAUTH_STATE_TTL_SEC * 1000).toISOString()
    },
    Math.floor(now / 1000) + OAUTH_STATE_TTL_SEC
  );

  await oauthTrace(request, env, 'google_redirect', 'state_created', mcpTxId || state,
    { storage: 'written', upstreamState: state });
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', env.GOOGLE_CLIENT_ID.trim());
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('nonce', nonce);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  return redirectResponse(authUrl.toString(), [
    ...extraCookies,
    buildCookie(getOauthStateCookieName(isSecure) + '_' + await flowLabel(state), state, { maxAge: OAUTH_STATE_TTL_SEC, secure: isSecure })
  ]);
}

async function handleGoogleLogin(request, env, url) {
  const requestedMcpTx = (url.searchParams.get('mcp_tx') || '').trim();
  let verifiedMcpTx = null;
  if (requestedMcpTx) {
    const tx = await readBrowserTransaction(request, env, requestedMcpTx, parseCookies, 'google_retry');
    if (tx.error) return tx.error;
    verifiedMcpTx = requestedMcpTx;
  }
  return await startUpstreamGoogleAuth(request, env, url, verifiedMcpTx, []);
}

async function handleGoogleCallback(request, env, url) {
  const isSecure = url.protocol === 'https:';
  const state = url.searchParams.get('state') || '';
  const validState = /^[A-Za-z0-9_-]{32}$/.test(state);
  const base = getOauthStateCookieName(isSecure);
  const scoped = validState ? base + '_' + await flowLabel(state) : null;
  const cookies = parseCookies(request);
  const cookieState = scoped ? cookies[scoped] : '';
  const stateMatches = validState && !!cookieState && await timingSafeEqualStrings(state, cookieState);
  const clearStates = stateMatches ? [clearCookie(scoped, isSecure)] : [];

  if (!isGoogleConfigured(env)) {
    return redirectResponse('/?auth_error=google_not_configured', clearStates);
  }

  const oauthErr = url.searchParams.get('error');
  if (oauthErr) {
    const code = oauthErr === 'access_denied' ? 'cancelled' : 'oauth_failed';
    return redirectResponse('/?auth_error=' + encodeURIComponent(code), clearStates);
  }

  const code = url.searchParams.get('code') || '';
  if (
    !code ||
    code.length > 2048 ||
    !stateMatches
  ) {
    await oauthTrace(request, env, 'google_callback', 'invalid_upstream_state', validState ? state : null, { cookiePresent: !!cookieState });
    return redirectResponse('/?auth_error=invalid_state', clearStates);
  }

  const stateHash = await sha256Base64Url(state);
  const stateKey = OAUTH_STATE_PREFIX + stateHash;
  const saved = await authStore(env).inspect(stateKey);
  const savedState = saved?.record;

  const expectedRedirectUri = url.origin + '/api/auth/google/callback';
  if (
    !savedState ||
    !savedState.codeVerifier ||
    !savedState.nonce ||
    savedState.redirectUri !== expectedRedirectUri ||
    saved.expired
  ) {
    await oauthTrace(request, env, 'google_callback', 'invalid_state_record', savedState?.mcpTxId || state,
      { cookiePresent: true, storage: savedState ? 'hit' : 'miss', expired: saved?.expired ?? null });
    return redirectResponse('/?auth_error=invalid_state', clearStates);
  }

  const mcpTxId = savedState.mcpTxId || null;

  if (mcpTxId) {
    const tx = await readBrowserTransaction(request, env, mcpTxId, parseCookies, 'google_callback');
    if (tx.error) return tx.error;
  }
  if (!(await authStore(env).consume(stateKey))) {
    return redirectResponse('/?auth_error=invalid_state', clearStates);
  }

  const clientId = env.GOOGLE_CLIENT_ID.trim();
  const tokenBody = new URLSearchParams({
    client_id: clientId,
    client_secret: env.GOOGLE_CLIENT_SECRET.trim(),
    code,
    code_verifier: savedState.codeVerifier,
    grant_type: 'authorization_code',
    redirect_uri: expectedRedirectUri
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody.toString()
  });

  if (!tokenRes.ok) {
    await oauthTrace(request, env, 'google_callback', 'token_exchange_failed', mcpTxId);
    return redirectResponse('/?auth_error=token_exchange_failed', clearStates);
  }
  const tokenJson = await tokenRes.json();
  const accessToken = tokenJson && tokenJson.access_token;
  const idToken = tokenJson && tokenJson.id_token;
  if (!accessToken || !idToken) {
    await oauthTrace(request, env, 'google_callback', 'token_exchange_failed', mcpTxId);
    return redirectResponse('/?auth_error=token_exchange_failed', clearStates);
  }

  const idClaims = await verifyGoogleIdTokenClaims(idToken, clientId, savedState.nonce);
  if (!idClaims) {
    await oauthTrace(request, env, 'google_callback', 'invalid_token', mcpTxId);
    return redirectResponse('/?auth_error=invalid_token', clearStates);
  }

  const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: 'Bearer ' + accessToken }
  });
  if (!userRes.ok) {
    await oauthTrace(request, env, 'google_callback', 'userinfo_failed', mcpTxId);
    return redirectResponse('/?auth_error=userinfo_failed', clearStates);
  }

  const profile = await userRes.json();
  if (!profile || String(profile.sub || '') !== String(idClaims.sub)) {
    await oauthTrace(request, env, 'google_callback', 'invalid_token', mcpTxId);
    return redirectResponse('/?auth_error=invalid_token', clearStates);
  }

  const email = normalizeEmail(profile.email || idClaims.email);
  const emailVerified = profile.email_verified === true && idClaims.email_verified === true;
  if (!isValidEmail(email) || !emailVerified) {
    await oauthTrace(request, env, 'google_callback', 'unverified_email', mcpTxId);
    return redirectResponse('/?auth_error=unverified_email', clearStates);
  }

  const envEmails = parseEnvAllowedEmails(env);
  const kvEmails = await readKvAllowedEmails(env);
  const allowedSet = new Set([...envEmails, ...kvEmails]);

  if (!allowedSet.has(email)) {
    await oauthTrace(request, env, 'google_callback', 'email_denied', mcpTxId);
    const clearAll = [...clearStates, ...clearAllSessionCookies(isSecure)];
    if (mcpTxId) {
      return redirectResponse(`/oauth/consent?tx=${encodeURIComponent(mcpTxId)}&denied_reason=unauthorized_email`, clearAll);
    }
    return redirectResponse('/?auth_error=unauthorized_email', clearAll);
  }

  const sessionToken = randomToken(32);
  const sessionHash = await sha256Base64Url(sessionToken);
  const now = Date.now();
  const sessionRecord = {
    v: 2,
    provider: 'google',
    sub: String(profile.sub),
    email,
    name: String(profile.name || email.split('@')[0]),
    picture: typeof profile.picture === 'string' && profile.picture.startsWith('https://') ? profile.picture : '',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_SEC * 1000).toISOString()
  };

  await authStore(env).create(SESSION_PREFIX + sessionHash, sessionRecord, Math.floor(now / 1000) + SESSION_TTL_SEC);

  const sessionCookie = buildCookie(getSessionCookieName(isSecure), sessionToken, {
    maxAge: SESSION_TTL_SEC,
    secure: isSecure
  });

  if (mcpTxId) {
    await oauthTrace(request, env, 'google_callback', 'session_created', mcpTxId, { storage: 'written' });
    return redirectResponse(`/oauth/consent?tx=${encodeURIComponent(mcpTxId)}`, [...clearStates, sessionCookie]);
  }
  return redirectResponse('/?auth_login=google', [...clearStates, sessionCookie]);
}

const ALLOWED_MCP_WEB_ORIGINS = new Set([
  'https://gemini.google.com',
  'https://chatgpt.com',
  'https://platform.openai.com',
  'https://claude.ai',
  'https://claude.com',
  'https://platform.claude.com',
  'https://console.anthropic.com'
]);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return jsonResponse({ error: 'invalid_path' }, 400); }
    const api = path === '/mcp' || path.startsWith('/.well-known/') ||
      ['/oauth/token', '/oauth/register', '/oauth/revoke'].includes(path);
    const origin = request.headers.get('Origin');
    if (api && origin && origin !== url.origin && !ALLOWED_MCP_WEB_ORIGINS.has(origin)) {
      return jsonResponse({ error: 'origin_denied' }, 403);
    }
    const response = await routes.fetch(request, env, ctx);
    if (api && origin) {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.append('Vary', 'Origin');
    }
    return response;
  }
};

const routes = {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const pathname = decodeURIComponent(url.pathname);
      const method = request.method.toUpperCase();
      const isSecure = url.protocol === 'https:';

      /* 1. OAuth 2.1 Discovery Metadata (RFC 9728 & RFC 8414) */
      if (pathname.startsWith('/.well-known/')) {
        const discoveryRes = await handleOAuthDiscovery(request, url, env);
        if (discoveryRes) return discoveryRes;
      }

      /* 2. MCP OAuth 2.1 Authorization Server Endpoints (/oauth/*) */
      if (pathname === '/oauth/register') {
        return await handleDynamicClientRegistration(request, env);
      }
      if (pathname === '/oauth/authorize') {
        return await handleOAuthAuthorize(request, env, url, {
          getAuthStatus,
          startUpstreamGoogleForMcp: startUpstreamGoogleAuth
        });
      }
      if (pathname === '/oauth/consent') {
        if (method === 'GET') {
          return await handleOAuthConsentGet(request, env, url, { getAuthStatus, parseCookies });
        }
        if (method === 'POST') {
          return await handleOAuthConsentPost(request, env, url, {
            getAuthStatus,
            parseCookies,
            isEmailAllowed
          });
        }
        return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
      }
      if (pathname === '/oauth/token') {
        return await handleOAuthToken(request, env, url, { isEmailAllowed });
      }
      if (pathname === '/oauth/revoke') {
        return await handleOAuthRevoke(request, env);
      }

      /* 3. Remote MCP Server Endpoint (/mcp — Streamable HTTP + OAuth 2.1 Bearer Auth) */
      if (pathname === '/mcp') {
        if (method === 'OPTIONS') {
          return await handleMcpHttpRequest(request, env, ctx, null, {
            loadBible: () => env.TW_KV.get(BIBLE_KEY, 'text'),
            readWorkspaceFromKv
          });
        }
        const verified = await verifyMcpBearerToken(request, env, url, { isEmailAllowed });
        if (!verified.ok) {
          return verified.response;
        }
        const response = await handleMcpHttpRequest(request, env, ctx, verified.authInfo, {
          loadBible: () => env.TW_KV.get(BIBLE_KEY, 'text'),
          readWorkspaceFromKv
        });
        const traceReason = response.ok
          ? 'authenticated_http_ok'
          : (response.status === 405 ? 'stateless_method_405' : 'transport_error');
        await oauthTrace(request, env, 'mcp', traceReason,
          verified.authInfo.extra.txId);
        return response;
      }

      /* 4. Website API Status */
      if (pathname === '/api/status' && method === 'GET') {
        const auth = await getAuthStatus(request, env, isSecure);
        let meta = null;
        if (auth.unlocked) {
          meta = await env.TW_KV.get(BIBLE_META_KEY, 'json');
          if (!meta) {
            const existing = await env.TW_KV.get(BIBLE_KEY, 'text');
            if (existing && existing.length >= 20) {
              meta = {
                hasBible: true,
                bytes: byteLengthUtf8(existing),
                updatedAt: null
              };
            }
          }
        }
        const assetCfg = resolveStaticAssetConfig(env);
        const backendVersion = getEffectiveBackendVersion(env);
        return jsonResponse(
          {
            ok: true,
            mode: 'cloud',
            appVersion: '1.20.0',
            backendVersion,
            assetDeliveryMode: assetCfg.mode,
            frontendAssetRef: assetCfg.ref,
            immutableAssetsConfigured: assetCfg.immutable,
            aiControlDbBound: Boolean(env && env.AI_CONTROL_DB),
            oauthDiagnosticsEnabled: env && env.MCP_OAUTH_DIAGNOSTICS === '1',
            mcpEnabled: true,
            mcpToolsCount: 10,
            aiProviderStatus: 'NOT_CONFIGURED',
            authRequired: true,
            googleConfigured: auth.googleConfigured,
            googleOwnerConfigured: auth.googleOwnerConfigured,
            pinConfigured: auth.pinConfigured,
            unlocked: auth.unlocked,
            authMethod: auth.authMethod,
            user: auth.unlocked ? auth.user : null,
            hasBible: auth.unlocked ? Boolean(meta && meta.hasBible) : false,
            updatedAt: auth.unlocked && meta ? meta.updatedAt : null
          },
          200,
          {
            'X-TW-Backend-Version': backendVersion,
            ...(assetCfg.ref ? { 'X-TW-Asset-Ref': assetCfg.ref } : {})
          }
        );
      }

      /* 5. Website Google OAuth Endpoints */
      if (pathname === '/api/auth/google/login' && method === 'GET') {
        return await handleGoogleLogin(request, env, url);
      }

      if (pathname === '/api/auth/google/callback' && method === 'GET') {
        return await handleGoogleCallback(request, env, url);
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        if (!checkCsrfRequest(request, url)) {
          return jsonResponse({ ok: false, error: 'Permintaan lintas origin ditolak.' }, 403);
        }
        const cookies = parseCookies(request);
        const tokens = [cookies[SESSION_COOKIE_SECURE], cookies[SESSION_COOKIE_DEV]].filter(Boolean);
        for (const t of tokens) {
          if (t.length >= 16 && t.length <= 128) {
            const h = await sha256Base64Url(t);
            await authStore(env).consume(SESSION_PREFIX + h);
          }
        }
        return jsonResponse(
          { ok: true },
          200,
          { 'Set-Cookie': clearAllSessionCookies(isSecure) }
        );
      }

      /* 6. Whitelist Email Penulis Management (Privat) */
      if (pathname === '/api/auth/owners') {
        if (method === 'GET') {
          const { denied, status } = await requireAuth(request, env, url, false);
          if (denied) return denied;
          return jsonResponse({
            ok: true,
            envEmails: status.envEmails,
            kvEmails: status.kvEmails
          });
        }
        if (method === 'POST') {
          const { denied, status } = await requireAuth(request, env, url, true);
          if (denied) return denied;
          const body = await parseJsonBody(request);
          const action = body && typeof body.action === 'string' ? body.action.trim() : '';
          const email = normalizeEmail(body && body.email);
          if (!isValidEmail(email)) {
            return jsonResponse({ ok: false, error: 'Format alamat email tidak valid.' }, 400);
          }

          const envEmails = status.envEmails;
          const kvEmails = status.kvEmails;

          if (action === 'add') {
            if (envEmails.includes(email) || kvEmails.includes(email)) {
              return jsonResponse({ ok: true, envEmails, kvEmails, message: 'Email sudah terdaftar.' });
            }
            const next = await writeKvAllowedEmails(env, [...kvEmails, email]);
            return jsonResponse({ ok: true, envEmails, kvEmails: next });
          }

          if (action === 'remove') {
            if (envEmails.includes(email) && !kvEmails.includes(email)) {
              return jsonResponse({
                ok: false,
                error: 'Email ini dikunci lewat Runtime Variables Cloudflare (GOOGLE_ALLOWED_EMAILS).'
              }, 400);
            }
            const nextList = kvEmails.filter((e) => e !== email);
            if (status.unlockedByGoogle && !status.unlockedByPin && envEmails.length === 0 && nextList.length === 0) {
              return jsonResponse({
                ok: false,
                error: 'Tidak dapat menghapus satu-satunya email penulis yang sedang aktif.'
              }, 400);
            }
            const next = await writeKvAllowedEmails(env, nextList);
            return jsonResponse({ ok: true, envEmails, kvEmails: next });
          }

          return jsonResponse({ ok: false, error: 'Aksi tidak dikenal.' }, 400);
        }
      }

      /* 7. PIN Auth Endpoints (Cadangan) */
      if (pathname === '/api/auth/setup' && method === 'POST') {
        if (!checkCsrfRequest(request, url)) {
          return jsonResponse({ ok: false, error: 'Permintaan lintas origin ditolak.' }, 403);
        }
        const existing = await env.TW_KV.get(PIN_KEY, 'json');
        if (existing) {
          return jsonResponse({ ok: false, error: 'Kunci Penulis sudah diatur sebelumnya.' }, 409);
        }
        const auth = await getAuthStatus(request, env, isSecure);
        if ((auth.googleConfigured || auth.googleOwnerConfigured) && !auth.unlocked) {
          return jsonResponse({
            ok: false,
            code: 'AUTH_REQUIRED',
            error: 'Masuk terlebih dahulu dengan akun Google penulis untuk mengatur Kunci/PIN cadangan.'
          }, 401);
        }
        const body = await parseJsonBody(request);
        const pin = body && typeof body.pin === 'string' ? body.pin.trim() : '';
        if (pin.length < 4 || pin.length > 128) {
          return jsonResponse({ ok: false, error: 'Kunci / PIN harus terdiri dari 4–128 karakter.' }, 400);
        }
        const record = await createPinRecord(pin);
        await env.TW_KV.put(PIN_KEY, JSON.stringify(record));
        return jsonResponse({ ok: true, pinConfigured: true });
      }

      if (pathname === '/api/auth/verify' && method === 'POST') {
        if (!checkCsrfRequest(request, url)) {
          return jsonResponse({ ok: false, error: 'Permintaan lintas origin ditolak.' }, 403);
        }
        if (isPinRateLimited(request)) {
          return jsonResponse({ ok: false, error: 'Terlalu banyak percobaan salah. Coba lagi dalam 15 menit.' }, 429);
        }
        const pinRecord = await env.TW_KV.get(PIN_KEY, 'json');
        if (!pinRecord) {
          return jsonResponse({ ok: false, error: 'Kunci Penulis belum diatur.' }, 400);
        }
        const body = await parseJsonBody(request);
        const pin = body && typeof body.pin === 'string' ? body.pin.trim() : '';
        const ok = await verifyPinRecord(pin, pinRecord);
        if (!ok) {
          recordPinFailure(request);
          return jsonResponse({ ok: false, error: 'Kunci / PIN Penulis salah.' }, 401);
        }
        clearPinFailures(request);
        return jsonResponse({ ok: true, unlocked: true });
      }

      if (pathname === '/api/auth/change' && method === 'POST') {
        const { denied, status } = await requireAuth(request, env, url, true);
        if (denied) return denied;
        if (isPinRateLimited(request)) {
          return jsonResponse({ ok: false, error: 'Terlalu banyak percobaan salah. Coba lagi dalam 15 menit.' }, 429);
        }
        const pinRecord = status.pinRecord;
        if (!pinRecord) {
          return jsonResponse({ ok: false, error: 'Kunci Penulis belum diatur.' }, 400);
        }
        const body = await parseJsonBody(request);
        const oldPin = body && typeof body.oldPin === 'string' ? body.oldPin.trim() : '';
        const newPin = body && typeof body.newPin === 'string' ? body.newPin.trim() : '';
        const validOld = oldPin ? await verifyPinRecord(oldPin, pinRecord) : false;
        if (!validOld && !status.unlockedByGoogle) {
          recordPinFailure(request);
          return jsonResponse({ ok: false, error: 'Kunci lama tidak cocok.' }, 401);
        }
        if (newPin.length < 4 || newPin.length > 128) {
          return jsonResponse({ ok: false, error: 'Kunci Baru harus terdiri dari 4–128 karakter.' }, 400);
        }
        clearPinFailures(request);
        const nextRecord = await createPinRecord(newPin);
        await env.TW_KV.put(PIN_KEY, JSON.stringify(nextRecord));
        return jsonResponse({ ok: true, changed: true });
      }

      /* 8. Blokir seluruh akses langsung ke /data/* tanpa autentikasi */
      if (pathname.startsWith('/data/')) {
        const { denied } = await requireAuth(request, env, url, false);
        if (denied) return denied;
        if (pathname === '/data/bible.md' && method === 'GET') {
          const md = await loadOrSeedBible(env);
          if (!md) return jsonResponse({ ok: false, error: 'Story Bible belum ditemukan.' }, 404);
          return new Response(md, {
            status: 200,
            headers: withSecurityHeaders({
              'Content-Type': 'text/markdown; charset=utf-8',
              'Cache-Control': 'no-store'
            })
          });
        }
        return jsonResponse({ ok: false, error: 'Berkas privat tidak ditemukan.' }, 404);
      }

      /* 9. Story Bible API (Privat: Baca & Tulis wajib login) */
      if (pathname === '/api/bible') {
        if (method === 'GET') {
          const { denied } = await requireAuth(request, env, url, false);
          if (denied) return denied;
          const md = await loadOrSeedBible(env);
          if (!md) return jsonResponse({ ok: false, error: 'Story Bible belum ditemukan.' }, 404);
          return new Response(md, {
            status: 200,
            headers: withSecurityHeaders({
              'Content-Type': 'text/markdown; charset=utf-8',
              'Cache-Control': 'no-store'
            })
          });
        }
        if (method === 'PUT') {
          const { denied } = await requireAuth(request, env, url, true);
          if (denied) return denied;
          const md = await request.text();
          if (!md || md.trim().length < 20) {
            return jsonResponse({ ok: false, error: 'Konten story bible tidak valid.' }, 400);
          }
          const saved = await saveBibleToKv(env, md);
          return jsonResponse({ ok: true, bytes: saved.bytes, savedAt: saved.updatedAt });
        }
      }

      /* 10. Workspace API (Privat: Baca & Tulis wajib login) */
      if (pathname === '/api/workspace') {
        if (method === 'GET') {
          const { denied } = await requireAuth(request, env, url, false);
          if (denied) return denied;
          const ws = await readWorkspaceFromKv(env);
          return jsonResponse(ws);
        }
        if (method === 'PUT') {
          const { denied } = await requireAuth(request, env, url, true);
          if (denied) return denied;
          const body = await parseJsonBody(request);
          if (!body || typeof body !== 'object') {
            return jsonResponse({ ok: false, error: 'Payload ruang kerja tidak valid.' }, 400);
          }
          const merged = mergeWorkspace(body);
          await env.TW_KV.put(WORKSPACE_KEY, JSON.stringify(merged));
          return jsonResponse({ ok: true, savedAt: new Date().toISOString() });
        }
      }

      /* 11. Chapters API (Privat: Baca & Tulis wajib login) */
      const chMatch = /^\/api\/chapters\/(N\d{3})$/.exec(pathname);
      if (chMatch) {
        const id = chMatch[1];
        const key = CHAPTER_PREFIX + id;
        if (method === 'GET') {
          const { denied } = await requireAuth(request, env, url, false);
          if (denied) return denied;
          const raw = await env.TW_KV.get(key, 'json');
          if (raw && typeof raw === 'object') return jsonResponse(raw);
          return jsonResponse({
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
        if (method === 'PUT') {
          const { denied } = await requireAuth(request, env, url, true);
          if (denied) return denied;
          const chapter = await parseJsonBody(request);
          if (!chapter || typeof chapter !== 'object') {
            return jsonResponse({ ok: false, error: 'Payload bab tidak valid.' }, 400);
          }
          chapter.id = id;
          chapter.updatedAt = new Date().toISOString();
          await env.TW_KV.put(key, JSON.stringify(chapter));

          const ws = await readWorkspaceFromKv(env);
          const prev = ws.chapterMeta[id] || {};
          ws.chapterMeta[id] = {
            status: prev.status || (chapter.content && chapter.content.trim() ? 'draf' : 'belum'),
            gates: prev.gates || {},
            wordCount: countWords(chapter.content),
            updatedAt: chapter.updatedAt
          };
          if (chapter.status) ws.chapterMeta[id].status = chapter.status;
          await env.TW_KV.put(WORKSPACE_KEY, JSON.stringify(ws));

          return jsonResponse({
            ok: true,
            id,
            wordCount: ws.chapterMeta[id].wordCount,
            savedAt: chapter.updatedAt
          });
        }
      }

      /* 11b. Phase 5A Hardening AI Knowledge Engine & Multi-Provider API (Privat, wajib login + CSRF + version sync + AI_CONTROL_DB) */
      if (pathname.startsWith('/api/ai-agent')) {
        const versionMismatch = checkFrontendVersionSync(request, env);
        if (versionMismatch) return versionMismatch;
      }

      if (pathname === '/api/ai-agent/config') {
        const controlStore = getRequestAiControlStore(env);
        if (method === 'GET') {
          const { denied } = await requireAuth(request, env, url, false);
          if (denied) return denied;
          const ws = await readWorkspaceFromKv(env);
          const summary = await AI_AGENT_SERVICE.getConfigSummary(ws, env, { controlStore });
          return jsonResponse(summary, 200, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
        }
        if (method === 'PUT') {
          const { denied } = await requireAuth(request, env, url, true);
          if (denied) return denied;
          const body = await parseJsonBody(request);
          if (!body || typeof body !== 'object') {
            return jsonResponse({ ok: false, error: 'Payload konfigurasi AI tidak valid.' }, 400);
          }
          const ws = await readWorkspaceFromKv(env);
          ws.aiConfig = sanitizeAiConfig(body, ws.aiConfig);
          await env.TW_KV.put(WORKSPACE_KEY, JSON.stringify(ws));
          const summary = await AI_AGENT_SERVICE.getConfigSummary(ws, env, { controlStore });
          return jsonResponse(
            { ...summary, savedAt: new Date().toISOString() },
            200,
            { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) }
          );
        }
        return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
      }

      if (pathname === '/api/ai-agent/history' && method === 'GET') {
        const { denied } = await requireAuth(request, env, url, false);
        if (denied) return denied;
        const controlStore = getRequestAiControlStore(env);
        const hist = await AI_AGENT_SERVICE.getActivityHistory({ controlStore, env });
        return jsonResponse(hist, 200, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
      }

      if (pathname === '/api/ai-agent/audit-report' && method === 'GET') {
        const { denied } = await requireAuth(request, env, url, false);
        if (denied) return denied;
        const md = await loadOrSeedBible(env);
        if (!md) return jsonResponse({ ok: false, error: 'Story Bible belum tersedia.' }, 404);
        const doc = TWParser.parse(md);
        return jsonResponse({
          ok: true,
          version: validateCanonVersion(doc, { sourceKind: 'cloud_kv', rawMarkdown: md }),
          integrity: auditStructuralIntegrity(doc)
        });
      }

      if (pathname === '/api/ai-agent/emergency-stop' && method === 'POST') {
        const { denied, status: authStatus } = await requireAuth(request, env, url, true);
        if (denied) return denied;
        const body = await parseJsonBody(request);
        const active = Boolean(body && body.active);
        const controlStore = getRequestAiControlStore(env);
        const updatedBy = (authStatus && authStatus.user && authStatus.user.email) || getClientIp(request);
        const ws = await readWorkspaceFromKv(env);
        ws.aiConfig = sanitizeAiConfig({ ...(ws.aiConfig || {}), emergencyStop: active }, ws.aiConfig);
        await env.TW_KV.put(WORKSPACE_KEY, JSON.stringify(ws));
        const res = await AI_AGENT_SERVICE.setEmergencyStop(active, { controlStore, updatedBy, env });
        const summary = await AI_AGENT_SERVICE.getConfigSummary(ws, env, { controlStore });
        return jsonResponse({ ...res, summary }, 200, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
      }

      if (pathname === '/api/ai-agent/test-connection' && method === 'POST') {
        const { denied } = await requireAuth(request, env, url, true);
        if (denied) return denied;
        const body = await parseJsonBody(request);
        const ws = await readWorkspaceFromKv(env);
        const controlStore = getRequestAiControlStore(env);
        const result = await AI_AGENT_SERVICE.testConnection({
          providerId: body && typeof body.providerId === 'string' ? body.providerId : undefined,
          explicitConsent: Boolean(body && body.explicitConsent === true),
          workspace: ws,
          env,
          signal: request.signal,
          controlStore
        });
        return jsonResponse(result.payload, result.status, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
      }

      if (pathname === '/api/ai-agent/models' && method === 'GET') {
        const { denied } = await requireAuth(request, env, url, false);
        if (denied) return denied;
        const ws = await readWorkspaceFromKv(env);
        const controlStore = getRequestAiControlStore(env);
        const providerId = url.searchParams.get('provider') || undefined;
        const result = await AI_AGENT_SERVICE.discoverModels({
          providerId,
          workspace: ws,
          env,
          signal: request.signal,
          controlStore
        });
        return jsonResponse(result.payload, result.status, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
      }

      if (pathname === '/api/ai-agent/benchmark' && method === 'POST') {
        const { denied } = await requireAuth(request, env, url, true);
        if (denied) return denied;
        const body = await parseJsonBody(request);
        const controlStore = getRequestAiControlStore(env);
        const result = await AI_AGENT_SERVICE.runBenchmark({
          candidates: body && Array.isArray(body.candidates) ? body.candidates : null,
          controlStore,
          env
        });
        return jsonResponse(result.payload, result.status, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
      }

      if (pathname === '/api/ai-agent' && method === 'POST') {
        const { denied, status: authStatus } = await requireAuth(request, env, url, true);
        if (denied) return denied;
        const body = await parseJsonBody(request);
        const md = await loadOrSeedBible(env);
        const doc = md ? TWParser.parse(md) : null;
        const ws = await readWorkspaceFromKv(env);
        const actorKey = (authStatus && authStatus.user && authStatus.user.email) || getClientIp(request);
        const controlStore = getRequestAiControlStore(env);

        const result = await AI_AGENT_SERVICE.handleAgentRequest({
          body,
          actorKey,
          doc,
          rawMarkdown: md || '',
          sourceKind: 'cloud_kv',
          workspace: ws,
          loadChapter: async (cid) => await env.TW_KV.get(CHAPTER_PREFIX + cid, 'json'),
          env,
          signal: request.signal,
          controlStore
        });
        return jsonResponse(result.payload, result.status, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
      }

      if (pathname.startsWith('/api/')) {
        return jsonResponse({ ok: false, error: 'Endpoint API tidak ditemukan.' }, 404);
      }

      /* 12. Static Frontend Shell Assets (Immutable ASSETS / Commit SHA Pinning Only) */
      if (method === 'GET' || method === 'HEAD') {
        const asset = STATIC_ASSETS[pathname];
        if (asset) {
          const loaded = await loadStaticAsset(asset, request, env);
          if (!loaded.ok || !loaded.body) {
            if (loaded.code === 'IMMUTABLE_ASSET_REF_REQUIRED') {
              return jsonResponse(
                {
                  ok: false,
                  code: 'IMMUTABLE_ASSET_REF_REQUIRED',
                  error: 'Aset frontend imutabel belum dikonfigurasi (pasang Cloudflare Static Assets binding ASSETS atau FRONTEND_ASSET_SHA commit SHA 40-karakter). Branch mutable main ditolak.'
                },
                503
              );
            }
            return new Response('Gagal memuat aset aplikasi.', {
              status: loaded.status || 502,
              headers: withSecurityHeaders({ 'Content-Type': 'text/plain; charset=utf-8' })
            });
          }
          const backendVersion = getEffectiveBackendVersion(env);
          return new Response(method === 'HEAD' ? null : loaded.body, {
            status: 200,
            headers: withSecurityHeaders(
              {
                'Content-Type': asset.type,
                'Cache-Control': asset.cache,
                'X-TW-Backend-Version': backendVersion,
                ...(loaded.ref ? { 'X-TW-Asset-Ref': loaded.ref } : {})
              },
              Boolean(asset.isHtml)
            )
          });
        }
      }

      return new Response('Berkas tidak ditemukan.', {
        status: 404,
        headers: withSecurityHeaders({ 'Content-Type': 'text/plain; charset=utf-8' })
      });
    } catch {
      const path = new URL(request.url).pathname;
      if (path.startsWith('/oauth/') || path.startsWith('/api/auth/google/') || path === '/mcp') {
        await oauthTrace(request, env, 'worker', 'request_failed', null, { storage: 'unknown' });
      }
      return jsonResponse({ ok: false, error: 'Kesalahan internal server.' }, 500);
    }
  }
};
