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
import { runOpenRouterSmokePlan } from './ai-smoke.js';
import {
  getExactEditorRoute,
  GatewayError,
  assertSyntheticCanonAccess,
  assertStagingRecord,
  inspectClientPolicyTampering,
  isCloudStagingRuntime,
  isSyntheticOnlyRuntime,
  resolveServerAuthoritativeConfig,
  sanitizeClientAgentBody,
  sanitizeClientBenchmarkBody,
  sanitizeClientSmokeBody
} from './ai-security-gateway.js';

const BACKEND_APP_VERSION = 'v1.32-ai-intelligence-foundation';
const AI_AGENT_SERVICE = createAiAgentService({ requireDistributedStoreForLive: true, enforceHardBudgetCeilings: true });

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
const PIN_FAILURES_FALLBACK = new Map();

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

function isPinAllowedInRuntime(env) {
  if (!env || typeof env !== 'object') return false;
  if (isSyntheticOnlyRuntime(env) || isCloudStagingRuntime(env)) return false;
  if (String(env.PIN_AUTH_DISABLED || '').trim().toLowerCase() === 'true') return false;
  return true;
}

async function isPinRateLimited(request, env) {
  const ip = getClientIp(request);
  const now = Date.now();
  if (env && env.AUTH_DB && typeof env.AUTH_DB.prepare === 'function') {
    try {
      const row = await env.AUTH_DB
        .prepare('SELECT failures, reset_at FROM pin_rate_limits WHERE ip_key = ?')
        .bind(ip)
        .first();
      if (!row) return false;
      if (Number(row.reset_at) <= now) {
        await env.AUTH_DB.prepare('DELETE FROM pin_rate_limits WHERE ip_key = ?').bind(ip).run().catch(() => {});
        return false;
      }
      return Number(row.failures) >= PIN_MAX_FAILURES;
    } catch {
      // Fallback ke memory bila D1 sementara tidak dapat dijangkau
    }
  }
  const rec = PIN_FAILURES_FALLBACK.get(ip);
  if (!rec) return false;
  if (rec.resetAt <= now) {
    PIN_FAILURES_FALLBACK.delete(ip);
    return false;
  }
  return rec.count >= PIN_MAX_FAILURES;
}

async function recordPinFailure(request, env) {
  const ip = getClientIp(request);
  const now = Date.now();
  const nextReset = now + PIN_LOCKOUT_MS;
  if (env && env.AUTH_DB && typeof env.AUTH_DB.prepare === 'function') {
    try {
      await env.AUTH_DB
        .prepare(
          `INSERT INTO pin_rate_limits (ip_key, failures, reset_at)
           VALUES (?, 1, ?)
           ON CONFLICT(ip_key) DO UPDATE SET
             failures = CASE WHEN pin_rate_limits.reset_at <= ? THEN 1 ELSE pin_rate_limits.failures + 1 END,
             reset_at = CASE WHEN pin_rate_limits.reset_at <= ? THEN excluded.reset_at ELSE pin_rate_limits.reset_at END`
        )
        .bind(ip, nextReset, now, now)
        .run();
      return;
    } catch {
      // Fallback below
    }
  }
  const rec = PIN_FAILURES_FALLBACK.get(ip);
  if (!rec || rec.resetAt <= now) {
    PIN_FAILURES_FALLBACK.set(ip, { count: 1, resetAt: nextReset });
  } else {
    rec.count += 1;
  }
}

async function clearPinFailures(request, env) {
  const ip = getClientIp(request);
  PIN_FAILURES_FALLBACK.delete(ip);
  if (env && env.AUTH_DB && typeof env.AUTH_DB.prepare === 'function') {
    await env.AUTH_DB.prepare('DELETE FROM pin_rate_limits WHERE ip_key = ?').bind(ip).run().catch(() => {});
  }
}

