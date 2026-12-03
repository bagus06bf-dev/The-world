import { authStore } from './auth-store.js';
/*
 * THE WORLD STUDIO — OAuth 2.1 Authorization Server & Resource Protection untuk MCP
 * Mendukung:
 * - RFC 9728 OAuth 2.0 Protected Resource Metadata (/.well-known/oauth-protected-resource)
 * - RFC 8414 OAuth 2.0 Authorization Server Metadata (/.well-known/oauth-authorization-server & openid-configuration)
 * - RFC 7591 Dynamic Client Registration (/oauth/register) + Static Gemini & Claude OAuth Clients terpisah dari Google Login
 * - Opsional Client ID Metadata Documents / CIMD (bila MCP_CIMD_ENABLED=1) dengan proteksi SSRF & loopback RFC 8252
 * - OAuth 2.1 Authorization Code + PKCE S256 wajib (/oauth/authorize, /oauth/consent, /oauth/token, /oauth/revoke)
 * - Google OAuth (GOOGLE_CLIENT_ID/SECRET) sebagai Upstream Identity Provider + Whitelist GOOGLE_ALLOWED_EMAILS
 */

const MCP_TX_PREFIX = 'mcp_tx:';
const CODE_PREFIX = 'code:';
const FAMILY_PREFIX = 'family:';

const MCP_TX_COOKIE_SECURE = '__Host-tw_mcp_tx';
const MCP_TX_COOKIE_DEV = 'tw_mcp_tx';

const MCP_TX_TTL_SEC = 60 * 10; // 10 menit
const AUTH_CODE_TTL_SEC = 60 * 10; // 10 menit
const ACCESS_TOKEN_TTL_SEC = 60 * 60; // 1 jam
const REFRESH_TOKEN_TTL_SEC = 60 * 60 * 24 * 90; // 90 hari

const DEFAULT_GEMINI_CLIENT_ID = 'theworld-gemini-mcp';
const DEFAULT_CLAUDE_CLIENT_ID = 'theworld-claude-mcp';
const SUPPORTED_SCOPES = ['mcp:read'];

const CIMD_MAX_BYTES = 5 * 1024;
const CIMD_TIMEOUT_MS = 5000;
const CIMD_CACHE_TTL_MS = 10 * 60 * 1000;
const CIMD_CACHE_MAX_ENTRIES = 32;
const cimdClientCache = new Map();

const GEMINI_REDIRECT_HOSTS = new Set([
  'oauth-redirect.googleusercontent.com',
  'oauth-redirect-sandbox.googleusercontent.com',
  'oauth-redirect-test.googleusercontent.com',
  'gemini.google.com',
  'vertexaisearch.cloud.google.com',
  'developers.google.com'
]);

let cachedAesKeySecret = null;
let cachedAesKey = null;

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function toBase64Url(bytes) {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64url) {
  let b64 = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomToken(byteLen = 32) {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(byteLen)));
}

export async function sha256Base64Url(str) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str || '')));
  return toBase64Url(new Uint8Array(digest));
}

export async function timingSafeEqualStrings(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(sa)),
    crypto.subtle.digest('SHA-256', enc.encode(sb))
  ]);
  const ua = new Uint8Array(ha);
  const ub = new Uint8Array(hb);
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < ua.length; i++) diff |= ua[i] ^ ub[i];
  return diff === 0;
}

async function getAeadKey(env) {
  const seed = String((env && (env.MCP_TOKEN_SECRET || env.GOOGLE_CLIENT_SECRET)) || '').trim();
  if (!seed) {
    throw new Error('Server secret belum dikonfigurasi untuk kriptografi OAuth MCP.');
  }
  if (cachedAesKey && cachedAesKeySecret === seed) {
    return cachedAesKey;
  }
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(seed), 'HKDF', false, ['deriveKey']);
  const derived = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: enc.encode('theworld-studio-mcp-oauth-salt-v1'),
      info: enc.encode('theworld-studio-mcp-aead-aes256gcm-v1')
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  cachedAesKeySecret = seed;
  cachedAesKey = derived;
  return derived;
}

async function sealPayload(env, prefix, payload) {
  const key = await getAeadKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const aad = new TextEncoder().encode(prefix);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plaintext)
  );
  const combined = new Uint8Array(iv.length + ciphertext.length);
  combined.set(iv, 0);
  combined.set(ciphertext, iv.length);
  return prefix + toBase64Url(combined);
}

async function unsealPayload(env, prefix, token) {
  if (typeof token !== 'string' || !token.startsWith(prefix)) return null;
  try {
    const raw = fromBase64Url(token.slice(prefix.length));
    if (raw.length < 29) return null;
    const iv = raw.slice(0, 12);
    const ciphertext = raw.slice(12);
    const key = await getAeadKey(env);
    const aad = new TextEncoder().encode(prefix);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad },
      key,
      ciphertext
    );
    const parsed = JSON.parse(new TextDecoder().decode(plaintext));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function oauthCorsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id',
    'Access-Control-Expose-Headers': 'WWW-Authenticate, MCP-Protocol-Version, Mcp-Session-Id',
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ...extra
  };
}

function oauthJson(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: oauthCorsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders
    })
  });
}

function oauthError(error, description, status = 400, extraHeaders = {}) {
  return oauthJson(
    {
      error,
      ...(description ? { error_description: description } : {})
    },
    status,
    extraHeaders
  );
}

// A display-only digest can correlate requests, including a negative KV read.
// It is never accepted as proof of possession.
export async function flowLabel(id) {
  return (await sha256Base64Url('oauth-trace/v1/' + id)).slice(0, 16);
}

export async function oauthTrace(request, env, stage, reason, id, {
  cookiePresent = null, txMatches = null, storage = 'not_read', expired = null, upstreamState = null
} = {}) {
  if (env.MCP_OAUTH_DIAGNOSTICS !== '1') return null;
  const correlation = id ? await flowLabel(id) : crypto.randomUUID();
  console.info(JSON.stringify({
    event: 'mcp_oauth', correlation, stage, reason, cookiePresent, txMatches, storage,
    expired, colo: request.cf?.colo || null,
    ...(upstreamState ? { upstreamCorrelation: await flowLabel(upstreamState) } : {})
  }));
  return correlation;
}

function baseTxCookieName(isSecure) {
  return isSecure ? MCP_TX_COOKIE_SECURE : MCP_TX_COOKIE_DEV;
}

function buildTxCookie(name, isSecure, value, maxAge = MCP_TX_TTL_SEC) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

export function getStaticGeminiClientId(env) {
  const configured = String((env && env.MCP_GEMINI_CLIENT_ID) || '').trim();
  return configured || DEFAULT_GEMINI_CLIENT_ID;
}

export function getStaticClaudeClientId(env) {
  const configured = String((env && env.MCP_CLAUDE_CLIENT_ID) || '').trim();
  return configured || DEFAULT_CLAUDE_CLIENT_ID;
}

export function isCimdEnabled(env) {
  return Boolean(env && env.MCP_CIMD_ENABLED === '1');
}

function getExtraAllowedRedirectUris(env) {
  const raw = String((env && env.MCP_ALLOWED_REDIRECT_URIS) || '').trim();
  if (!raw) return [];
  return raw.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
}

