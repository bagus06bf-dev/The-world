const BIBLE_KEY = 'bible:main';
const BIBLE_META_KEY = 'meta:bible';
const WORKSPACE_KEY = 'workspace:main';
const PIN_KEY = 'auth:pin';
const GOOGLE_OWNERS_KEY = 'auth:google_owners';
const OAUTH_STATE_PREFIX = 'oauth_state:';
const SESSION_PREFIX = 'session:';
const CHAPTER_PREFIX = 'chapter:';

const SESSION_COOKIE = 'tw_session';
const OAUTH_STATE_COOKIE = 'tw_oauth_state';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 hari
const OAUTH_STATE_TTL_SEC = 60 * 10; // 10 menit

const ASSET_VERSION = 'v1.19-google-auth';
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com/bagus06bf-dev/The-world/main';
const GITHUB_RAW_BIBLE = GITHUB_RAW_BASE + '/data/bible.md';
const PBKDF2_ITERATIONS = 100000;
const MEMORY_ASSETS = new Map();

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

const STATIC_ASSETS = {
  '/': { file: '/index.html', type: 'text/html; charset=utf-8', cache: 'no-store' },
  '/index.html': { file: '/index.html', type: 'text/html; charset=utf-8', cache: 'no-store' },
  '/css/styles.css': { file: '/css/styles.css', type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/js/parser.js': { file: '/js/parser.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/storage.js': { file: '/js/storage.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/bible-view.js': { file: '/js/bible-view.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/cards-view.js': { file: '/js/cards-view.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/writer-view.js': { file: '/js/writer-view.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/js/app.js': { file: '/js/app.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' }
};

function jsonResponse(data, status = 200, extraHeaders = null) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (Array.isArray(v)) {
        for (const item of v) headers.append(k, item);
      } else {
        headers.set(k, v);
      }
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function redirectResponse(location, cookies = []) {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store'
  });
  for (const c of cookies) headers.append('Set-Cookie', c);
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

function toBase64Url(bytes) {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomToken(byteLen = 32) {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(byteLen)));
}

async function sha256Base64Url(str) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return toBase64Url(new Uint8Array(digest));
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

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  const e = normalizeEmail(email);
  return e.length >= 5 && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

