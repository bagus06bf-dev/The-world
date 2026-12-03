import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, authorizeUrl, redirect, client, verifier } from './fixture.mjs';

const origin = 'https://studio.example.test';
let f;
before(async () => {
  f = await fixture();
});
after(async () => {
  await f?.mf.dispose();
});
const fetchWorker = (path, init) =>
  f.mf.dispatchFetch(new URL(path, origin).href, { ...init, redirect: 'manual' });

class CookieJar {
  cookies = new Map();
  header() {
    return [...this.cookies].map(([k, v]) => k + '=' + v).join('; ');
  }
  async visit(path, init = {}) {
    const response = await fetchWorker(path, {
      ...init,
      headers: { Cookie: this.header(), ...init.headers },
    });
    for (const entry of response.headers.getSetCookie()) {
      const [pair] = entry.split(';');
      const [name, value] = pair.split('=');
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    return response;
  }
}
async function start(jar = new CookieJar(), email) {
  const authUrl = authorizeUrl(origin);
  const r = await jar.visit(authUrl);
  assert.equal(r.status, 302);
  let target = r.headers.get('location');
  if (new URL(target, origin).hostname === 'accounts.google.com') {
    const entries = r.headers.getSetCookie();
    assert.equal(entries.length, 2);
    for (const c of entries) {
      assert.ok(
        c.startsWith('__Host-') &&
          ['Path=/', 'Secure', 'HttpOnly', 'SameSite=Lax', 'Max-Age=600'].every((x) =>
            c.split('; ').includes(x),
          ),
      );
      assert.ok(!/Domain=|Expires=/i.test(c));
    }
    const cb = await jar.visit(f.callback(target, email));
    assert.equal(cb.status, 302);
    assert.ok(cb.headers.getSetCookie().every((c) => !c.startsWith('__Host-tw_mcp_tx')));
    target = cb.headers.get('location');
  }
  const consent = await jar.visit(target);
  return { jar, consent, target, state: authUrl.searchParams.get('state') };
}
async function form(flow) {
  assert.equal(flow.consent.status, 200);
  const html = await flow.consent.text();
  return new URLSearchParams({
    tx: html.match(/name="tx" value="([^"]+)"/)[1],
    csrf: html.match(/name="csrf" value="([^"]+)"/)[1],
    action: 'approve',
  });
}
const post = (jar, body, headers = {}) =>
  jar.visit('/oauth/consent', {
    method: 'POST',
    body: body.toString(),
    headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
  });