function decodeBase64UrlToUint8Array(str) {
  const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function verifyCloudflareAccessAssertion(request, env, allowedEmailsSet) {
  const enabled = String(env?.CF_ACCESS_ENABLED || '').trim().toLowerCase() === 'true';
  if (!enabled) return { enabled: false, verified: false, user: null };

  const token = String(request.headers.get('Cf-Access-Jwt-Assertion') || '').trim();
  if (!token) {
    return { enabled: true, verified: false, code: 'CF_ACCESS_REQUIRED', reason: 'Header Cf-Access-Jwt-Assertion wajib ada.' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return { enabled: true, verified: false, code: 'CF_ACCESS_INVALID', reason: 'Format JWT Cloudflare Access tidak valid.' };
  }

  let header;
  let claims;
  try {
    header = JSON.parse(new TextDecoder().decode(decodeBase64UrlToUint8Array(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(decodeBase64UrlToUint8Array(parts[1])));
  } catch {
    return { enabled: true, verified: false, code: 'CF_ACCESS_INVALID', reason: 'Header/klaim JWT Cloudflare Access gagal didekode.' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    return { enabled: true, verified: false, code: 'CF_ACCESS_INVALID' };
  }
  const expectedAud = String(env?.CF_ACCESS_AUD || '').trim();
  const teamDomain = String(env?.CF_ACCESS_TEAM_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!expectedAud || !teamDomain) {
    return { enabled: true, verified: false, code: 'CF_ACCESS_UNCONFIGURED', reason: 'CF_ACCESS_AUD / CF_ACCESS_TEAM_DOMAIN belum dikonfigurasi.' };
  }

  const audList = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audList.includes(expectedAud)) {
    return { enabled: true, verified: false, code: 'CF_ACCESS_AUD_MISMATCH', reason: 'Audience tag Cloudflare Access tidak cocok.' };
  }

  const expectedIss = `https://${teamDomain}`;
  if (String(claims.iss || '').replace(/\/+$/, '') !== expectedIss) {
    return { enabled: true, verified: false, code: 'CF_ACCESS_ISSUER_MISMATCH', reason: 'Issuer Cloudflare Access tidak cocok.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(claims.exp) || claims.exp <= nowSec || (claims.nbf != null && (!Number.isFinite(claims.nbf) || claims.nbf > nowSec))) {
    return { enabled: true, verified: false, code: 'CF_ACCESS_EXPIRED', reason: 'Token Cloudflare Access sudah kedaluwarsa.' };
  }

  let keys = [];
  if (typeof env?.CF_ACCESS_CERTS_JSON === 'string' && env.CF_ACCESS_CERTS_JSON.trim()) {
    try {
      const parsedCerts = JSON.parse(env.CF_ACCESS_CERTS_JSON);
      keys = Array.isArray(parsedCerts?.keys) ? parsedCerts.keys : [];
    } catch {
      keys = [];
    }
  } else {
    try {
      const certsRes = await fetch(`${expectedIss}/cdn-cgi/access/certs`, { cf: { cacheTtl: 300 } });
      if (certsRes.ok) {
        const certsJson = await certsRes.json();
        keys = Array.isArray(certsJson?.keys) ? certsJson.keys : [];
      }
    } catch {
      keys = [];
    }
  }

  const matchingKey = keys.find((k) => k && k.kid === header.kid);
  if (!matchingKey) {
    return { enabled: true, verified: false, code: 'CF_ACCESS_JWKS_UNAVAILABLE', reason: 'Kunci publik JWKS Cloudflare Access tidak ditemukan.' };
  }

  let sigValid = false;
  try {
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      matchingKey,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const sigBytes = decodeBase64UrlToUint8Array(parts[2]);
    sigValid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBytes, signedData);
  } catch {
    sigValid = false;
  }

  if (!sigValid) {
    return { enabled: true, verified: false, code: 'CF_ACCESS_SIGNATURE_INVALID', reason: 'Tanda tangan JWT Cloudflare Access tidak valid.' };
  }

  const email = normalizeEmail(claims.email || '');
  if (!email || !allowedEmailsSet.has(email)) {
    return { enabled: true, verified: false, code: 'CF_ACCESS_EMAIL_DENIED', reason: 'Email Cloudflare Access tidak ada di allowlist pemilik.' };
  }

  return {
    enabled: true,
    verified: true,
    user: {
      email,
      name: String(claims.name || email.split('@')[0]),
      picture: '',
      canWrite: true
    }
  };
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
  const pinAllowed = isPinAllowedInRuntime(env);
  const [pinRecord, kvEmails, session] = await Promise.all([
    pinAllowed ? env.TW_KV.get(PIN_KEY, 'json') : Promise.resolve(null),
    isSyntheticOnlyRuntime(env) ? [] : readKvAllowedEmails(env),
    isSyntheticOnlyRuntime(env) ? null : getGoogleSession(request, env, isSecure)
  ]);

  const pinConfigured = Boolean(pinAllowed && pinRecord);
  const allAllowed = new Set([...envEmails, ...kvEmails]);
  const googleOwnerConfigured = allAllowed.size > 0;

  const cfAccess = await verifyCloudflareAccessAssertion(request, env, allAllowed);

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

  let unlockedByCfAccess = false;
  if (cfAccess.enabled && cfAccess.verified && cfAccess.user) {
    unlockedByCfAccess = true;
    if (!user) user = cfAccess.user;
  }

  let unlockedByPin = false;
  if (pinAllowed && pinRecord && !unlockedByGoogle && !(await isPinRateLimited(request, env))) {
    const writerKey = String(request.headers.get('X-Writer-Key') || '').trim();
    if (writerKey) {
      unlockedByPin = await verifyPinRecord(writerKey, pinRecord);
      if (unlockedByPin) await clearPinFailures(request, env);
      else await recordPinFailure(request, env);
    }
  }

  const cfGateSatisfied = isSyntheticOnlyRuntime(env) ? unlockedByCfAccess : (!cfAccess.enabled || unlockedByCfAccess);
  const unlocked = cfGateSatisfied && (unlockedByGoogle || unlockedByPin || unlockedByCfAccess);
  const authMethod = unlockedByGoogle ? 'google' : (unlockedByCfAccess ? 'cf_access' : (unlockedByPin ? 'pin' : null));

  return {
    googleConfigured,
    googleOwnerConfigured,
    pinAllowed,
    pinConfigured,
    cfAccessEnabled: cfAccess.enabled,
    cfAccessVerified: unlockedByCfAccess,
    cfAccessErrorCode: cfAccess.code || null,
    unlocked,
    unlockedByGoogle,
    unlockedByPin,
    unlockedByCfAccess,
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

  if (isSyntheticOnlyRuntime(env) && !status.cfAccessEnabled) {
    return { denied: jsonResponse({ ok: false, code: 'AUTH_NOT_CONFIGURED', error: 'Staging requires Cloudflare Access.' }, 401), status };
  }

  if (status.cfAccessEnabled && !status.cfAccessVerified) {
    return {
      denied: jsonResponse(
        {
          ok: false,
          code: status.cfAccessErrorCode || 'CF_ACCESS_REQUIRED',
          error: 'Akses staging memerlukan verifikasi Cloudflare Access (Zero Trust JWT) untuk email owner.'
        },
        403
      ),
      status
    };
  }

  if (status.unlocked) return { denied: null, status };

  const oauthUnconfigured = !status.googleConfigured && !status.googleOwnerConfigured && !status.pinConfigured;
  const errorMsg = oauthUnconfigured
    ? 'Autentikasi owner/OAuth belum dikonfigurasi pada deployment ini; akses ditolak (fail-closed).'
    : (status.googleConfigured
      ? 'Autentikasi diperlukan. Silakan Masuk dengan Google terlebih dahulu.'
      : 'Autentikasi diperlukan untuk mengakses Studio.');

  return {
    denied: jsonResponse(
      {
        ok: false,
        code: oauthUnconfigured ? 'AUTH_NOT_CONFIGURED' : 'AUTH_REQUIRED',
        googleConfigured: status.googleConfigured,
        googleOwnerConfigured: status.googleOwnerConfigured,
        pinConfigured: status.pinConfigured,
        pinAllowed: status.pinAllowed,
        error: errorMsg
      },
      401
    ),
    status
  };
}

function mergeWorkspace(parsed, env = {}) {
  const obj = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    ...DEFAULT_WORKSPACE,
    ...obj,
    chapterMeta: obj.chapterMeta && typeof obj.chapterMeta === 'object' ? obj.chapterMeta : {},
    pinnedRefs: Array.isArray(obj.pinnedRefs) ? obj.pinnedRefs : DEFAULT_WORKSPACE.pinnedRefs.slice(),
    recentChapters: Array.isArray(obj.recentChapters) ? obj.recentChapters : [],
    settings: { ...DEFAULT_WORKSPACE.settings, ...(obj.settings || {}) },
    aiConfig: sanitizeAiConfig(obj.aiConfig, createDefaultAiConfig(), {
      enforceHardBudgetCeilings: true,
      enforceExperimentPrivacyPolicy: true,
      env
    })
  };
}

async function readWorkspaceFromKv(env) {
  const raw = await env.TW_KV.get(WORKSPACE_KEY, 'json').catch(err => {
    if (isSyntheticOnlyRuntime(env)) throw err;
    return null;
  });
  assertStagingRecord(env, 'workspace', raw);
  return mergeWorkspace(raw, env);
}

async function readChapterFromKv(env, chapterId) {
  const chapter = await env.TW_KV.get(CHAPTER_PREFIX + chapterId, 'json');
  assertStagingRecord(env, 'chapter', chapter, chapterId);
  return chapter;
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
      assetsPublicDir: './public',
      baseUrl: null
    };
  }
  if (isSyntheticOnlyRuntime(env) || isCloudStagingRuntime(env)) {
    return {
      mode: 'staging_static_assets_required',
      immutable: false,
      ref: null,
      assetsPublicDir: './public',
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
      assetsPublicDir: null,
      baseUrl: `${GITHUB_RAW_REPO}/${cleanSha}`
    };
  }
  // SEC-06: Tolak pengambilan aset dari branch mutable "main" secara fail-closed!
  return {
    mode: 'unconfigured_fail_closed',
    immutable: false,
    ref: null,
    assetsPublicDir: null,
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
  if (cached !== null) assertSyntheticCanonAccess({ env, bibleContent: cached, source: 'kv_bible' });
  if (cached && cached.length >= 20) {
    return cached;
  }

  // Release Gate A.4 & Phase 5B: Story Bible HANYA dibaca dari private Cloud KV (TW_KV)
  // atau disimpan melalui endpoint PUT /api/bible terautentikasi.
  // Ketergantungan runtime pengambilan Story Bible dari GitHub public dihapus mutlak.
  return null;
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
      const experimentalAiEnabled = env.AI_EXPERIMENTAL_ENABLED !== 'false';

      if (isSyntheticOnlyRuntime(env) && (pathname === '/mcp' || pathname.startsWith('/oauth/') ||
          pathname.startsWith('/.well-known/') || pathname.startsWith('/api/auth/google/') || pathname === '/api/auth/logout')) {
        return jsonResponse({ ok: false, code: 'STAGING_ROUTE_DISABLED' }, 404);
      }
      if (isSyntheticOnlyRuntime(env) && ((method === 'PUT' && (
        pathname === '/api/workspace' || pathname === '/api/ai-agent/config' || /^\/api\/chapters\/N\d{3}$/.test(pathname)
      )) || (method === 'POST' && pathname === '/api/auth/owners'))) {
        const { denied } = await requireAuth(request, env, url, true);
        return denied || jsonResponse({ ok: false, code: 'SYNTHETIC_ONLY_VIOLATION', error: 'Staging fixtures are immutable.' }, 403);
      }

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
          if (isSyntheticOnlyRuntime(env)) {
            const fixtureBible = await loadOrSeedBible(env);
            meta = fixtureBible ? { hasBible: true, updatedAt: null } : null;
          } else {
            meta = await env.TW_KV.get(BIBLE_META_KEY, 'json');
          }
          if (!meta && !isSyntheticOnlyRuntime(env)) {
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
            appVersion: '1.32.0',
            phase: 'phase5c-r3-closure',
            environment: (env && env.ENVIRONMENT) || 'production',
            syntheticOnly: isSyntheticOnlyRuntime(env),
            backendVersion,
            assetDeliveryMode: assetCfg.mode,
            frontendAssetRef: assetCfg.ref,
            assetsPublicDir: assetCfg.assetsPublicDir || null,
            immutableAssetsConfigured: assetCfg.immutable,
            bibleStorageMode: 'private_kv_only',
            githubRuntimeBibleFetch: false,
            experimentalAiEnabled,
            aiControlDbBound: Boolean(env && env.AI_CONTROL_DB),
            oauthDiagnosticsEnabled: env && env.MCP_OAUTH_DIAGNOSTICS === '1',
            mcpEnabled: true,
            mcpToolsCount: 10,
            aiProviderStatus: 'NOT_CONFIGURED',
            authRequired: true,
            authNotConfigured: !auth.googleConfigured && !auth.googleOwnerConfigured && !auth.pinConfigured,
            googleConfigured: auth.googleConfigured,
            googleOwnerConfigured: auth.googleOwnerConfigured,
            pinAllowed: auth.pinAllowed,
            pinConfigured: auth.pinConfigured,
            cfAccessEnabled: auth.cfAccessEnabled,
            cfAccessVerified: auth.cfAccessVerified,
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

      /* 7. PIN Auth Endpoints (Cadangan — dinonaktifkan di staging & wajib OAuth aktif) */
      if (pathname === '/api/auth/setup' && method === 'POST') {
        if (!checkCsrfRequest(request, url)) {
          return jsonResponse({ ok: false, error: 'Permintaan lintas origin ditolak.' }, 403);
        }
        if (!isPinAllowedInRuntime(env)) {
          return jsonResponse({
            ok: false,
            code: 'PIN_AUTH_DISABLED_IN_STAGING',
            error: 'Autentikasi PIN / X-Writer-Key dinonaktifkan pada lingkungan staging / SYNTHETIC_ONLY. Gunakan Google OAuth + Cloudflare Access.'
          }, 403);
        }
        const existing = await env.TW_KV.get(PIN_KEY, 'json');
        if (existing) {
          return jsonResponse({ ok: false, error: 'Kunci Penulis sudah diatur sebelumnya.' }, 409);
        }
        const auth = await getAuthStatus(request, env, isSecure);
        if (!auth.googleConfigured || !auth.googleOwnerConfigured) {
          return jsonResponse({
            ok: false,
            code: 'OAUTH_CONFIGURATION_REQUIRED',
            error: 'Google OAuth dan whitelist email owner wajib dikonfigurasi sebelum menyiapkan Kunci/PIN cadangan (fail-closed).'
          }, 403);
        }
        if (!auth.unlockedByGoogle) {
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
        if (!isPinAllowedInRuntime(env)) {
          return jsonResponse({
            ok: false,
            code: 'PIN_AUTH_DISABLED_IN_STAGING',
            error: 'Autentikasi PIN / X-Writer-Key dinonaktifkan pada lingkungan staging / SYNTHETIC_ONLY.'
          }, 403);
        }
        if (await isPinRateLimited(request, env)) {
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
          await recordPinFailure(request, env);
          return jsonResponse({ ok: false, error: 'Kunci / PIN Penulis salah.' }, 401);
        }
        await clearPinFailures(request, env);
        return jsonResponse({ ok: true, unlocked: true });
      }

      if (pathname === '/api/auth/change' && method === 'POST') {
        if (!checkCsrfRequest(request, url)) {
          return jsonResponse({ ok: false, error: 'Permintaan lintas origin ditolak.' }, 403);
        }
        if (!isPinAllowedInRuntime(env)) {
          return jsonResponse({
            ok: false,
            code: 'PIN_AUTH_DISABLED_IN_STAGING',
            error: 'Autentikasi PIN / X-Writer-Key dinonaktifkan pada lingkungan staging / SYNTHETIC_ONLY.'
          }, 403);
        }
        const { denied, status } = await requireAuth(request, env, url, true);
        if (denied) return denied;
        if (await isPinRateLimited(request, env)) {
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
          await recordPinFailure(request, env);
          return jsonResponse({ ok: false, error: 'Kunci lama tidak cocok.' }, 401);
        }
        if (newPin.length < 4 || newPin.length > 128) {
          return jsonResponse({ ok: false, error: 'Kunci Baru harus terdiri dari 4–128 karakter.' }, 400);
        }
        await clearPinFailures(request, env);
        const nextRecord = await createPinRecord(newPin);
        await env.TW_KV.put(PIN_KEY, JSON.stringify(nextRecord));
        return jsonResponse({ ok: true, changed: true });
      }

      /* 8. Blokir seluruh akses langsung ke /data/* tanpa autentikasi */
      if (pathname.startsWith('/data/')) {
        const { denied } = await requireAuth(request, env, url, false);
        if (denied) return denied;
        if (pathname === '/data/bible.md' && method === 'GET') {
          let md = null;
          try {
            md = await loadOrSeedBible(env);
          } catch (err) {
            return jsonResponse({ ok: false, code: (err && err.code) || 'SYNTHETIC_ONLY_VIOLATION', error: err && err.message ? err.message : 'Akses canon ditolak.' }, (err && err.status) || 403);
          }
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
          let md = null;
          try {
            md = await loadOrSeedBible(env);
          } catch (err) {
            return jsonResponse({ ok: false, code: (err && err.code) || 'SYNTHETIC_ONLY_VIOLATION', error: err && err.message ? err.message : 'Akses canon ditolak.' }, (err && err.status) || 403);
          }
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
          if (isSyntheticOnlyRuntime(env)) {
            return jsonResponse({
              ok: false,
              code: 'SYNTHETIC_ONLY_VIOLATION',
              error: 'Penulisan Story Bible via API dinonaktifkan pada runtime SYNTHETIC_ONLY / staging.'
            }, 403);
          }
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
          const existingWs = await readWorkspaceFromKv(env);
          const merged = mergeWorkspace({ ...body, aiConfig: existingWs.aiConfig }, env);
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
          const raw = await readChapterFromKv(env, id);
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
        if (!experimentalAiEnabled) return jsonResponse({ ok: false, code: 'AI_EXPERIMENTAL_DISABLED' }, 404);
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
          try {
            inspectClientPolicyTampering(body, {
              source: 'http:/api/ai-agent/config',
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
            return jsonResponse(
              { ok: false, code: (err && err.code) || 'CLIENT_POLICY_OVERRIDE_FORBIDDEN', error: err && err.message ? err.message : 'Override kebijakan klien ditolak.' },
              (err && err.status) || 403,
              { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) }
            );
          }
          const ws = await readWorkspaceFromKv(env);
          ws.aiConfig = sanitizeAiConfig(body, ws.aiConfig, {
            enforceHardBudgetCeilings: true,
            enforceExperimentPrivacyPolicy: true,
            env
          });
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
        let md = null;
        try {
          md = await loadOrSeedBible(env);
        } catch (err) {
          return jsonResponse({ ok: false, code: (err && err.code) || 'SYNTHETIC_ONLY_VIOLATION', error: err && err.message ? err.message : 'Akses canon ditolak.' }, (err && err.status) || 403);
        }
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
        ws.aiConfig = sanitizeAiConfig(
          { ...(ws.aiConfig || {}), emergencyStop: active },
          ws.aiConfig,
          { enforceHardBudgetCeilings: true, enforceExperimentPrivacyPolicy: true, env }
        );
        if (!isSyntheticOnlyRuntime(env)) await env.TW_KV.put(WORKSPACE_KEY, JSON.stringify(ws));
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
        const { denied, status: authStatus } = await requireAuth(request, env, url, true);
        if (denied) return denied;
        const body = await parseJsonBody(request);
        let cleanBenchmark = null;
        try {
          cleanBenchmark = sanitizeClientBenchmarkBody(body || {}, env);
        } catch (err) {
          return jsonResponse(
            { ok: false, code: (err && err.code) || 'CLIENT_POLICY_OVERRIDE_FORBIDDEN', error: err && err.message ? err.message : 'Payload benchmark ditolak gateway.' },
            (err && err.status) || 403,
            { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) }
          );
        }
        const ws = await readWorkspaceFromKv(env);
        const controlStore = getRequestAiControlStore(env);
        const actorKey = (authStatus && authStatus.user && authStatus.user.email) || getClientIp(request);
        const result = await AI_AGENT_SERVICE.runBenchmark({
          candidates: cleanBenchmark.candidates,
          suite: cleanBenchmark.suite,
          includeNegativeControls: cleanBenchmark.includeNegativeControls,
          caseIds: cleanBenchmark.caseIds,
          idempotencyKey: cleanBenchmark.idempotencyKey,
          requestBody: body || {},
          actorKey,
          workspace: ws,
          controlStore,
          env
        });
        return jsonResponse(result.payload, result.status, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
      }

      if (pathname === '/api/ai-agent/smoke' && method === 'POST') {
        const { denied, status: authStatus } = await requireAuth(request, env, url, true);
        if (denied) return denied;
        const body = await parseJsonBody(request);
        let cleanSmoke = null;
        try {
          cleanSmoke = sanitizeClientSmokeBody(body || {}, env).sanitized;
        } catch (err) {
          return jsonResponse(
            { ok: false, code: (err && err.code) || 'CLIENT_POLICY_OVERRIDE_FORBIDDEN', error: err && err.message ? err.message : 'Payload smoke test ditolak gateway.' },
            (err && err.status) || 403,
            { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) }
          );
        }
        const ws = await readWorkspaceFromKv(env);
        const controlStore = getRequestAiControlStore(env);
        const actorKey = (authStatus && authStatus.user && authStatus.user.email) || getClientIp(request);
        const exactTarget = Boolean(getExactEditorRoute(cleanSmoke.targetModel));
        const smokeRes = await runOpenRouterSmokePlan({
          controlStore,
          env,
          config: ws.aiConfig,
          requestBody: body || {},
          explicitOwnerApproval: exactTarget && Boolean(authStatus?.user?.email) && cleanSmoke.mode === 'live' && cleanSmoke.dryRun !== true &&
            cleanSmoke.confirmLiveSmoke === true && cleanSmoke.confirmCost === true,
          modelId: exactTarget ? cleanSmoke.targetModel : undefined,
          actorKey,
          idempotencyKey: cleanSmoke.idempotencyKey || ''
        });
        return jsonResponse(
          smokeRes.payload || smokeRes,
          smokeRes.status || (smokeRes.ok ? 200 : 400),
          { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) }
        );
      }

      if (pathname === '/api/ai-agent' && method === 'POST') {
        const { denied, status: authStatus } = await requireAuth(request, env, url, true);
        if (denied) return denied;
        const body = await parseJsonBody(request);
        let md = null;
        try {
          md = await loadOrSeedBible(env);
        } catch (err) {
          return jsonResponse(
            { ok: false, code: (err && err.code) || 'SYNTHETIC_ONLY_VIOLATION', error: err && err.message ? err.message : 'Akses canon ditolak.' },
            (err && err.status) || 403,
            { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) }
          );
        }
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
          loadChapter: (cid) => readChapterFromKv(env, cid),
          env,
          signal: request.signal,
          controlStore
        });
        return jsonResponse(result.payload, result.status, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
      }

      if (pathname === '/api/ai-agent/reconcile') {
        if (method === 'GET') {
          const { denied } = await requireAuth(request, env, url, false);
          if (denied) return denied;
          const controlStore = getRequestAiControlStore(env);
          const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50) || 50));
          const list = await AI_AGENT_SERVICE.getPendingReconciliations({ controlStore, limit });
          return jsonResponse(list, 200, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
        }
        if (method === 'POST') {
          const { denied } = await requireAuth(request, env, url, true);
          if (denied) return denied;
          const body = await parseJsonBody(request);
          if (!body || typeof body !== 'object' || !body.reservationId) {
            return jsonResponse({ ok: false, code: 'BAD_REQUEST', error: 'reservationId wajib disertakan untuk rekonsiliasi.' }, 400);
          }
          const controlStore = getRequestAiControlStore(env);
          const res = await AI_AGENT_SERVICE.reconcileReservation({
            reservationId: String(body.reservationId).trim(),
            reconciliationId: typeof body.reconciliationId === 'string' ? body.reconciliationId.trim() : null,
            outcome: typeof body.outcome === 'string' ? body.outcome.trim() : 'settled',
            actualUsd: Number(body.actualUsd || 0),
            estimatedUsd: Number(body.estimatedUsd || 0),
            stagesCompleted: body.stagesCompleted === undefined || body.stagesCompleted === null ? null : Number(body.stagesCompleted),
            stageLedger: Array.isArray(body.stageLedger) ? body.stageLedger : null,
            note: typeof body.note === 'string' ? body.note : '',
            idempotencyStatus: typeof body.idempotencyStatus === 'string' ? body.idempotencyStatus : null,
            controlStore
          });
          return jsonResponse(res.payload, res.status, { 'X-TW-Backend-Version': getEffectiveBackendVersion(env) });
        }
        return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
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
    } catch (err) {
      if (err instanceof GatewayError) return jsonResponse({ ok: false, code: err.code, error: err.message }, err.status);
      const path = new URL(request.url).pathname;
      if (path.startsWith('/oauth/') || path.startsWith('/api/auth/google/') || path === '/mcp') {
        await oauthTrace(request, env, 'worker', 'request_failed', null, { storage: 'unknown' });
      }
      return jsonResponse({ ok: false, error: 'Kesalahan internal server.' }, 500);
    }
  }
};