function isAllowedOpenAiRedirectUri(parsed) {
  if (parsed.search !== '') return false;
  const host = parsed.hostname.toLowerCase();
  if (host === 'chatgpt.com') {
    if (parsed.pathname === '/connector_platform_oauth_redirect') return true;
    return /^\/connector\/oauth\/(?!\.+$)[A-Za-z0-9._~-]{1,128}$/.test(parsed.pathname);
  }
  if (host === 'platform.openai.com') {
    return parsed.pathname === '/apps-manage/oauth';
  }
  return false;
}

function isAllowedAnthropicRedirectUri(parsed) {
  if (parsed.search !== '' || parsed.port !== '') return false;
  const host = parsed.hostname.toLowerCase();
  if (host === 'claude.ai' || host === 'claude.com') {
    return parsed.pathname === '/api/mcp/auth_callback';
  }
  return false;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function matchesClientRedirectUri(registeredUri, requestedUri, { allowLoopbackPortAgnostic = false } = {}) {
  if (registeredUri === requestedUri) return true;
  if (!allowLoopbackPortAgnostic) return false;
  let a;
  let b;
  try {
    a = new URL(registeredUri);
    b = new URL(requestedUri);
  } catch {
    return false;
  }
  if (a.protocol !== 'http:' || b.protocol !== 'http:') return false;
  if (a.port !== '') return false;
  const hostA = a.hostname.toLowerCase();
  const hostB = b.hostname.toLowerCase();
  return (
    LOOPBACK_HOSTS.has(hostA) &&
    hostA === hostB &&
    a.pathname === b.pathname &&
    a.search === b.search &&
    !b.hash &&
    !b.username &&
    !b.password
  );
}

function isSafeCimdUrl(value) {
  if (typeof value !== 'string' || value.length < 10 || value.length > 500 || !value.startsWith('https://')) {
    return false;
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.href !== value) return false;
  if (parsed.port || parsed.search || parsed.hash || parsed.username || parsed.password) return false;
  if (parsed.pathname.length <= 1) return false;
  const segments = parsed.pathname.split('/');
  if (segments.some((seg) => seg === '.' || seg === '..')) return false;

  const host = parsed.hostname.toLowerCase();
  if (!host.includes('.')) return false;
  if (
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa') ||
    host.endsWith('.lan') ||
    host.endsWith('.home')
  ) {
    return false;
  }
  if (
    host.startsWith('[') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    /^(0x[0-9a-f]+|\d+)$/i.test(host)
  ) {
    return false;
  }
  return true;
}

async function readBoundedText(response, maxBytes) {
  const reader = response.body && typeof response.body.getReader === 'function' ? response.body.getReader() : null;
  if (!reader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) return null;
    return text;
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function resolveCimdClient(clientId, env) {
  if (!isSafeCimdUrl(clientId)) return null;

  const now = Date.now();
  const cached = cimdClientCache.get(clientId);
  if (cached && cached.expiresAt > now) {
    return cached.redirectUris.every((u) => isAllowedMcpRedirectUri(u, env)) ? cached.client : null;
  }
  if (cached) cimdClientCache.delete(clientId);

  let response;
  try {
    response = await fetch(clientId, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'TheWorldStudio-MCP-OAuth/1.0'
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(CIMD_TIMEOUT_MS)
    });
  } catch {
    return null;
  }

  if (!response || response.status !== 200) return null;

  let rawText;
  try {
    rawText = await readBoundedText(response, CIMD_MAX_BYTES);
  } catch {
    return null;
  }
  if (!rawText) return null;

  let doc;
  try {
    doc = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
  if (doc.client_id !== clientId) return null;
  if (doc.client_secret !== undefined) return null;

  const supportedMethods = Array.isArray(doc.token_endpoint_auth_methods_supported)
    ? doc.token_endpoint_auth_methods_supported.map((m) => String(m || '').trim()).filter(Boolean)
    : null;
  const singleMethod = doc.token_endpoint_auth_method ? String(doc.token_endpoint_auth_method).trim() : null;
  const supportsNone = supportedMethods
    ? supportedMethods.includes('none')
    : (!singleMethod || singleMethod === 'none');
  if (!supportsNone) return null;

  if (doc.grant_types !== undefined) {
    if (!Array.isArray(doc.grant_types)) return null;
    const grants = doc.grant_types.map((g) => String(g || '').trim()).filter(Boolean);
    if (!grants.includes('authorization_code') || grants.includes('client_credentials')) return null;
  }

  if (doc.response_types !== undefined) {
    if (!Array.isArray(doc.response_types)) return null;
    const responses = doc.response_types.map((r) => String(r || '').trim()).filter(Boolean);
    if (!responses.includes('code')) return null;
  }

  if (!Array.isArray(doc.redirect_uris) || doc.redirect_uris.length < 1 || doc.redirect_uris.length > 10) {
    return null;
  }
  const uris = [];
  for (const rawUri of doc.redirect_uris) {
    const u = String(rawUri || '').trim();
    if (!u) return null;
    if (!uris.includes(u)) uris.push(u);
  }
  if (!uris.every((u) => isAllowedMcpRedirectUri(u, env))) return null;

  const client = {
    clientId,
    clientName: new URL(clientId).hostname.toLowerCase(),
    isStatic: false,
    isCimd: true,
    authMethod: 'none',
    secretHash: null,
    redirectUris: uris
  };

  if (cimdClientCache.size >= CIMD_CACHE_MAX_ENTRIES) {
    const oldestKey = cimdClientCache.keys().next().value;
    if (oldestKey) cimdClientCache.delete(oldestKey);
  }
  cimdClientCache.set(clientId, {
    client,
    redirectUris: uris,
    expiresAt: now + CIMD_CACHE_TTL_MS
  });

  return client;
}

export function isAllowedMcpRedirectUri(uriStr, env) {
  if (typeof uriStr !== 'string' || uriStr.length < 10 || uriStr.length > 2048) return false;
  let parsed;
  try {
    parsed = new URL(uriStr);
  } catch {
    return false;
  }
  if (parsed.hash || parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase();

  // Loopback HTTP diizinkan untuk Claude Code, mcp-remote, MCP Inspector & pengujian lokal sesuai RFC 8252 / OAuth 2.1
  if (parsed.protocol === 'http:') {
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  }

  if (parsed.protocol !== 'https:') return false;

  if (GEMINI_REDIRECT_HOSTS.has(host)) {
    if (host.endsWith('.googleusercontent.com')) {
      return parsed.pathname.startsWith('/r/') || parsed.pathname.startsWith('/a/');
    }
    return true;
  }

  if (isAllowedOpenAiRedirectUri(parsed)) {
    return true;
  }

  if (isAllowedAnthropicRedirectUri(parsed)) {
    return true;
  }

  const extras = getExtraAllowedRedirectUris(env);
  return extras.includes(uriStr);
}

function isValidPkceCodeChallenge(ch) {
  return typeof ch === 'string' && ch.length >= 43 && ch.length <= 128 && /^[A-Za-z0-9\-._~]+$/.test(ch);
}

function isValidPkceCodeVerifier(v) {
  return typeof v === 'string' && v.length >= 43 && v.length <= 128 && /^[A-Za-z0-9\-._~]+$/.test(v);
}

async function resolveMcpClient(clientId, env) {
  if (!clientId || typeof clientId !== 'string' || clientId.length > 4096) return null;

  const googleLoginClientId = String((env && env.GOOGLE_CLIENT_ID) || '').trim();
  if (googleLoginClientId && clientId === googleLoginClientId) {
    return { forbiddenGoogleLoginClient: true };
  }

  const staticId = getStaticGeminiClientId(env);
  if (clientId === staticId) {
    const staticSecret = String((env && env.MCP_GEMINI_CLIENT_SECRET) || '').trim();
    return {
      clientId: staticId,
      clientName: 'Google Gemini Connected App',
      isStatic: true,
      authMethod: staticSecret ? 'client_secret' : 'none',
      staticSecret,
      redirectUris: null // Divalidasi dengan isAllowedMcpRedirectUri
    };
  }

  const staticClaudeId = getStaticClaudeClientId(env);
  if (clientId === staticClaudeId) {
    const staticClaudeSecret = String((env && env.MCP_CLAUDE_CLIENT_SECRET) || '').trim();
    return {
      clientId: staticClaudeId,
      clientName: 'Anthropic Claude Connected App',
      isStatic: true,
      authMethod: staticClaudeSecret ? 'client_secret' : 'none',
      staticSecret: staticClaudeSecret,
      redirectUris: null // Divalidasi dengan isAllowedMcpRedirectUri
    };
  }

  if (clientId.startsWith('mcp_dyn_')) {
    const data = await unsealPayload(env, 'mcp_dyn_', clientId);
    if (!data || data.v !== 1 || !Array.isArray(data.redirect_uris) || !data.redirect_uris.length) {
      return null;
    }
    return {
      clientId,
      clientName: String(data.name || 'MCP Client'),
      isStatic: false,
      authMethod: data.auth_method || 'none',
      secretHash: data.secret_hash || null,
      redirectUris: data.redirect_uris
    };
  }

  if (isCimdEnabled(env) && isSafeCimdUrl(clientId)) {
    return await resolveCimdClient(clientId, env);
  }

  return null;
}

function extractClientCredentials(request, params) {
  let clientId = params.get('client_id') || '';
  let clientSecret = params.get('client_secret') || '';

  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Basic ')) {
    try {
      const decoded = atob(authHeader.slice(6).trim());
      const idx = decoded.indexOf(':');
      if (idx !== -1) {
        const basicId = decodeURIComponent(decoded.slice(0, idx).replace(/\+/g, ' '));
        const basicSec = decodeURIComponent(decoded.slice(idx + 1).replace(/\+/g, ' '));
        if (!clientId) clientId = basicId;
        if (!clientSecret) clientSecret = basicSec;
      }
    } catch {
      /* abaikan header Basic yang rusak */
    }
  }

  return { clientId: clientId.trim(), clientSecret: clientSecret.trim() };
}

async function verifyClientAuthentication(client, providedSecret) {
  if (!client || client.forbiddenGoogleLoginClient) return false;
  if (client.isStatic) {
    if (!client.staticSecret) return true;
    if (!providedSecret) return false;
    return await timingSafeEqualStrings(providedSecret, client.staticSecret);
  }
  if (client.authMethod === 'none' || !client.secretHash) {
    return true;
  }
  if (!providedSecret) return false;
  const actualHash = await sha256Base64Url(providedSecret);
  return await timingSafeEqualStrings(actualHash, client.secretHash);
}

export function buildProtectedResourceMetadata(url) {
  const origin = url.origin;
  return {
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    scopes_supported: SUPPORTED_SCOPES,
    bearer_methods_supported: ['header'],
    resource_name: 'THE WORLD — Canon & Writing Studio MCP',
    resource_documentation: `${origin}/`
  };
}

export function buildAuthorizationServerMetadata(url, env = null) {
  const origin = url.origin;
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    authorization_response_iss_parameter_supported: true,
    ...(isCimdEnabled(env) ? { client_id_metadata_document_supported: true } : {}),
    scopes_supported: SUPPORTED_SCOPES,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    service_documentation: `${origin}/`
  };
}

export function mcpUnauthorizedResponse(url, error = null, errorDescription = null) {
  const metadataUrl = `${url.origin}/.well-known/oauth-protected-resource/mcp`;
  const parts = [
    'Bearer realm="the-world-studio-mcp"',
    `resource_metadata="${metadataUrl}"`,
    'scope="mcp:read"'
  ];
  if (error) parts.push(`error="${error}"`);
  if (errorDescription) parts.push(`error_description="${errorDescription.replace(/"/g, "'")}"`);

  return oauthJson(
    {
      error: error || 'unauthorized',
      error_description: errorDescription || 'Token Bearer OAuth 2.1 diperlukan untuk mengakses MCP Server.'
    },
    401,
    { 'WWW-Authenticate': parts.join(', ') }
  );
}

export async function handleOAuthDiscovery(request, url, env = null) {
  const pathname = decodeURIComponent(url.pathname);
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: oauthCorsHeaders() });
  }
  if (method !== 'GET' && method !== 'HEAD') {
    return oauthError('invalid_request', 'Metode HTTP tidak didukung.', 405);
  }

  if (
    pathname === '/.well-known/oauth-protected-resource' ||
    pathname === '/.well-known/oauth-protected-resource/mcp'
  ) {
    const body = JSON.stringify(buildProtectedResourceMetadata(url));
    return new Response(method === 'HEAD' ? null : body, {
      status: 200,
      headers: oauthCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }

  if (
    pathname === '/.well-known/oauth-authorization-server' ||
    pathname === '/.well-known/oauth-authorization-server/mcp'
  ) {
    const body = JSON.stringify(buildAuthorizationServerMetadata(url, env));
    return new Response(method === 'HEAD' ? null : body, {
      status: 200,
      headers: oauthCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }

  if (
    pathname === '/.well-known/openid-configuration' ||
    pathname === '/.well-known/openid-configuration/mcp'
  ) {
    return oauthError(
      'not_found',
      'OpenID Connect tidak diaktifkan pada server MCP ini; gunakan OAuth 2.1 Authorization Server Metadata (/.well-known/oauth-authorization-server).',
      404
    );
  }

  return null;
}

export async function handleDynamicClientRegistration(request, env) {
  if (request.method.toUpperCase() === 'OPTIONS') {
    return new Response(null, { status: 204, headers: oauthCorsHeaders() });
  }
  if (request.method.toUpperCase() !== 'POST') {
    return oauthError('invalid_request', 'Gunakan metode POST untuk registrasi client.', 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    await oauthTrace(request, env, 'register', 'invalid_json', null);
    return oauthError('invalid_client_metadata', 'Payload JSON registrasi client tidak valid.', 400);
  }
  if (!body || typeof body !== 'object') {
    await oauthTrace(request, env, 'register', 'empty_metadata', null);
    return oauthError('invalid_client_metadata', 'Metadata client kosong.', 400);
  }

  const redirectUris = body.redirect_uris;
  if (!Array.isArray(redirectUris) || redirectUris.length < 1 || redirectUris.length > 20) {
    await oauthTrace(request, env, 'register', 'missing_redirect_uris', null);
    return oauthError('invalid_redirect_uri', 'redirect_uris wajib berupa array berisi 1 hingga 20 URI.', 400);
  }

  const cleanRedirects = [];
  for (const rawUri of redirectUris) {
    const u = String(rawUri || '').trim();
    if (!isAllowedMcpRedirectUri(u, env)) {
      await oauthTrace(request, env, 'register', 'invalid_redirect_uri', null);
      return oauthError(
        'invalid_redirect_uri',
        'Redirect URI tidak termasuk dalam daftar callback resmi Gemini, ChatGPT, Claude, atau loopback MCP.',
        400
      );
    }
    if (!cleanRedirects.includes(u)) cleanRedirects.push(u);
  }

  const requestedMethod = String(body.token_endpoint_auth_method || 'none').trim();
  if (!['none', 'client_secret_post', 'client_secret_basic'].includes(requestedMethod)) {
    await oauthTrace(request, env, 'register', 'unsupported_auth_method', null);
    return oauthError('invalid_client_metadata', 'token_endpoint_auth_method tidak didukung.', 400);
  }

  if (body.grant_types !== undefined) {
    if (
      !Array.isArray(body.grant_types) ||
      !body.grant_types.includes('authorization_code') ||
      body.grant_types.some((g) => g !== 'authorization_code' && g !== 'refresh_token')
    ) {
      await oauthTrace(request, env, 'register', 'unsupported_grant_types', null);
      return oauthError('invalid_client_metadata', 'Hanya grant_types authorization_code dan refresh_token yang didukung.', 400);
    }
  }

  if (body.response_types !== undefined) {
    if (!Array.isArray(body.response_types) || body.response_types.length !== 1 || body.response_types[0] !== 'code') {
      await oauthTrace(request, env, 'register', 'unsupported_response_types', null);
      return oauthError('invalid_client_metadata', 'Hanya response_types ["code"] yang didukung.', 400);
    }
  }

  if (typeof body.scope === 'string' && body.scope.trim() !== '') {
    const reqScopes = body.scope.trim().split(/\s+/).filter(Boolean);
    if (reqScopes.some((s) => !SUPPORTED_SCOPES.includes(s))) {
      await oauthTrace(request, env, 'register', 'invalid_scope', null);
      return oauthError('invalid_client_metadata', 'Hanya scope mcp:read yang didukung.', 400);
    }
  }

  const clientName = String(body.client_name || 'MCP Connected App').trim().slice(0, 100);
  const issuedAt = Math.floor(Date.now() / 1000);

  let clientSecret = null;
  let secretHash = null;
  if (requestedMethod !== 'none') {
    clientSecret = 'mcp_sec_' + randomToken(32);
    secretHash = await sha256Base64Url(clientSecret);
  }

  const clientId = await sealPayload(env, 'mcp_dyn_', {
    v: 1,
    name: clientName,
    redirect_uris: cleanRedirects,
    auth_method: requestedMethod,
    secret_hash: secretHash,
    iat: issuedAt
  });

  const responsePayload = {
    client_id: clientId,
    ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
    client_id_issued_at: issuedAt,
    client_name: clientName,
    redirect_uris: cleanRedirects,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: requestedMethod,
    scope: 'mcp:read'
  };

  await oauthTrace(request, env, 'register', 'client_registered', null);
  return oauthJson(responsePayload, 201);
}

function buildErrorHtml(title, message, retryUrl = null, cancelUrl = null) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(title)} — THE WORLD MCP</title>
  <style>
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; background:#090d16; color:#e2e8f0; font-family:system-ui,-apple-system,sans-serif; padding:20px; }
    .card { max-width:460px; width:100%; background:#111827; border:1px solid #1e293b; border-radius:16px; padding:28px; box-shadow:0 20px 50px rgba(0,0,0,.5); }
    .badge { display:inline-block; font-family:monospace; font-size:11px; padding:3px 9px; border-radius:99px; background:rgba(244,63,94,.14); color:#fb7185; border:1px solid rgba(244,63,94,.35); margin-bottom:12px; }
    h1 { margin:0 0 10px; font-size:20px; color:#f8fafc; }
    p { margin:0 0 18px; font-size:14px; line-height:1.6; color:#94a3b8; }
    .actions { display:flex; gap:10px; flex-wrap:wrap; }
    .btn { flex:1; min-width:140px; text-align:center; padding:10px 14px; border-radius:10px; font-size:13.5px; font-weight:600; text-decoration:none; border:1px solid #334155; color:#e2e8f0; background:#1e293b; }
    .btn-primary { background:#0284c7; border-color:#0ea5e9; color:#fff; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">OAUTH 2.1 · THE WORLD MCP</span>
    <h1>${escHtml(title)}</h1>
    <p>${escHtml(message)}</p>
    <div class="actions">
      ${retryUrl ? `<a class="btn btn-primary" href="${escHtml(retryUrl)}">Ganti Akun Google</a>` : ''}
      ${cancelUrl ? `<a class="btn" href="${escHtml(cancelUrl)}">Kembali ke Aplikasi</a>` : ''}
    </div>
  </div>
</body>
</html>`;
}

function buildConsentHtml({ txId, csrfToken, user, clientName, redirectHost }) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Otorisasi Koneksi MCP — THE WORLD Studio</title>
  <style>
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; background:#090d16; color:#e2e8f0; font-family:system-ui,-apple-system,sans-serif; padding:20px; }
    .card { max-width:480px; width:100%; background:#111827; border:1px solid #1f2937; border-radius:16px; padding:28px; box-shadow:0 24px 60px rgba(0,0,0,.55); }
    .badge { display:inline-block; font-family:monospace; font-size:11px; padding:3px 10px; border-radius:99px; background:rgba(16,185,129,.14); color:#34d399; border:1px solid rgba(16,185,129,.35); margin-bottom:12px; }
    h1 { margin:0 0 8px; font-size:20px; color:#f8fafc; }
    .sub { margin:0 0 18px; font-size:13.5px; line-height:1.55; color:#94a3b8; }
    .user-box { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:11px 14px; border-radius:10px; background:#0b1120; border:1px solid #1e293b; margin-bottom:16px; font-size:13px; }
    .user-email { color:#38bdf8; font-weight:600; overflow:hidden; text-overflow:ellipsis; }
    .scope-box { padding:14px; border-radius:12px; background:#0f172a; border:1px solid #1e293b; margin-bottom:18px; }
    .scope-title { font-size:12.5px; font-weight:700; color:#f8fafc; margin-bottom:8px; text-transform:uppercase; letter-spacing:.04em; }
    ul { margin:0; padding-left:18px; color:#cbd5e1; font-size:13px; line-height:1.65; }
    .note { font-size:12px; color:#64748b; line-height:1.5; margin-bottom:18px; }
    .actions { display:flex; gap:10px; }
    button { flex:1; padding:11px 16px; border-radius:10px; font:inherit; font-size:13.5px; font-weight:600; cursor:pointer; border:1px solid transparent; }
    .btn-approve { background:#10b981; color:#052e16; }
    .btn-approve:hover { background:#34d399; }
    .btn-deny { background:#1e293b; border-color:#334155; color:#cbd5e1; }
    .btn-deny:hover { background:#334155; }
    .switch-link { display:block; text-align:center; margin-top:14px; font-size:12px; color:#94a3b8; text-decoration:underline; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">OAUTH 2.1 + PKCE S256 · READ-ONLY</span>
    <h1>Izinkan Akses ke THE WORLD Studio?</h1>
    <p class="sub">Aplikasi <strong>${escHtml(clientName)}</strong> (<code>${escHtml(redirectHost)}</code>) meminta izin menghubungkan akun Anda melalui Model Context Protocol (MCP).</p>
    <div class="user-box">
      <span>Masuk sebagai</span>
      <span class="user-email">${escHtml(user.email)}</span>
    </div>
    <div class="scope-box">
      <div class="scope-title">Izin Tahap Pertama (mcp:read — Baca Saja)</div>
      <ul>
        <li>Membaca status proyek, progres naskah, dan checkpoint kerja</li>
        <li>Membaca dan mencari isi 10 Volume Story Bible v1.18</li>
        <li>Membaca 16 rangkaian utama &amp; 550 kartu bab (N001–N550)</li>
        <li>Membaca draf bab, pedoman editorial V9, serta hasil audit</li>
        <li><strong>Tidak dapat</strong> mengubah atau menghapus kanon maupun naskah</li>
      </ul>
    </div>
    <p class="note">Dengan menekan <strong>Izinkan Akses</strong>, token OAuth baca-saja akan diterbitkan untuk <code>${escHtml(redirectHost)}</code> sesuai kebijakan privasi Google &amp; The World Studio.</p>
    <form method="POST" action="/oauth/consent">
      <input type="hidden" name="tx" value="${escHtml(txId)}" />
      <input type="hidden" name="csrf" value="${escHtml(csrfToken)}" />
      <div class="actions">
        <button class="btn-deny" type="submit" name="action" value="deny">Tolak</button>
        <button class="btn-approve" type="submit" name="action" value="approve">Izinkan Akses</button>
      </div>
    </form>
    <a class="switch-link" href="/api/auth/google/login?mcp_tx=${encodeURIComponent(txId)}">Ganti Akun Google</a>
  </div>
</body>
</html>`;
}

function buildPageCsp(allowedRedirectUri = null) {
  // Di Chromium (W3C CSP3 § 6.7.2.1 / w3c/webappsec-csp#8), `form-action` diberlakukan pada
  // seluruh rantai redirect 3xx pasca-POST, termasuk hop internal Google berikutnya setelah
  // `oauth-redirect.googleusercontent.com` (mis. `accounts.google.com` / `gds.google.com` / `gemini.google.com`).
  // Halaman consent menonaktifkan seluruh skrip (`default-src 'none'`) dan target redirect
  // sudah divalidasi ketat di sisi server (`isAllowedMcpRedirectUri`), sehingga `form-action`
  // hanya dikunci ke `'none'` pada halaman error statis yang tidak memiliki form redirect.
  const formDirective = allowedRedirectUri ? '' : " form-action 'none';";
  return `default-src 'none'; style-src 'unsafe-inline'; img-src https: data:;${formDirective} frame-ancestors 'none'; base-uri 'self'`;
}

function htmlPageResponse(html, status = 200, cookies = [], { allowedRedirectUri = null, correlation = null } = {}) {
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': buildPageCsp(allowedRedirectUri)
  });
  if (correlation) headers.set('X-OAuth-Correlation', correlation);
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(html, { status, headers });
}

function redirectWithParams(baseUri, paramsObj, cookies = []) {
  const target = new URL(baseUri);
  for (const [k, v] of Object.entries(paramsObj)) {
    if (v !== undefined && v !== null && v !== '') {
      target.searchParams.set(k, v);
    }
  }
  const headers = new Headers({
    Location: target.toString(),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}

export async function handleOAuthAuthorize(request, env, url, { getAuthStatus, startUpstreamGoogleForMcp }) {
  const isSecure = url.protocol === 'https:';
  if (request.method.toUpperCase() !== 'GET') {
    return oauthError('invalid_request', 'Gunakan metode GET pada endpoint /oauth/authorize.', 405);
  }

  const clientId = (url.searchParams.get('client_id') || '').trim();
  const redirectUri = (url.searchParams.get('redirect_uri') || '').trim();
  const responseType = (url.searchParams.get('response_type') || '').trim();
  const state = url.searchParams.get('state') ?? '';
  const codeChallenge = (url.searchParams.get('code_challenge') || '').trim();
  const codeChallengeMethod = (url.searchParams.get('code_challenge_method') || '').trim();
  const rawScope = (url.searchParams.get('scope') || '').trim();
  const resource = (url.searchParams.get('resource') || '').trim();

  const client = await resolveMcpClient(clientId, env);
  if (!client) {
    return htmlPageResponse(
      buildErrorHtml('Client OAuth Tidak Dikenal', 'client_id tidak terdaftar atau tidak valid.'),
      400
    );
  }
  if (client.forbiddenGoogleLoginClient) {
    return htmlPageResponse(
      buildErrorHtml(
        'OAuth Client Tidak Sesuai',
        'OAuth Client Google Login website tidak boleh digunakan untuk koneksi MCP. Gunakan Dynamic Client Registration otomatis atau Client ID khusus MCP (' +
          getStaticGeminiClientId(env) +
          ' / ' +
          getStaticClaudeClientId(env) +
          ').'
      ),
      400
    );
  }

  if (!redirectUri || !isAllowedMcpRedirectUri(redirectUri, env)) {
    return htmlPageResponse(
      buildErrorHtml('Redirect URI Ditolak', 'redirect_uri tidak diizinkan oleh kebijakan keamanan The World Studio MCP.'),
      400
    );
  }
  if (
    client.redirectUris &&
    !client.redirectUris.some((regUri) =>
      matchesClientRedirectUri(regUri, redirectUri, { allowLoopbackPortAgnostic: Boolean(client.isCimd) })
    )
  ) {
    return htmlPageResponse(
      buildErrorHtml('Redirect URI Tidak Cocok', 'redirect_uri tidak sesuai dengan yang didaftarkan oleh client OAuth ini.'),
      400
    );
  }

  // Setelah client_id & redirect_uri tervalidasi, error protokol lain dikembalikan ke redirect_uri beserta iss sesuai RFC 6749 / RFC 9207 / OAuth 2.1
  if (responseType !== 'code') {
    return redirectWithParams(redirectUri, {
      error: 'unsupported_response_type',
      error_description: 'Hanya response_type=code yang didukung (OAuth 2.1).',
      iss: url.origin,
      ...(state !== '' ? { state } : {})
    });
  }

  if (!isValidPkceCodeChallenge(codeChallenge) || codeChallengeMethod !== 'S256') {
    return redirectWithParams(redirectUri, {
      error: 'invalid_request',
      error_description: 'PKCE code_challenge dan code_challenge_method=S256 wajib disertakan.',
      iss: url.origin,
      ...(state !== '' ? { state } : {})
    });
  }

  const expectedMcpResource = `${url.origin}/mcp`;
  if (resource && resource !== expectedMcpResource && resource !== url.origin) {
    return redirectWithParams(redirectUri, {
      error: 'invalid_target',
      error_description: 'Parameter resource tidak sesuai dengan endpoint MCP server ini.',
      iss: url.origin,
      ...(state !== '' ? { state } : {})
    });
  }

  if (rawScope) {
    const requestedTokens = rawScope.split(/\s+/).filter(Boolean);
    const invalidScope = requestedTokens.some((s) => !SUPPORTED_SCOPES.includes(s));
    if (invalidScope) {
      return redirectWithParams(redirectUri, {
        error: 'invalid_scope',
        error_description: 'Server MCP tahap pertama hanya mengizinkan scope baca-saja (mcp:read).',
        iss: url.origin,
        ...(state !== '' ? { state } : {})
      });
    }
  }

  const txId = randomToken(24);
  const browserProof = randomToken(24);
  const csrfToken = randomToken(24);
  const now = Date.now();
  const txRecord = {
    txId,
    csrfToken,
    browserProofHash: await sha256Base64Url(browserProof),
    clientId: client.clientId,
    clientName: client.clientName,
    redirectUri,
    state,
    codeChallenge,
    codeChallengeMethod: 'S256',
    scope: 'mcp:read',
    resource: expectedMcpResource,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + MCP_TX_TTL_SEC * 1000).toISOString()
  };

  await authStore(env).create(MCP_TX_PREFIX + txId, txRecord, Math.floor(now / 1000) + MCP_TX_TTL_SEC);

  const cookieName = baseTxCookieName(isSecure) + '_' + await flowLabel(txId);
  const txCookie = buildTxCookie(cookieName, isSecure, browserProof);
  await oauthTrace(request, env, 'authorize', 'tx_created', txId, { storage: 'written' });
  const auth = await getAuthStatus(request, env, isSecure);

  if (!auth.unlockedByGoogle || !auth.user) {
    return await startUpstreamGoogleForMcp(request, env, url, txId, [txCookie]);
  }

  return redirectWithParams(url.origin + '/oauth/consent', { tx: txId }, [txCookie]);
}

// Match the browser proof, the record id, and the id carried by the consent form.
export async function readBrowserTransaction(request, env, txId, parseCookies, stage) {
  const secure = new URL(request.url).protocol === 'https:';
  const base = baseTxCookieName(secure);
  const cookies = parseCookies(request);
  const validId = /^[A-Za-z0-9_-]{32}$/.test(txId);
  const scoped = validId ? base + '_' + await flowLabel(txId) : null;
  const proof = scoped && cookies[scoped];
  const cookiePresent = !!proof;
  const fields = { cookiePresent, txMatches: null, storage: 'not_read', expired: null };
  let reason;
  let record;
  let cookieName;
  if (!validId) reason = 'invalid_tx_id';
  else if (!cookiePresent) reason = 'cookie_missing';
  else {
    try {
      const saved = await authStore(env).inspect(MCP_TX_PREFIX + txId);
      record = saved?.record;
      fields.expired = saved?.expired ?? null;
    } catch {
      await oauthTrace(request, env, stage, 'storage_error', txId, { ...fields, storage: 'error' });
      throw new Error('OAuth transaction storage unavailable');
    }
    fields.storage = record ? 'hit' : 'miss';
    if (!record) reason = 'tx_missing';
    else {
      const matches = await timingSafeEqualStrings(await sha256Base64Url(proof), record.browserProofHash);
      fields.txMatches = record.txId === txId && matches;
      if (!fields.txMatches) reason = 'binding_mismatch';
      else {
        cookieName = scoped;
        reason = fields.expired ? 'tx_expired' : 'tx_valid';
      }
    }
  }
  const correlation = await oauthTrace(request, env, stage, reason, validId ? txId : null, fields);
  const clearCookie = cookieName ? buildTxCookie(cookieName, secure, '', 0) : null;
  if (reason === 'tx_valid') return { record, clearCookie, correlation };
  const storageFailure = reason === 'tx_missing' || reason === 'tx_expired';
  const message = storageFailure ? 'Permintaan otorisasi tidak ditemukan atau telah kedaluwarsa.' :
    'Cookie transaksi OAuth tidak cocok atau tidak tersedia.';
  return { error: htmlPageResponse(buildErrorHtml('Sesi Tidak Valid', message),
    storageFailure ? 400 : 403, clearCookie ? [clearCookie] : [], { correlation }) };
}

export async function handleOAuthConsentGet(request, env, url, { getAuthStatus, parseCookies }) {
  const isSecure = url.protocol === 'https:';
  const txId = (url.searchParams.get('tx') || '').trim();
  const result = await readBrowserTransaction(request, env, txId, parseCookies, 'consent_get');
  if (result.error) return result.error;
  const txRecord = result.record;

  if (!txRecord.redirectUri || !isAllowedMcpRedirectUri(txRecord.redirectUri, env)) {
    return htmlPageResponse(
      buildErrorHtml('Redirect URI Ditolak', 'Target redirect otorisasi tidak valid.'),
      400
    );
  }

  const cancelUrl = (() => {
    const u = new URL(txRecord.redirectUri);
    u.searchParams.set('error', 'access_denied');
    u.searchParams.set('iss', url.origin);
    if (txRecord.state !== '') u.searchParams.set('state', txRecord.state);
    return u.toString();
  })();

  const deniedReason = url.searchParams.get('denied_reason') || '';
  if (deniedReason === 'unauthorized_email') {
    return htmlPageResponse(
      buildErrorHtml(
        'Akses Ditolak (Email Tidak Terdaftar)',
        'Akun Google yang Anda pilih tidak termasuk dalam daftar GOOGLE_ALLOWED_EMAILS pada The World Studio.',
        `/api/auth/google/login?mcp_tx=${encodeURIComponent(txId)}`,
        cancelUrl
      ),
      403
    );
  }

  const auth = await getAuthStatus(request, env, isSecure);
  if (!auth.unlockedByGoogle || !auth.user) {
    await oauthTrace(request, env, 'consent_get', 'session_unavailable', txId);
    return htmlPageResponse(
      buildErrorHtml(
        'Autentikasi Google Diperlukan',
        'Silakan masuk menggunakan akun Google penulis yang terdaftar di GOOGLE_ALLOWED_EMAILS.',
        `/api/auth/google/login?mcp_tx=${encodeURIComponent(txId)}`,
        cancelUrl
      ),
      401
    );
  }

  const redirectHost = new URL(txRecord.redirectUri).host;
  return htmlPageResponse(
    buildConsentHtml({
      txId,
      csrfToken: await consentProof(txRecord, auth.user.email),
      user: auth.user,
      clientName: txRecord.clientName,
      redirectHost
    }),
    200,
    [],
    { allowedRedirectUri: txRecord.redirectUri, correlation: result.correlation }
  );
}

function consentProof(record, email) {
  return sha256Base64Url(record.csrfToken + ':' + email);
}

export function validateConsentPostOrigin(request, url) {
  const expectedOrigin = url.origin;

  // 1. Fetch Metadata (Sec-Fetch-Site): browser modern mengirimkan 'same-origin' saat form disubmit dari halaman consent kita.
  //    Serangan lintas situs (termasuk sandboxed iframe dengan Origin: null) menghasilkan 'cross-site' atau 'same-site'.
  const rawFetchSite = request.headers.get('Sec-Fetch-Site');
  const secFetchSite = rawFetchSite ? rawFetchSite.trim().toLowerCase() : '';
  if (secFetchSite && secFetchSite !== 'same-origin') {
    return { ok: false, reason: 'Permintaan lintas situs (Sec-Fetch-Site) ditolak.' };
  }

  // 2. Jika header Referer dikirimkan, origin-nya wajib persis sama dengan canonical origin server.
  const rawReferer = request.headers.get('Referer');
  let refererMatchesOrigin = false;
  if (rawReferer !== null && rawReferer.trim() !== '') {
    let refUrl;
    try {
      refUrl = new URL(rawReferer);
    } catch {
      return { ok: false, reason: 'Header Referer tidak valid.' };
    }
    if (refUrl.origin !== expectedOrigin) {
      return { ok: false, reason: 'Origin Referer tidak valid.' };
    }
    refererMatchesOrigin = true;
  }

  // 3. Pemeriksaan header Origin:
  const rawOrigin = request.headers.get('Origin');
  if (rawOrigin !== null && rawOrigin.trim() !== '') {
    const trimmedOrigin = rawOrigin.trim();
    if (trimmedOrigin === 'null') {
      // Browser/ekstensi dengan kebijakan privasi no-referrer dapat menserialisasi Origin menjadi "null" pada navigasi POST.
      // Hanya izinkan jika terdapat bukti kuat navigasi same-origin (Sec-Fetch-Site: same-origin atau Referer same-origin).
      if (secFetchSite === 'same-origin' || refererMatchesOrigin) {
        return { ok: true };
      }
      return { ok: false, reason: 'Origin permintaan tidak valid.' };
    }
    if (trimmedOrigin !== expectedOrigin) {
      return { ok: false, reason: 'Origin permintaan tidak valid.' };
    }
    return { ok: true };
  }

  // 4. Jika header Origin tidak disertakan, wajib dibuktikan oleh Sec-Fetch-Site: same-origin atau Referer same-origin.
  if (secFetchSite === 'same-origin' || refererMatchesOrigin) {
    return { ok: true };
  }

  return { ok: false, reason: 'Origin permintaan tidak valid.' };
}

export async function handleOAuthConsentPost(request, env, url, { getAuthStatus, parseCookies, isEmailAllowed }) {
  const isSecure = url.protocol === 'https:';
  const originCheck = validateConsentPostOrigin(request, url);
  if (!originCheck.ok) {
    await oauthTrace(request, env, 'consent_post', 'origin_rejected', null);
    return htmlPageResponse(buildErrorHtml('Permintaan Ditolak', 'Origin permintaan tidak valid.'), 403);
  }

  const ctype = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!ctype.includes('application/x-www-form-urlencoded')) {
    return htmlPageResponse(buildErrorHtml('Permintaan Tidak Valid', 'Tipe konten formulir persetujuan tidak valid.'), 400);
  }

  let formText = '';
  try {
    formText = await request.text();
  } catch {
    return htmlPageResponse(buildErrorHtml('Permintaan Tidak Valid', 'Gagal membaca formulir persetujuan.'), 400);
  }
  const form = new URLSearchParams(formText);
  const txId = (form.get('tx') || '').trim();
  const csrf = (form.get('csrf') || '').trim();
  const action = (form.get('action') || '').trim();

  const result = await readBrowserTransaction(request, env, txId, parseCookies, 'consent_post');
  if (result.error) return result.error;
  const { record: txRecord, clearCookie: clearTxCookie } = result;

  if (!txRecord.redirectUri || !isAllowedMcpRedirectUri(txRecord.redirectUri, env)) {
    return htmlPageResponse(
      buildErrorHtml('Redirect URI Ditolak', 'Target redirect otorisasi tidak diizinkan.'),
      400,
      [clearTxCookie]
    );
  }

  const auth = await getAuthStatus(request, env, isSecure);
  if (
    !auth.unlockedByGoogle ||
    !auth.user ||
    (typeof isEmailAllowed === 'function' && !(await isEmailAllowed(auth.user.email, env)))
  ) {
    await oauthTrace(request, env, 'consent_post', 'session_or_whitelist_denied', txId);
    return htmlPageResponse(
      buildErrorHtml('Akses Ditolak', 'Akun Google Anda tidak memiliki izin untuk mengotorisasi MCP Server ini.'),
      403
    );
  }

  if (!csrf || !(await timingSafeEqualStrings(csrf, await consentProof(txRecord, auth.user.email)))) {
    await oauthTrace(request, env, 'consent_post', 'csrf_or_account_mismatch', txId);
    return htmlPageResponse(buildErrorHtml('Permintaan Ditolak', 'Token keamanan CSRF tidak valid.'), 403);
  }

  const txKey = MCP_TX_PREFIX + txId;
  const usedResponse = () => htmlPageResponse(buildErrorHtml('Sesi Kedaluwarsa',
    'Persetujuan telah diproses atau kedaluwarsa.'), 400, [clearTxCookie]);
  if (action !== 'approve') {
    if (!(await authStore(env).consume(txKey))) return usedResponse();
    await oauthTrace(request, env, 'consent_post', 'denied', txId);
    return redirectWithParams(
      txRecord.redirectUri,
      {
        error: 'access_denied',
        error_description: 'Pengguna menolak permintaan otorisasi.',
        iss: url.origin,
        ...(txRecord.state !== '' ? { state: txRecord.state } : {})
      },
      [clearTxCookie]
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const jti = randomToken(18);
  const code = await sealPayload(env, 'tw2_code_', {
    v: 2,
    typ: 'code',
    txId,
    jti,
    cid: txRecord.clientId,
    ruri: txRecord.redirectUri,
    cc: txRecord.codeChallenge,
    ccm: 'S256',
    scp: 'mcp:read',
    res: txRecord.resource,
    email: auth.user.email,
    name: auth.user.name,
    iat: nowSec,
    exp: nowSec + AUTH_CODE_TTL_SEC
  });

  if (!(await authStore(env).replace(txKey, CODE_PREFIX + jti, true, nowSec + AUTH_CODE_TTL_SEC))) {
    await oauthTrace(request, env, 'consent_post', 'already_consumed_or_expired', txId);
    return usedResponse();
  }
  await oauthTrace(request, env, 'consent_post', 'approved', txId);
  // Sertakan code, state asli, dan iss (RFC 9207) yang persis cocok dengan metadata issuer.
  return redirectWithParams(
    txRecord.redirectUri,
    {
      code,
      iss: url.origin,
      ...(txRecord.state !== '' ? { state: txRecord.state } : {})
    },
    [clearTxCookie]
  );
}

async function parseTokenRequestParams(request) {
  const ctype = (request.headers.get('Content-Type') || '').toLowerCase();
  if (ctype.includes('application/json')) {
    const json = await request.json();
    const out = new URLSearchParams();
    if (json && typeof json === 'object') {
      for (const [k, v] of Object.entries(json)) {
        if (v !== undefined && v !== null) out.set(k, String(v));
      }
    }
    return out;
  }
  const text = await request.text();
  return new URLSearchParams(text);
}

export async function handleOAuthToken(request, env, url, { isEmailAllowed }) {
  if (request.method.toUpperCase() === 'OPTIONS') {
    return new Response(null, { status: 204, headers: oauthCorsHeaders() });
  }
  if (request.method.toUpperCase() !== 'POST') {
    return oauthError('invalid_request', 'Gunakan metode POST pada /oauth/token.', 405);
  }

  let params;
  try {
    params = await parseTokenRequestParams(request);
  } catch {
    return oauthError('invalid_request', 'Body permintaan token tidak dapat dibaca.', 400);
  }

  const grantType = (params.get('grant_type') || '').trim();
  const requestedResource = (params.get('resource') || '').trim();
  const expectedMcpResource = `${url.origin}/mcp`;
  if (requestedResource && requestedResource !== expectedMcpResource && requestedResource !== url.origin) {
    return oauthError('invalid_target', 'Parameter resource tidak sesuai dengan endpoint MCP server ini.', 400);
  }
  const { clientId, clientSecret } = extractClientCredentials(request, params);

  if (grantType === 'authorization_code') {
    const code = (params.get('code') || '').trim();
    const redirectUri = (params.get('redirect_uri') || '').trim();
    const codeVerifier = (params.get('code_verifier') || '').trim();

    if (!code) {
      return oauthError('invalid_request', 'Parameter code wajib disertakan.', 400);
    }

    const codeData = await unsealPayload(env, 'tw2_code_', code);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!codeData || codeData.typ !== 'code' || typeof codeData.exp !== 'number' || codeData.exp <= nowSec) {
      return oauthError('invalid_grant', 'Authorization code tidak valid atau telah kedaluwarsa.', 400);
    }

    const effectiveClientId = clientId || codeData.cid;
    if (effectiveClientId !== codeData.cid) {
      return oauthError('invalid_grant', 'client_id tidak cocok dengan pemilik authorization code.', 400);
    }

    const client = await resolveMcpClient(effectiveClientId, env);
    if (!client || client.forbiddenGoogleLoginClient) {
      return oauthError('invalid_client', 'Client OAuth tidak valid.', 401);
    }
    if (!(await verifyClientAuthentication(client, clientSecret))) {
      return oauthError('invalid_client', 'Autentikasi client_secret gagal.', 401);
    }

    if (!redirectUri || redirectUri !== codeData.ruri) {
      return oauthError('invalid_grant', 'redirect_uri tidak cocok dengan permintaan awal.', 400);
    }

    if (!isValidPkceCodeVerifier(codeVerifier)) {
      await oauthTrace(request, env, 'token', 'invalid_verifier', codeData.txId);
      return oauthError('invalid_grant', 'PKCE code_verifier wajib disertakan dan harus valid.', 400);
    }
    const computedChallenge = await sha256Base64Url(codeVerifier);
    if (!(await timingSafeEqualStrings(computedChallenge, codeData.cc))) {
      await oauthTrace(request, env, 'token', 'pkce_mismatch', codeData.txId);
      return oauthError('invalid_grant', 'Verifikasi PKCE S256 gagal.', 400);
    }

    if (codeData.res !== url.origin + '/mcp' || codeData.v !== 2 || !(await isEmailAllowed(codeData.email, env))) {
      return oauthError('invalid_grant', 'Izin atau resource tidak valid.', 400);
    }
    return issueTokenPair(request, env, codeData, false, nowSec);
  }

  if (grantType === 'refresh_token') {
    const rt = await unsealPayload(env, 'tw2_rt_', params.get('refresh_token') || '');
    const now = Math.floor(Date.now() / 1000);
    if (!rt || rt.v !== 2 || rt.typ !== 'refresh' || !rt.family || !(rt.exp > now) ||
        rt.aud !== url.origin + '/mcp' || (clientId && clientId !== rt.cid)) {
      return oauthError('invalid_grant', 'Refresh token tidak valid atau kedaluwarsa.', 400);
    }
    const client = await resolveMcpClient(rt.cid, env);
    if (!(await verifyClientAuthentication(client, clientSecret))) {
      return oauthError('invalid_client', 'Autentikasi client gagal.', 401);
    }
    if (!(await isEmailAllowed(rt.email, env))) {
      return oauthError('invalid_grant', 'Email tidak diizinkan.', 400);
    }
    return issueTokenPair(request, env, rt, true, now);
  }

  return oauthError('unsupported_grant_type', 'Hanya authorization_code dan refresh_token yang didukung.', 400);
}

async function issueTokenPair(request, env, grant, refresh, now) {
  const family = refresh ? grant.family : randomToken(18);
  const nextId = randomToken(18);
  const expires = now + REFRESH_TOKEN_TTL_SEC;
  const claims = { v: 2, family, txId: grant.txId, cid: grant.cid, email: grant.email,
    name: grant.name, aud: new URL(request.url).origin + '/mcp', scp: 'mcp:read', iat: now };
  // Seal both responses before committing the one-time storage transition.
  const [access, next] = await Promise.all([
    sealPayload(env, 'tw2_at_', { ...claims, typ: 'access', jti: randomToken(18), exp: now + ACCESS_TOKEN_TTL_SEC }),
    sealPayload(env, 'tw2_rt_', { ...claims, typ: 'refresh', jti: nextId, exp: expires })
  ]);
  const key = FAMILY_PREFIX + family;
  const store = authStore(env);
  const issued = refresh ? await store.rotate(key, grant.jti, nextId, expires) :
    await store.replace(CODE_PREFIX + grant.jti, key, nextId, expires);
  await oauthTrace(request, env, 'token', issued ? (refresh ? 'rotated' : 'code_exchanged') :
    'already_consumed_or_expired', grant.txId, { storage: issued ? 'written' : 'conflict' });
  if (!issued) return oauthError('invalid_grant', 'Grant telah diproses, dicabut, atau kedaluwarsa.', 400);
  return oauthJson({ access_token: access, refresh_token: next, token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SEC, scope: 'mcp:read' });
}

export async function handleOAuthRevoke(request, env) {
  if (request.method.toUpperCase() === 'OPTIONS') {
    return new Response(null, { status: 204, headers: oauthCorsHeaders() });
  }
  if (request.method.toUpperCase() !== 'POST') {
    return oauthError('invalid_request', 'Gunakan metode POST pada /oauth/revoke.', 405);
  }
  let params;
  try {
    params = await parseTokenRequestParams(request);
  } catch {
    return oauthError('invalid_request', 'Body tidak dapat dibaca.', 400);
  }
  const token = params.get('token') || '';
  const data = (await unsealPayload(env, 'tw2_at_', token)) || (await unsealPayload(env, 'tw2_rt_', token));
  if (data?.v === 2 && data.family && data.aud === new URL(request.url).origin + '/mcp' &&
      data.exp > Math.floor(Date.now() / 1000)) {
    const { clientId, clientSecret } = extractClientCredentials(request, params);
    const client = await resolveMcpClient(clientId || data.cid, env);
    if (client?.clientId !== data.cid || !(await verifyClientAuthentication(client, clientSecret))) {
      return oauthError('invalid_client', 'Autentikasi client gagal.', 401);
    }
    await authStore(env).consume(FAMILY_PREFIX + data.family);
  }
  return oauthJson({ ok: true }, 200);
}

export async function verifyMcpBearerToken(request, env, url, { isEmailAllowed }) {
  const authHeader = request.headers.get('Authorization') || '';
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) {
    return { ok: false, response: mcpUnauthorizedResponse(url) };
  }

  const rawToken = match[1];
  const data = await unsealPayload(env, 'tw2_at_', rawToken);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!data || data.v !== 2 || !data.family || data.typ !== 'access' || typeof data.exp !== 'number' || data.exp <= nowSec) {
    return {
      ok: false,
      response: mcpUnauthorizedResponse(url, 'invalid_token', 'Access token tidak valid atau telah kedaluwarsa.')
    };
  }

  const expectedAud = `${url.origin}/mcp`;
  if (data.aud !== expectedAud) {
    return {
      ok: false,
      response: mcpUnauthorizedResponse(url, 'invalid_token', 'Audience token tidak sesuai dengan resource MCP ini.')
    };
  }

  const scopes = String(data.scp || '').split(/\s+/).filter(Boolean);
  if (!scopes.includes('mcp:read')) {
    return {
      ok: false,
      response: mcpUnauthorizedResponse(url, 'insufficient_scope', 'Scope mcp:read diperlukan.')
    };
  }

  const active = await authStore(env).read(FAMILY_PREFIX + data.family);
  if (!active) {
    return {
      ok: false,
      response: mcpUnauthorizedResponse(url, 'invalid_token', 'Access token telah dicabut.')
    };
  }

  if (!(await isEmailAllowed(data.email, env))) {
    return {
      ok: false,
      response: mcpUnauthorizedResponse(url, 'invalid_token', 'Akun tidak lagi memiliki izin akses.')
    };
  }

  return {
    ok: true,
    authInfo: {
      token: rawToken,
      clientId: data.cid,
      scopes,
      expiresAt: data.exp,
      extra: {
        txId: data.txId,
        email: data.email,
        name: data.name
      }
    }
  };
}