const token = (params) =>
  fetchWorker('/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: client, ...params }).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
const exchange = (code, v = verifier) =>
  token({ grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: v });
const refresh = (rt) => token({ grant_type: 'refresh_token', refresh_token: rt });
const mcp = (at, method, params) =>
  fetchWorker('/mcp', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + at,
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-11-25',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });

test('Discovery, site assets and private routes', async () => {
  for (const path of [
    '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-authorization-server',
    '/',
    '/css/styles.css',
    '/js/parser.js',
    '/js/storage.js',
    '/js/bible-view.js',
    '/js/cards-view.js',
    '/js/writer-view.js',
    '/js/app.js',
  ]) {
    assert.equal((await fetchWorker(path)).status, 200, path);
  }
  assert.equal((await (await fetchWorker('/api/status')).json()).unlocked, false);
  for (const path of ['/mcp', '/api/workspace', '/api/bible', '/data/bible.md', '/api/chapters/N001']) {
    assert.equal((await fetchWorker(path)).status, 401, path);
  }
  assert.equal(
    (await fetchWorker('/mcp', { method: 'OPTIONS', headers: { Origin: 'https://unknown.example' } })).status,
    403,
  );
  const preflight = await fetchWorker('/mcp', {
    method: 'OPTIONS',
    headers: { Origin: 'https://gemini.google.com' },
  });
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://gemini.google.com');
});

test('Outside whitelist is denied, account retry keeps the same transaction', async () => {
  const denied = await start(undefined, 'visitor@example.test');
  assert.equal(denied.consent.status, 403);
  const tx = new URL(denied.target, origin).searchParams.get('tx');
  const retry = await denied.jar.visit('/api/auth/google/login?mcp_tx=' + tx);
  const cb = await denied.jar.visit(f.callback(retry.headers.get('location')));
  assert.equal((await denied.jar.visit(cb.headers.get('location'))).status, 200);
});

test('Two tabs, cookie binding, CSRF, active session, consent and code single use, real MCP handler', async () => {
  const a = await start();
  const fa = await form(a);
  const b = await start(a.jar);
  const fb = await form(b);
  assert.equal((await post(new CookieJar(), fa)).status, 403);
  const wrong = new URLSearchParams(fa);
  wrong.set('csrf', 'invalid');
  assert.equal((await post(a.jar, wrong)).status, 403);
  assert.equal((await post(a.jar, fa, { Origin: 'https://outside.example' })).status, 403);
  fb.set('action', 'deny');
  assert.equal(
    new URL((await post(b.jar, fb)).headers.get('location')).searchParams.get('error'),
    'access_denied',
  );
  const replies = await Promise.all([post(a.jar, fa), post(a.jar, fa)]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [302, 400]);
  const result = new URL(replies.find((r) => r.status === 302).headers.get('location'));
  assert.ok(result.searchParams.get('state') === a.state);
  const code = result.searchParams.get('code');
  assert.equal((await exchange(code, 'q'.repeat(50))).status, 400);
  const tokens = await Promise.all([exchange(code), exchange(code)]);
  assert.deepEqual(tokens.map((r) => r.status).sort(), [200, 400]);
  const t = await tokens.find((r) => r.status === 200).json();
  for (const [method, params] of [
    [
      'initialize',
      { protocolVersion: '2025-11-25', clientInfo: { name: 'fixture', version: '1' }, capabilities: {} },
    ],
    ['tools/list', {}],
    ['tools/call', { name: 'get_project_status', arguments: {} }],
  ]) {
    const r = await mcp(t.access_token, method, params);
    assert.equal(r.status, 200, method);
    const body = await r.json();
    assert.ok(body.result && !body.result.isError, method);
    if (method === 'tools/list') {
      assert.equal(body.result.tools.length, 10);
      assert.ok(body.result.tools.every((x) => x.annotations.readOnlyHint));
    }
  }
  const rotated = await Promise.all([refresh(t.refresh_token), refresh(t.refresh_token)]);
  assert.deepEqual(rotated.map((r) => r.status).sort(), [200, 400]);
  const next = await rotated.find((r) => r.status === 200).json();
  assert.equal((await mcp(next.access_token, 'tools/list', {})).status, 401);
  assert.equal((await refresh(next.refresh_token)).status, 400);
});
test('Expiry and logout revoke access locally', async () => {
  const flow = await start();
  const data = await form(flow);
  await f.db
    .prepare('UPDATE auth_records SET expires_at=0 WHERE key=?')
    .bind('mcp_tx:' + data.get('tx'))
    .run();
  assert.equal((await post(flow.jar, data)).status, 400);
  const session = flow.jar.header();
  assert.equal((await (await flow.jar.visit('/api/status')).json()).unlocked, true);
  assert.equal(
    (
      await flow.jar.visit('/api/auth/logout', {
        method: 'POST',
        headers: { Origin: origin, 'X-Requested-With': 'TWStudio' },
      })
    ).status,
    200,
  );
  assert.equal(
    (await (await fetchWorker('/api/status', { headers: { Cookie: session } })).json()).unlocked,
    false,
  );
});
test('Authenticated website APIs, local fixtures only', async () => {
  const { jar } = await start();
  const headers = { Origin: origin, 'X-Requested-With': 'TWStudio', 'Content-Type': 'application/json' };
  for (const path of [
    '/data/bible.md',
    '/api/bible',
    '/api/workspace',
    '/api/chapters/N001',
    '/api/auth/owners',
  ]) {
    assert.equal((await jar.visit(path)).status, 200, path);
  }
  for (const [path, method, body] of [
    ['/api/bible', 'PUT', 'Local regression fixture for the website.'],
    ['/api/workspace', 'PUT', { lastChapter: 'N002' }],
    ['/api/chapters/N002', 'PUT', { content: 'Local fixture only' }],
    ['/api/auth/owners', 'POST', { action: 'add', email: 'fixture@example.test' }],
    ['/api/auth/owners', 'POST', { action: 'remove', email: 'fixture@example.test' }],
    ['/api/auth/setup', 'POST', { pin: 'fixture-pin' }],
    ['/api/auth/verify', 'POST', { pin: 'fixture-pin' }],
    ['/api/auth/change', 'POST', { oldPin: 'fixture-pin', newPin: 'fixture-next' }],
  ]) {
    const r = await jar.visit(path, {
      method,
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    assert.equal(r.status, 200, path);
  }
});

test('Revocation closes the family and a wrong browser proof fails without consuming consent', async () => {
  const flow = await start();
  const params = await form(flow);
  const fake = new CookieJar();
  fake.cookies = new Map(flow.jar.cookies);
  for (const name of fake.cookies.keys())
    if (name.startsWith('__Host-tw_mcp_tx_')) fake.cookies.set(name, 'wrong-proof');
  assert.equal((await post(fake, params)).status, 403);
  const approved = await post(flow.jar, params);
  const code = new URL(approved.headers.get('location')).searchParams.get('code');
  const t = await (await exchange(code)).json();
  assert.equal(
    (
      await fetchWorker('/oauth/revoke', {
        method: 'POST',
        body: new URLSearchParams({ token: t.refresh_token, client_id: client }).toString(),
      })
    ).status,
    200,
  );
  assert.equal((await refresh(t.refresh_token)).status, 400);
  assert.equal((await mcp(t.access_token, 'tools/list', {})).status, 401);
});

test('Diagnostics logs a fixed schema and exposes only a safe digest', async (t) => {
  const { oauthTrace } = await import('../worker/oauth.js');
  const lines = [];
  t.mock.method(console, 'info', (line) => lines.push(JSON.parse(line)));
  const token = 'private-fixture-cookie-value';
  const req = new Request(origin + '/oauth/consent?code=private-fixture-code', {
    headers: {
      Cookie: token,
      Authorization: 'Bearer private-fixture-access',
      'X-Client-Secret': 'private-fixture-secret',
    },
  });
  await oauthTrace(req, {}, 'consent_post', 'cookie_missing', token);
  assert.equal(lines.length, 0);
  const id = await oauthTrace(req, { MCP_OAUTH_DIAGNOSTICS: '1' }, 'consent_post', 'cookie_missing', token, {
    cookiePresent: false,
  });
  assert.equal(lines.length, 1);
  assert.match(id, /^[A-Za-z0-9_-]{16}$/);
  assert.deepEqual(
    Object.keys(lines[0]).sort(),
    [
      'event',
      'stage',
      'reason',
      'correlation',
      'cookiePresent',
      'txMatches',
      'storage',
      'expired',
      'colo',
    ].sort(),
  );
  assert.ok(!JSON.stringify(lines).includes('private-fixture'));
});

test('ChatGPT DCR, RFC 9207 iss, OIDC disabled, callback allowlist, Basic auth, and tool securitySchemes', async () => {
  assert.equal((await fetchWorker('/.well-known/openid-configuration')).status, 404);
  assert.equal((await fetchWorker('/.well-known/openid-configuration/mcp')).status, 404);

  const prm = await (await fetchWorker('/.well-known/oauth-protected-resource')).json();
  const asMeta = await (await fetchWorker('/.well-known/oauth-authorization-server')).json();
  assert.equal(asMeta.issuer, origin);
  assert.deepEqual(prm.authorization_servers, [origin]);
  assert.equal(prm.resource, origin + '/mcp');
  assert.equal(asMeta.authorization_response_iss_parameter_supported, true);

  for (const allowedOrigin of ['https://chatgpt.com', 'https://platform.openai.com', 'https://gemini.google.com']) {
    const preflight = await fetchWorker('/mcp', { method: 'OPTIONS', headers: { Origin: allowedOrigin } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), allowedOrigin);
  }

  for (const badRedirect of [
    'https://chatgpt.com/evil',
    'https://chatgpt.com/connector/oauth/..',
    'https://chatgpt.com/connector/oauth/a/b',
    'https://chatgpt.com/connector_platform_oauth_redirect?leak=1',
    'https://evil-chatgpt.com/connector_platform_oauth_redirect',
  ]) {
    const bad = await fetchWorker('/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uris: [badRedirect], token_endpoint_auth_method: 'none' }),
    });
    assert.equal(bad.status, 400, badRedirect);
  }

  assert.equal(
    (
      await fetchWorker('/oauth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
          grant_types: ['client_credentials'],
        }),
      })
    ).status,
    400,
  );

  for (const validRedirect of [
    'https://chatgpt.com/connector/oauth/cb_abc123XYZ-99',
    'https://platform.openai.com/apps-manage/oauth',
  ]) {
    const okReg = await fetchWorker('/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uris: [validRedirect], token_endpoint_auth_method: 'none' }),
    });
    assert.equal(okReg.status, 201, validRedirect);
  }

  const chatgptRedirect = 'https://chatgpt.com/connector_platform_oauth_redirect';
  const dcrRes = await fetchWorker('/oauth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'ChatGPT Connector',
      redirect_uris: [chatgptRedirect],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'client_secret_basic',
      scope: 'mcp:read',
    }),
  });
  assert.equal(dcrRes.status, 201);
  const regClient = await dcrRes.json();
  assert.ok(regClient.client_id && regClient.client_secret);

  const errUrl = new URL('/oauth/authorize', origin);
  errUrl.search = new URLSearchParams({
    client_id: regClient.client_id,
    redirect_uri: chatgptRedirect,
    response_type: 'token',
    state: 'st-err',
  });
  const errRes = await fetchWorker(errUrl);
  assert.equal(errRes.status, 302);
  const errLoc = new URL(errRes.headers.get('location'));
  assert.equal(errLoc.searchParams.get('error'), 'unsupported_response_type');
  assert.equal(errLoc.searchParams.get('iss'), origin);
  assert.equal(errLoc.searchParams.get('state'), 'st-err');

  const jar = new CookieJar();
  const authUrl = authorizeUrl(origin);
  authUrl.searchParams.set('client_id', regClient.client_id);
  authUrl.searchParams.set('redirect_uri', chatgptRedirect);
  authUrl.searchParams.set('resource', origin + '/mcp');
  const a1 = await jar.visit(authUrl);
  assert.equal(a1.status, 302);
  const cb = await jar.visit(f.callback(a1.headers.get('location')));
  const consentRes = await jar.visit(cb.headers.get('location'));
  const params = await form({ consent: consentRes });
  const approved = await post(jar, params);
  assert.equal(approved.status, 302);
  const approvedUrl = new URL(approved.headers.get('location'));
  assert.equal(approvedUrl.origin + approvedUrl.pathname, chatgptRedirect);
  assert.equal(approvedUrl.searchParams.get('iss'), origin);
  assert.equal(approvedUrl.searchParams.get('state'), authUrl.searchParams.get('state'));

  const basicHeader =
    'Basic ' +
    Buffer.from(
      encodeURIComponent(regClient.client_id) + ':' + encodeURIComponent(regClient.client_secret),
    ).toString('base64');

  const badResourceToken = await fetchWorker('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basicHeader },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: approvedUrl.searchParams.get('code'),
      redirect_uri: chatgptRedirect,
      code_verifier: verifier,
      resource: 'https://evil.example/mcp',
    }).toString(),
  });
  assert.equal(badResourceToken.status, 400);

  const tokenRes = await fetchWorker('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basicHeader },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: approvedUrl.searchParams.get('code'),
      redirect_uri: chatgptRedirect,
      code_verifier: verifier,
      resource: origin + '/mcp',
    }).toString(),
  });
  assert.equal(tokenRes.status, 200);
  const tok = await tokenRes.json();

  const listRes = await mcp(tok.access_token, 'tools/list', {});
  assert.equal(listRes.status, 200);
  const listText = await listRes.text();
  const jsonLine = listText
    .split('\n')
    .find((l) => l.startsWith('data: '))
    ?.slice(6);
  const listPayload = JSON.parse(jsonLine || listText);
  const tools = listPayload.result.tools;
  assert.equal(tools.length, 10);
  for (const tool of tools) {
    assert.equal(tool.annotations?.readOnlyHint, true, tool.name);
    assert.deepEqual(tool._meta?.securitySchemes, [{ type: 'oauth2', scopes: ['mcp:read'] }], tool.name);
  }
});