function parseEnvAllowedEmails(env) {
  const raw = String((env && env.GOOGLE_ALLOWED_EMAILS) || '').trim();
  if (!raw) return [];
  const set = new Set();
  for (const part of raw.split(/[\s,;]+/)) {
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

function isGoogleConfigured(env) {
  return Boolean(
    env &&
    typeof env.GOOGLE_CLIENT_ID === 'string' &&
    env.GOOGLE_CLIENT_ID.trim() &&
    typeof env.GOOGLE_CLIENT_SECRET === 'string' &&
    env.GOOGLE_CLIENT_SECRET.trim()
  );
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

async function getGoogleSession(request, env) {
  const cookies = parseCookies(request);
  const token = cookies[SESSION_COOKIE];
  if (!token || token.length < 16) return null;
  try {
    const session = await env.TW_KV.get(SESSION_PREFIX + token, 'json');
    if (!session || !session.email) return null;
    if (session.expiresAt && Date.parse(session.expiresAt) < Date.now()) {
      await env.TW_KV.delete(SESSION_PREFIX + token);
      return null;
    }
    return { token, ...session };
  } catch {
    return null;
  }
}

async function getAuthStatus(request, env) {
  const googleConfigured = isGoogleConfigured(env);
  const envEmails = parseEnvAllowedEmails(env);
  const [pinRecord, kvEmails, session] = await Promise.all([
    env.TW_KV.get(PIN_KEY, 'json'),
    readKvAllowedEmails(env),
    getGoogleSession(request, env)
  ]);

  const pinConfigured = Boolean(pinRecord);
  const allAllowed = new Set([...envEmails, ...kvEmails]);
  const googleOwnerConfigured = allAllowed.size > 0;

  let user = null;
  let unlockedByGoogle = false;
  if (session && session.email) {
    const email = normalizeEmail(session.email);
    const canWrite = allAllowed.has(email);
    unlockedByGoogle = canWrite;
    user = {
      email,
      name: String(session.name || email.split('@')[0]),
      picture: typeof session.picture === 'string' && session.picture.startsWith('https://') ? session.picture : '',
      canWrite
    };
  }

  let unlockedByPin = false;
  if (pinRecord) {
    const writerKey = String(request.headers.get('X-Writer-Key') || '').trim();
    if (writerKey) {
      unlockedByPin = await verifyPinRecord(writerKey, pinRecord);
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
    user,
    envEmails,
    kvEmails,
    pinRecord,
    session
  };
}

function checkSameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) {
    return false;
  }
  return true;
}

async function requireWriterAuth(request, env, url) {
  if (!checkSameOrigin(request, url)) {
    return jsonResponse({ ok: false, error: 'Permintaan lintas origin ditolak.' }, 403);
  }
  const status = await getAuthStatus(request, env);
  if (status.unlocked) return null;

  let errorMsg = 'Masuk dengan akun Google penulis atau gunakan Kunci Penulis untuk menyimpan ke Cloud.';
  if (status.user && !status.user.canWrite) {
    errorMsg = `Akun ${status.user.email} berada dalam Mode Baca. Masuk dengan akun Gmail penulis yang terdaftar atau gunakan Kunci Penulis.`;
  } else if (!status.googleConfigured && !status.pinConfigured) {
    errorMsg = 'Belum ada akun penulis atau Kunci Penulis yang diatur.';
  }

  return jsonResponse(
    {
      ok: false,
      code: 'AUTH_REQUIRED',
      googleConfigured: status.googleConfigured,
      googleOwnerConfigured: status.googleOwnerConfigured,
      pinConfigured: status.pinConfigured,
      user: status.user,
      error: errorMsg
    },
    401
  );
}

function mergeWorkspace(parsed) {
  const obj = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    ...DEFAULT_WORKSPACE,
    ...obj,
    chapterMeta: obj.chapterMeta && typeof obj.chapterMeta === 'object' ? obj.chapterMeta : {},
    pinnedRefs: Array.isArray(obj.pinnedRefs) ? obj.pinnedRefs : DEFAULT_WORKSPACE.pinnedRefs.slice(),
    recentChapters: Array.isArray(obj.recentChapters) ? obj.recentChapters : [],
    settings: { ...DEFAULT_WORKSPACE.settings, ...(obj.settings || {}) }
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

async function loadOrSeedBible(env) {
  const cached = await env.TW_KV.get(BIBLE_KEY, 'text');
  if (cached && cached.length >= 20) return cached;

  const ghRes = await fetch(GITHUB_RAW_BIBLE, { cf: { cacheTtl: 60 } });
  if (!ghRes.ok) return null;
  const md = await ghRes.text();
  if (!md || md.trim().length < 20) return null;

  await saveBibleToKv(env, md);
  return md;
}

async function loadOrSeedStaticAsset(env, assetMeta) {
  const memKey = ASSET_VERSION + ':' + assetMeta.file;
  const inMem = MEMORY_ASSETS.get(memKey);
  if (inMem) return inMem;

  const kvKey = 'asset:' + memKey;
  const inKv = await env.TW_KV.get(kvKey, 'text');
  if (inKv && inKv.length > 0) {
    MEMORY_ASSETS.set(memKey, inKv);
    return inKv;
  }

  const ghRes = await fetch(GITHUB_RAW_BASE + assetMeta.file, { cf: { cacheTtl: 60 } });
  if (!ghRes.ok) return null;
  const body = await ghRes.text();
  if (!body) return null;

  MEMORY_ASSETS.set(memKey, body);
  await env.TW_KV.put(kvKey, body);
  return body;
}

async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function handleGoogleLogin(request, env, url) {
  const isSecure = url.protocol === 'https:';
  if (!isGoogleConfigured(env)) {
    return redirectResponse('/?auth_error=google_not_configured');
  }

  const state = randomToken(24);
  const codeVerifier = randomToken(32);
  const codeChallenge = await sha256Base64Url(codeVerifier);
  const redirectUri = url.origin + '/api/auth/google/callback';

  await env.TW_KV.put(
    OAUTH_STATE_PREFIX + state,
    JSON.stringify({
      codeVerifier,
      redirectUri,
      createdAt: new Date().toISOString()
    }),
    { expirationTtl: OAUTH_STATE_TTL_SEC }
  );

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', env.GOOGLE_CLIENT_ID.trim());
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  return redirectResponse(authUrl.toString(), [
    buildCookie(OAUTH_STATE_COOKIE, state, { maxAge: OAUTH_STATE_TTL_SEC, secure: isSecure })
  ]);
}

async function handleGoogleCallback(request, env, url) {
  const isSecure = url.protocol === 'https:';
  const clearState = clearCookie(OAUTH_STATE_COOKIE, isSecure);

  if (!isGoogleConfigured(env)) {
    return redirectResponse('/?auth_error=google_not_configured', [clearState]);
  }

  const oauthErr = url.searchParams.get('error');
  if (oauthErr) {
    const code = oauthErr === 'access_denied' ? 'cancelled' : 'oauth_failed';
    return redirectResponse('/?auth_error=' + encodeURIComponent(code), [clearState]);
  }

  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const cookies = parseCookies(request);
  const cookieState = cookies[OAUTH_STATE_COOKIE] || '';

  if (!code || !state || !cookieState || state !== cookieState) {
    return redirectResponse('/?auth_error=invalid_state', [clearState]);
  }

  const stateKey = OAUTH_STATE_PREFIX + state;
  const savedState = await env.TW_KV.get(stateKey, 'json');
  await env.TW_KV.delete(stateKey);
  if (!savedState || !savedState.codeVerifier || !savedState.redirectUri) {
    return redirectResponse('/?auth_error=invalid_state', [clearState]);
  }

  const tokenBody = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID.trim(),
    client_secret: env.GOOGLE_CLIENT_SECRET.trim(),
    code,
    code_verifier: savedState.codeVerifier,
    grant_type: 'authorization_code',
    redirect_uri: savedState.redirectUri
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody.toString()
  });

  if (!tokenRes.ok) {
    return redirectResponse('/?auth_error=token_exchange_failed', [clearState]);
  }
  const tokenJson = await tokenRes.json();
  const accessToken = tokenJson && tokenJson.access_token;
  if (!accessToken) {
    return redirectResponse('/?auth_error=token_exchange_failed', [clearState]);
  }

  const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: 'Bearer ' + accessToken }
  });
  if (!userRes.ok) {
    return redirectResponse('/?auth_error=userinfo_failed', [clearState]);
  }

  const profile = await userRes.json();
  const email = normalizeEmail(profile && profile.email);
  const emailVerified = Boolean(profile && (profile.email_verified === true || profile.email_verified === 'true'));
  if (!isValidEmail(email) || !emailVerified) {
    return redirectResponse('/?auth_error=unverified_email', [clearState]);
  }

  const envEmails = parseEnvAllowedEmails(env);
  let kvEmails = await readKvAllowedEmails(env);
  const pinRecord = await env.TW_KV.get(PIN_KEY, 'json');

  // Klaim pemilik awal otomatis hanya jika belum ada daftar email maupun Kunci/PIN
  if (envEmails.length === 0 && kvEmails.length === 0 && !pinRecord) {
    kvEmails = await writeKvAllowedEmails(env, [email]);
  }

  const canWrite = envEmails.includes(email) || kvEmails.includes(email);
  const sessionToken = randomToken(32);
  const now = Date.now();
  const sessionRecord = {
    provider: 'google',
    sub: String(profile.sub || ''),
    email,
    name: String(profile.name || email.split('@')[0]),
    picture: typeof profile.picture === 'string' && profile.picture.startsWith('https://') ? profile.picture : '',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_SEC * 1000).toISOString()
  };

  await env.TW_KV.put(SESSION_PREFIX + sessionToken, JSON.stringify(sessionRecord), {
    expirationTtl: SESSION_TTL_SEC
  });

  const sessionCookie = buildCookie(SESSION_COOKIE, sessionToken, {
    maxAge: SESSION_TTL_SEC,
    secure: isSecure
  });

  const target = canWrite ? '/?auth_login=google' : '/?auth_login=readonly';
  return redirectResponse(target, [clearState, sessionCookie]);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const pathname = decodeURIComponent(url.pathname);
      const method = request.method.toUpperCase();
      const isSecure = url.protocol === 'https:';

      /* API Status */
      if (pathname === '/api/status' && method === 'GET') {
        const auth = await getAuthStatus(request, env);
        let meta = await env.TW_KV.get(BIBLE_META_KEY, 'json');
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
        return jsonResponse({
          ok: true,
          mode: 'cloud',
          authRequired: true,
          googleConfigured: auth.googleConfigured,
          googleOwnerConfigured: auth.googleOwnerConfigured,
          pinConfigured: auth.pinConfigured,
          unlocked: auth.unlocked,
          authMethod: auth.authMethod,
          user: auth.user,
          hasBible: Boolean(meta && meta.hasBible),
          updatedAt: meta ? meta.updatedAt : null
        });
      }

      /* Google OAuth Endpoints */
      if (pathname === '/api/auth/google/login' && method === 'GET') {
        return await handleGoogleLogin(request, env, url);
      }

      if (pathname === '/api/auth/google/callback' && method === 'GET') {
        return await handleGoogleCallback(request, env, url);
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        if (!checkSameOrigin(request, url)) {
          return jsonResponse({ ok: false, error: 'Permintaan lintas origin ditolak.' }, 403);
        }
        const cookies = parseCookies(request);
        const token = cookies[SESSION_COOKIE];
        if (token) {
          await env.TW_KV.delete(SESSION_PREFIX + token);
        }
        return jsonResponse(
          { ok: true },
          200,
          { 'Set-Cookie': clearCookie(SESSION_COOKIE, isSecure) }
        );
      }

      /* Whitelist Email Penulis Management */
      if (pathname === '/api/auth/owners') {
        if (method === 'GET') {
          const denied = await requireWriterAuth(request, env, url);
          if (denied) return denied;
          const auth = await getAuthStatus(request, env);
          return jsonResponse({
            ok: true,
            envEmails: auth.envEmails,
            kvEmails: auth.kvEmails
          });
        }
        if (method === 'POST') {
          const denied = await requireWriterAuth(request, env, url);
          if (denied) return denied;
          const body = await parseJsonBody(request);
          const action = body && typeof body.action === 'string' ? body.action.trim() : '';
          const email = normalizeEmail(body && body.email);
          if (!isValidEmail(email)) {
            return jsonResponse({ ok: false, error: 'Format alamat email tidak valid.' }, 400);
          }

          const envEmails = parseEnvAllowedEmails(env);
          const kvEmails = await readKvAllowedEmails(env);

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
                error: 'Email ini diatur lewat variabel lingkungan Cloudflare (GOOGLE_ALLOWED_EMAILS).'
              }, 400);
            }
            const nextList = kvEmails.filter((e) => e !== email);
            const auth = await getAuthStatus(request, env);
            if (auth.unlockedByGoogle && !auth.unlockedByPin && envEmails.length === 0 && nextList.length === 0) {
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

      /* PIN Auth Endpoints (Cadangan) */
      if (pathname === '/api/auth/setup' && method === 'POST') {
        if (!checkSameOrigin(request, url)) {
          return jsonResponse({ ok: false, error: 'Permintaan lintas origin ditolak.' }, 403);
        }
        const existing = await env.TW_KV.get(PIN_KEY, 'json');
        if (existing) {
          return jsonResponse({ ok: false, error: 'Kunci Penulis sudah diatur sebelumnya.' }, 409);
        }
        // Jika daftar pemilik Google sudah aktif, hanya penulis terotentikasi yang boleh menambah PIN cadangan
        const auth = await getAuthStatus(request, env);
        if (auth.googleOwnerConfigured && !auth.unlocked) {
          return jsonResponse({
            ok: false,
            error: 'Masuk terlebih dahulu dengan akun Google penulis untuk menambahkan Kunci/PIN cadangan.'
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
        const pinRecord = await env.TW_KV.get(PIN_KEY, 'json');
        if (!pinRecord) {
          return jsonResponse({ ok: false, error: 'Kunci Penulis belum diatur.' }, 400);
        }
        const body = await parseJsonBody(request);
        const pin = body && typeof body.pin === 'string' ? body.pin.trim() : '';
        const ok = await verifyPinRecord(pin, pinRecord);
        if (!ok) {
          return jsonResponse({ ok: false, error: 'Kunci / PIN Penulis salah.' }, 401);
        }
        return jsonResponse({ ok: true, unlocked: true });
      }

      if (pathname === '/api/auth/change' && method === 'POST') {
        if (!checkSameOrigin(request, url)) {
          return jsonResponse({ ok: false, error: 'Permintaan lintas origin ditolak.' }, 403);
        }
        const pinRecord = await env.TW_KV.get(PIN_KEY, 'json');
        if (!pinRecord) {
          return jsonResponse({ ok: false, error: 'Kunci Penulis belum diatur.' }, 400);
        }
        const body = await parseJsonBody(request);
        const oldPin = body && typeof body.oldPin === 'string' ? body.oldPin.trim() : '';
        const newPin = body && typeof body.newPin === 'string' ? body.newPin.trim() : '';
        const auth = await getAuthStatus(request, env);
        const validOld = oldPin ? await verifyPinRecord(oldPin, pinRecord) : false;
        if (!validOld && !auth.unlockedByGoogle) {
          return jsonResponse({ ok: false, error: 'Kunci lama tidak cocok.' }, 401);
        }
        if (newPin.length < 4 || newPin.length > 128) {
          return jsonResponse({ ok: false, error: 'Kunci Baru harus terdiri dari 4–128 karakter.' }, 400);
        }
        const nextRecord = await createPinRecord(newPin);
        await env.TW_KV.put(PIN_KEY, JSON.stringify(nextRecord));
        return jsonResponse({ ok: true, changed: true });
      }

      /* Story Bible API */
      if (pathname === '/api/bible' || pathname === '/data/bible.md') {
        if (method === 'GET') {
          const md = await loadOrSeedBible(env);
          if (!md) return jsonResponse({ ok: false, error: 'Story Bible belum ditemukan.' }, 404);
          return new Response(md, {
            status: 200,
            headers: {
              'Content-Type': 'text/markdown; charset=utf-8',
              'Cache-Control': 'no-store'
            }
          });
        }
        if (method === 'PUT' && pathname === '/api/bible') {
          const denied = await requireWriterAuth(request, env, url);
          if (denied) return denied;
          const md = await request.text();
          if (!md || md.trim().length < 20) {
            return jsonResponse({ ok: false, error: 'Konten story bible tidak valid.' }, 400);
          }
          const saved = await saveBibleToKv(env, md);
          return jsonResponse({ ok: true, bytes: saved.bytes, savedAt: saved.updatedAt });
        }
      }

      /* Workspace API */
      if (pathname === '/api/workspace') {
        if (method === 'GET') {
          const ws = await readWorkspaceFromKv(env);
          return jsonResponse(ws);
        }
        if (method === 'PUT') {
          const denied = await requireWriterAuth(request, env, url);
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

      /* Chapters API */
      const chMatch = /^\/api\/chapters\/(N\d{3})$/.exec(pathname);
      if (chMatch) {
        const id = chMatch[1];
        const key = CHAPTER_PREFIX + id;
        if (method === 'GET') {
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
          const denied = await requireWriterAuth(request, env, url);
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

      /* Static Frontend Assets */
      if (method === 'GET' || method === 'HEAD') {
        const asset = STATIC_ASSETS[pathname];
        if (asset) {
          const body = await loadOrSeedStaticAsset(env, asset);
          if (!body) {
            return new Response('Gagal memuat aset aplikasi.', {
              status: 502,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            });
          }
          return new Response(method === 'HEAD' ? null : body, {
            status: 200,
            headers: {
              'Content-Type': asset.type,
              'Cache-Control': asset.cache
            }
          });
        }
      }

      return new Response('Berkas tidak ditemukan.', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    } catch (err) {
      return jsonResponse({ ok: false, error: err && err.message ? err.message : 'Kesalahan internal server.' }, 500);
    }
  }
};
