const BIBLE_KEY = 'bible:main';
const BIBLE_META_KEY = 'meta:bible';
const WORKSPACE_KEY = 'workspace:main';
const PIN_KEY = 'auth:pin';
const CHAPTER_PREFIX = 'chapter:';
const ASSET_VERSION = '4c0164e';
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com/bagus06bf-dev/The-world/4c0164eaff053361a5b0bf23eb9d11fe5a47b4c0';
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

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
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

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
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

async function getAuthStatus(request, env) {
  const pinRecord = await env.TW_KV.get(PIN_KEY, 'json');
  if (!pinRecord) {
    return { pinConfigured: false, unlocked: false, pinRecord: null };
  }
  const writerKey = String(request.headers.get('X-Writer-Key') || '').trim();
  if (!writerKey) {
    return { pinConfigured: true, unlocked: false, pinRecord };
  }
  const ok = await verifyPinRecord(writerKey, pinRecord);
  return { pinConfigured: true, unlocked: ok, pinRecord };
}

async function requireWriterAuth(request, env) {
  const status = await getAuthStatus(request, env);
  if (status.unlocked) return null;
  return jsonResponse(
    {
      ok: false,
      code: 'AUTH_REQUIRED',
      pinConfigured: status.pinConfigured,
      error: status.pinConfigured
        ? 'Kunci Penulis diperlukan atau tidak valid.'
        : 'Kunci Penulis belum diatur. Atur Kunci Penulis terlebih dahulu.'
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

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const pathname = decodeURIComponent(url.pathname);
      const method = request.method.toUpperCase();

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
          pinConfigured: auth.pinConfigured,
          unlocked: auth.unlocked,
          hasBible: Boolean(meta && meta.hasBible),
          updatedAt: meta ? meta.updatedAt : null
        });
      }

      /* Auth Endpoints */
      if (pathname === '/api/auth/setup' && method === 'POST') {
        const existing = await env.TW_KV.get(PIN_KEY, 'json');
        if (existing) {
          return jsonResponse({ ok: false, error: 'Kunci Penulis sudah diatur sebelumnya.' }, 409);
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
        const pinRecord = await env.TW_KV.get(PIN_KEY, 'json');
        if (!pinRecord) {
          return jsonResponse({ ok: false, error: 'Kunci Penulis belum diatur.' }, 400);
        }
        const body = await parseJsonBody(request);
        const oldPin = body && typeof body.oldPin === 'string' ? body.oldPin.trim() : '';
        const newPin = body && typeof body.newPin === 'string' ? body.newPin.trim() : '';
        const validOld = await verifyPinRecord(oldPin, pinRecord);
        if (!validOld) {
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
          const denied = await requireWriterAuth(request, env);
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
          const denied = await requireWriterAuth(request, env);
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
          const denied = await requireWriterAuth(request, env);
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