function parseMcpBody(text) {
  const jsonLine = text
    .split('\n')
    .find((l) => l.startsWith('data: '))
    ?.slice(6);
  return JSON.parse(jsonLine || text);
}

test('Anthropic Claude CORS origins, callback allowlist, DCR public client flow, and MCP tool execution', async () => {
  const asMeta = await (await fetchWorker('/.well-known/oauth-authorization-server')).json();
  assert.equal(asMeta.client_id_metadata_document_supported, undefined);

  for (const allowedOrigin of [
    'https://claude.ai',
    'https://claude.com',
    'https://platform.claude.com',
    'https://console.anthropic.com',
  ]) {
    const preflight = await fetchWorker('/mcp', { method: 'OPTIONS', headers: { Origin: allowedOrigin } });
    assert.equal(preflight.status, 204, allowedOrigin);
    assert.equal(preflight.headers.get('access-control-allow-origin'), allowedOrigin);

    const discCors = await fetchWorker('/.well-known/oauth-authorization-server', {
      headers: { Origin: allowedOrigin },
    });
    assert.equal(discCors.status, 200, allowedOrigin);
    assert.equal(discCors.headers.get('access-control-allow-origin'), allowedOrigin);
  }

  for (const badRedirect of [
    'https://claude.ai/evil',
    'https://claude.ai/api/mcp/auth_callback/extra',
    'https://claude.ai/api/mcp/auth_callback?leak=1',
    'https://claude.ai:8443/api/mcp/auth_callback',
    'https://evil-claude.ai/api/mcp/auth_callback',
    'https://claude.com/oauth/callback',
  ]) {
    const bad = await fetchWorker('/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uris: [badRedirect], token_endpoint_auth_method: 'none' }),
    });
    assert.equal(bad.status, 400, badRedirect);
  }

  for (const validRedirect of [
    'https://claude.ai/api/mcp/auth_callback',
    'https://claude.com/api/mcp/auth_callback',
    'http://localhost:3118/callback',
    'http://127.0.0.1:49210/callback',
    'http://localhost:3334/oauth/callback',
  ]) {
    const okReg = await fetchWorker('/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uris: [validRedirect], token_endpoint_auth_method: 'none' }),
    });
    assert.equal(okReg.status, 201, validRedirect);
  }

  const claudeRedirect = 'https://claude.ai/api/mcp/auth_callback';
  const dcrRes = await fetchWorker('/oauth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Claude',
      redirect_uris: [claudeRedirect],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: 'mcp:read',
    }),
  });
  assert.equal(dcrRes.status, 201);
  const regClient = await dcrRes.json();
  assert.ok(regClient.client_id && !regClient.client_secret);

  const jar = new CookieJar();
  const authUrl = authorizeUrl(origin);
  authUrl.searchParams.set('client_id', regClient.client_id);
  authUrl.searchParams.set('redirect_uri', claudeRedirect);
  authUrl.searchParams.set('resource', origin + '/mcp');
  const a1 = await jar.visit(authUrl);
  assert.equal(a1.status, 302);
  const cb = await jar.visit(f.callback(a1.headers.get('location')));
  const consentRes = await jar.visit(cb.headers.get('location'));
  const params = await form({ consent: consentRes });
  const approved = await post(jar, params);
  assert.equal(approved.status, 302);
  const approvedUrl = new URL(approved.headers.get('location'));
  assert.equal(approvedUrl.origin + approvedUrl.pathname, claudeRedirect);
  assert.equal(approvedUrl.searchParams.get('iss'), origin);
  assert.equal(approvedUrl.searchParams.get('state'), authUrl.searchParams.get('state'));

  const tokenRes = await fetchWorker('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: regClient.client_id,
      code: approvedUrl.searchParams.get('code'),
      redirect_uri: claudeRedirect,
      code_verifier: verifier,
      resource: origin + '/mcp',
    }).toString(),
  });
  assert.equal(tokenRes.status, 200);
  const tok = await tokenRes.json();
  assert.equal(tok.token_type, 'Bearer');
  assert.equal(tok.scope, 'mcp:read');
  assert.ok(tok.access_token && tok.refresh_token);

  for (const [method, rpcParams] of [
    ['initialize', { protocolVersion: '2025-11-25', clientInfo: { name: 'Claude', version: '1' }, capabilities: {} }],
    ['tools/list', {}],
    ['tools/call', { name: 'get_project_status', arguments: {} }],
  ]) {
    const r = await mcp(tok.access_token, method, rpcParams);
    assert.equal(r.status, 200, method);
    const payload = parseMcpBody(await r.text());
    assert.ok(payload.result && !payload.result.isError, method);
    if (method === 'tools/list') assert.equal(payload.result.tools.length, 10);
  }

  const refreshRes = await fetchWorker('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: regClient.client_id,
      refresh_token: tok.refresh_token,
      resource: origin + '/mcp',
    }).toString(),
  });
  assert.equal(refreshRes.status, 200);
  const rotated = await refreshRes.json();
  assert.ok(rotated.access_token && rotated.refresh_token);
  assert.notEqual(rotated.refresh_token, tok.refresh_token);
  assert.equal((await mcp(rotated.access_token, 'tools/list', {})).status, 200);
  const replayOld = await fetchWorker('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: regClient.client_id,
      refresh_token: tok.refresh_token,
      resource: origin + '/mcp',
    }).toString(),
  });
  assert.equal(replayOld.status, 400);
  assert.equal((await replayOld.json()).error, 'invalid_grant');
  assert.equal((await mcp(rotated.access_token, 'tools/list', {})).status, 401);
});

test('Static Claude client (theworld-claude-mcp) validates secret when configured and executes MCP tools', async () => {
  const fSecret = await fixture({ extraBindings: { MCP_CLAUDE_CLIENT_SECRET: 'claude-only-secret' } });
  try {
    const dispatch = (path, init) =>
      fSecret.mf.dispatchFetch(new URL(path, origin).href, { ...init, redirect: 'manual' });
    const jar = new CookieJar();
    jar.visit = async (path, init = {}) => {
      const response = await dispatch(path, {
        ...init,
        headers: { Cookie: jar.header(), ...init.headers },
      });
      for (const entry of response.headers.getSetCookie()) {
        const [pair] = entry.split(';');
        const [name, value] = pair.split('=');
        if (value) jar.cookies.set(name, value);
        else jar.cookies.delete(name);
      }
      return response;
    };

    const claudeComCallback = 'https://claude.com/api/mcp/auth_callback';
    const authUrl = authorizeUrl(origin);
    authUrl.searchParams.set('client_id', 'theworld-claude-mcp');
    authUrl.searchParams.set('redirect_uri', claudeComCallback);
    authUrl.searchParams.set('resource', origin + '/mcp');

    const a1 = await jar.visit(authUrl);
    assert.equal(a1.status, 302);
    const cb = await jar.visit(fSecret.callback(a1.headers.get('location')));
    const consentRes = await jar.visit(cb.headers.get('location'));
    assert.equal(consentRes.status, 200);
    const consentHtml = await consentRes.text();
    assert.ok(consentHtml.includes('Anthropic Claude Connected App'));
    assert.ok(consentHtml.includes('claude.com'));

    const formBody = new URLSearchParams({
      tx: consentHtml.match(/name="tx" value="([^"]+)"/)[1],
      csrf: consentHtml.match(/name="csrf" value="([^"]+)"/)[1],
      action: 'approve',
    });
    const approved = await jar.visit('/oauth/consent', {
      method: 'POST',
      body: formBody.toString(),
      headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    assert.equal(approved.status, 302);
    const code = new URL(approved.headers.get('location')).searchParams.get('code');

    const noSecret = await dispatch('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: 'theworld-claude-mcp',
        code,
        redirect_uri: claudeComCallback,
        code_verifier: verifier,
      }).toString(),
    });
    assert.equal(noSecret.status, 401);

    const wrongSecret = await dispatch('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: 'theworld-claude-mcp',
        client_secret: 'wrong',
        code,
        redirect_uri: claudeComCallback,
        code_verifier: verifier,
      }).toString(),
    });
    assert.equal(wrongSecret.status, 401);

    const okTokRes = await dispatch('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: 'theworld-claude-mcp',
        client_secret: 'claude-only-secret',
        code,
        redirect_uri: claudeComCallback,
        code_verifier: verifier,
      }).toString(),
    });
    assert.equal(okTokRes.status, 200);
    const okTok = await okTokRes.json();

    const listRes = await dispatch('/mcp', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + okTok.access_token,
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(listRes.status, 200);
    assert.equal(parseMcpBody(await listRes.text()).result.tools.length, 10);
  } finally {
    await fSecret.mf.dispose();
  }
});

test('Opt-in CIMD (MCP_CIMD_ENABLED=1) validates Claude, Claude Code loopback ports, ChatGPT SEP-3149, and SSRF guards', async () => {
  let blipCalls = 0;
  const cimdDocs = new Map([
    [
      'https://claude.ai/oauth/mcp-oauth-client-metadata',
      {
        client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
        client_name: 'Claude',
        client_uri: 'https://claude.ai/',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
        grant_types: ['authorization_code', 'refresh_token', 'urn:ietf:params:oauth:grant-type:jwt-bearer'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      },
    ],
    [
      'https://claude.ai/oauth/claude-code-client-metadata',
      {
        client_id: 'https://claude.ai/oauth/claude-code-client-metadata',
        client_name: 'Claude Code',
        client_uri: 'https://claude.ai/',
        redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      },
    ],
    [
      'https://chatgpt.com/oauth/client.json',
      {
        client_id: 'https://chatgpt.com/oauth/client.json',
        client_name: 'ChatGPT',
        redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'private_key_jwt',
        token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
      },
    ],
    [
      'https://bad-id.example/client.json',
      {
        client_id: 'https://other.example/client.json',
        client_name: 'Spoof',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
        token_endpoint_auth_method: 'none',
      },
    ],
    [
      'https://secret-client.example/client.json',
      {
        client_id: 'https://secret-client.example/client.json',
        client_name: 'Confidential',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
        token_endpoint_auth_method: 'client_secret_post',
      },
    ],
    [
      'https://evil-redirect.example/client.json',
      {
        client_id: 'https://evil-redirect.example/client.json',
        client_name: 'Evil Redirect',
        redirect_uris: ['https://evil-redirect.example/steal'],
        token_endpoint_auth_method: 'none',
      },
    ],
  ]);

  const fCimd = await fixture({
    extraBindings: { MCP_CIMD_ENABLED: '1' },
    outboundHandler: async (req, reqUrl) => {
      if (reqUrl.href === 'https://redirect-302.example/client.json') {
        return new Response(null, { status: 302, headers: { Location: 'https://claude.ai/oauth/mcp-oauth-client-metadata' } });
      }
      if (reqUrl.href === 'https://oversize.example/client.json') {
        return new Response('x'.repeat(6000), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (reqUrl.href === 'https://blip.example/client.json') {
        blipCalls += 1;
        if (blipCalls === 1) return new Response('unavailable', { status: 503 });
        return Response.json({
          client_id: 'https://blip.example/client.json',
          client_name: 'Recovered Client',
          redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
          token_endpoint_auth_method: 'none',
        });
      }
      const doc = cimdDocs.get(reqUrl.href);
      if (doc) return Response.json(doc);
      return null;
    },
  });

  try {
    const dispatch = (path, init) =>
      fCimd.mf.dispatchFetch(new URL(path, origin).href, { ...init, redirect: 'manual' });
    const makeJar = () => {
      const jar = new CookieJar();
      jar.visit = async (path, init = {}) => {
        const response = await dispatch(path, {
          ...init,
          headers: { Cookie: jar.header(), ...init.headers },
        });
        for (const entry of response.headers.getSetCookie()) {
          const [pair] = entry.split(';');
          const [name, value] = pair.split('=');
          if (value) jar.cookies.set(name, value);
          else jar.cookies.delete(name);
        }
        return response;
      };
      return jar;
    };

    const asMeta = await (await dispatch('/.well-known/oauth-authorization-server')).json();
    assert.equal(asMeta.client_id_metadata_document_supported, true);
    assert.ok(asMeta.token_endpoint_auth_methods_supported.includes('none'));

    for (const [badClient, cbUri] of [
      ['http://claude.ai/oauth/mcp-oauth-client-metadata', 'https://claude.ai/api/mcp/auth_callback'],
      ['https://127.0.0.1/client.json', 'https://claude.ai/api/mcp/auth_callback'],
      ['https://metadata.internal/client.json', 'https://claude.ai/api/mcp/auth_callback'],
      ['https://claude.ai/oauth/mcp-oauth-client-metadata?q=1', 'https://claude.ai/api/mcp/auth_callback'],
      ['https://bad-id.example/client.json', 'https://claude.ai/api/mcp/auth_callback'],
      ['https://redirect-302.example/client.json', 'https://claude.ai/api/mcp/auth_callback'],
      ['https://oversize.example/client.json', 'https://claude.ai/api/mcp/auth_callback'],
      ['https://secret-client.example/client.json', 'https://claude.ai/api/mcp/auth_callback'],
      ['https://evil-redirect.example/client.json', 'https://evil-redirect.example/steal'],
      ['https://claude.ai/oauth/claude-code-client-metadata', 'http://localhost:43118/wrong-path'],
    ]) {
      const u = authorizeUrl(origin);
      u.searchParams.set('client_id', badClient);
      u.searchParams.set('redirect_uri', cbUri);
      assert.equal((await dispatch(u)).status, 400, badClient + ' -> ' + cbUri);
    }

    // Transient 503 must not be cached negatively.
    const blipUrl = authorizeUrl(origin);
    blipUrl.searchParams.set('client_id', 'https://blip.example/client.json');
    blipUrl.searchParams.set('redirect_uri', 'https://claude.ai/api/mcp/auth_callback');
    assert.equal((await dispatch(blipUrl)).status, 400);
    assert.equal((await dispatch(blipUrl)).status, 302);

    // Claude Desktop & ChatGPT SEP-3149 CIMD pass authorization initiation cleanly.
    const cdUrl = authorizeUrl(origin);
    cdUrl.searchParams.set('client_id', 'https://claude.ai/oauth/mcp-oauth-client-metadata');
    cdUrl.searchParams.set('redirect_uri', 'https://claude.ai/api/mcp/auth_callback');
    assert.equal((await dispatch(cdUrl)).status, 302);

    const cgUrl = authorizeUrl(origin);
    cgUrl.searchParams.set('client_id', 'https://chatgpt.com/oauth/client.json');
    cgUrl.searchParams.set('redirect_uri', 'https://chatgpt.com/connector_platform_oauth_redirect');
    assert.equal((await dispatch(cgUrl)).status, 302);

    // Full Claude Code CIMD loopback flow with dynamic ephemeral port.
    const jar = makeJar();
    const codeClientId = 'https://claude.ai/oauth/claude-code-client-metadata';
    const loopbackRedirect = 'http://127.0.0.1:43118/callback';
    const ccUrl = authorizeUrl(origin);
    ccUrl.searchParams.set('client_id', codeClientId);
    ccUrl.searchParams.set('redirect_uri', loopbackRedirect);
    ccUrl.searchParams.set('resource', origin + '/mcp');

    const a1 = await jar.visit(ccUrl);
    assert.equal(a1.status, 302);
    const cb = await jar.visit(fCimd.callback(a1.headers.get('location')));
    const consentRes = await jar.visit(cb.headers.get('location'));
    assert.equal(consentRes.status, 200);
    const html = await consentRes.text();
    assert.ok(html.includes('claude.ai'));
    const approved = await jar.visit('/oauth/consent', {
      method: 'POST',
      body: new URLSearchParams({
        tx: html.match(/name="tx" value="([^"]+)"/)[1],
        csrf: html.match(/name="csrf" value="([^"]+)"/)[1],
        action: 'approve',
      }).toString(),
      headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    assert.equal(approved.status, 302);
    const approvedLoc = new URL(approved.headers.get('location'));
    assert.equal(approvedLoc.origin + approvedLoc.pathname, loopbackRedirect);

    const tokRes = await dispatch('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: codeClientId,
        code: approvedLoc.searchParams.get('code'),
        redirect_uri: loopbackRedirect,
        code_verifier: verifier,
        resource: origin + '/mcp',
      }).toString(),
    });
    assert.equal(tokRes.status, 200);
    const tok = await tokRes.json();

    const listRes = await dispatch('/mcp', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + tok.access_token,
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(listRes.status, 200);
    assert.equal(parseMcpBody(await listRes.text()).result.tools.length, 10);
  } finally {
    await fCimd.mf.dispose();
  }
});
