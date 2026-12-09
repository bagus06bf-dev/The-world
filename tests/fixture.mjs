import { readdir, readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare, Log, LogLevel } from 'miniflare';

export const client = 'theworld-gemini-mcp';
export const redirect = 'https://client.example.test/return';
export const verifier = 'local-test-verifier-'.repeat(3);
const digest = (s) => createHash('sha256').update(s).digest('base64url');
export function authorizeUrl(origin) {
  const url = new URL('/oauth/authorize', origin);
  url.search = new URLSearchParams({
    client_id: client,
    redirect_uri: redirect,
    response_type: 'code',
    scope: 'mcp:read',
    state: randomUUID(),
    code_challenge: digest(verifier),
    code_challenge_method: 'S256',
  });
  return url;
}

export const TEST_ASSET_SHA = '1111111111111111111111111111111111111111';

export async function fixture(options = {}) {
  const {
    includeAiControlDb = true,
    frontendAssetSha = TEST_ASSET_SHA,
    assetsDirectory = null,
    extraBindings = {},
    seedBible = true,
    outboundHandler = null
  } = options;
  const codes = new Map();
  const profiles = new Map();
  const { outputFiles } = await build({
    entryPoints: ['worker/worker.js'],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    write: false,
  });
  const d1Databases = includeAiControlDb ? ['AUTH_DB', 'AI_CONTROL_DB'] : ['AUTH_DB'];
  const bindings = {
    GOOGLE_CLIENT_ID: 'local.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'test-only',
    GOOGLE_ALLOWED_EMAILS: 'author@example.test',
    MCP_ALLOWED_REDIRECT_URIS: redirect,
    MCP_OAUTH_DIAGNOSTICS: '0',
    ...(frontendAssetSha ? { FRONTEND_ASSET_SHA: frontendAssetSha } : {}),
    ...extraBindings,
  };
  const assetsConfig = assetsDirectory
    ? {
        assets: {
          directory: assetsDirectory,
          binding: 'ASSETS',
          routerConfig: {
            has_user_worker: true,
            invoke_user_worker_ahead_of_assets: true
          },
          assetConfig: { html_handling: 'none', not_found_handling: 'none' }
        }
      }
    : {};
  const mf = new Miniflare({
    modules: true,
    script: outputFiles[0].text,
    compatibilityDate: '2025-01-01',
    host: '127.0.0.1',
    cf: false,
    log: new Log(LogLevel.ERROR),
    kvNamespaces: ['TW_KV'],
    d1Databases,
    bindings,
    ...assetsConfig,
    outboundService: async (req) => {
      const url = new URL(req.url);
      if (url.origin === 'https://oauth2.googleapis.com' && url.pathname === '/token') {
        const body = new URLSearchParams(await req.text());
        const grant = codes.get(body.get('code'));
        if (!grant || digest(body.get('code_verifier')) !== grant.challenge)
          return new Response(null, { status: 400 });
        codes.delete(body.get('code'));
        const token = randomUUID();
        const claims = {
          sub: 'test-sub',
          email: grant.email,
          email_verified: true,
          nonce: grant.nonce,
          iss: 'https://accounts.google.com',
          aud: 'local.apps.googleusercontent.com',
          exp: Date.now() / 1000 + 300,
        };
        profiles.set(token, claims);
        return Response.json({
          access_token: token,
          id_token: 'fixture.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.fixture',
        });
      }
      if (url.origin === 'https://openidconnect.googleapis.com') {
        return Response.json(profiles.get(req.headers.get('Authorization').slice(7)));
      }
      if (url.origin === 'https://raw.githubusercontent.com' && frontendAssetSha) {
        const prefix = `/${frontendAssetSha}/`;
        const idx = url.pathname.indexOf(prefix);
        const asset = idx !== -1 ? url.pathname.slice(idx + prefix.length) : null;
        if (
          [
            'index.html',
            'css/styles.css',
            'js/app.js',
            'js/storage.js',
            'js/parser.js',
            'js/studio-meta.js',
            'js/radial-nav.js',
            'js/bible-view.js',
            'js/cards-view.js',
            'js/writer-engine.js',
            'js/ai-agent-sim.js',
            'js/ai-control-center.js',
            'js/ai-agent-panel.js',
            'js/writer-view.js',
          ].includes(asset)
        ) {
          return new Response(await readFile(asset));
        }
      }
      if (typeof outboundHandler === 'function') {
        const customRes = await outboundHandler(req, url);
        if (customRes) return customRes;
      }
      return new Response(null, { status: 404 });
    },
  });
  try {
    const db = await mf.getD1Database('AUTH_DB');
    const authMigrationFiles = (await readdir('migrations/auth'))
      .filter((name) => name.endsWith('.sql'))
      .sort();
    for (const file of authMigrationFiles) {
      const rawSql = (await readFile(`migrations/auth/${file}`, 'utf8'))
        .replace(/--[^\n]*/g, '');
      for (const sql of rawSql.split(';').map((s) => s.trim()).filter(Boolean)) {
        await db.prepare(sql).run();
      }
    }
    let aiControlDb = null;
    if (includeAiControlDb) {
      aiControlDb = await mf.getD1Database('AI_CONTROL_DB');
      const migrationFiles = (await readdir('migrations/ai-control'))
        .filter((name) => name.endsWith('.sql'))
        .sort();
      for (const file of migrationFiles) {
        const rawSql = (await readFile(`migrations/ai-control/${file}`, 'utf8'))
          .replace(/--[^\n]*/g, '');
        for (const sql of rawSql.split(';').map((s) => s.trim()).filter(Boolean)) {
          await aiControlDb.prepare(sql).run();
        }
      }
    }
    const kv = await mf.getKVNamespace('TW_KV');
    if (seedBible) {
      await kv.put('bible:main', '# Fixture\n\nA local regression fixture for the MCP read-only tools.');
    }
    return {
      mf,
      db,
      aiControlDb,
      kv,
      assetSha: frontendAssetSha,
      origin: (await mf.ready).origin,
      callback(location, email = 'author@example.test') {
        const params = new URL(location).searchParams;
        const code = randomUUID();
        codes.set(code, { email, nonce: params.get('nonce'), challenge: params.get('code_challenge') });
        const target = new URL(params.get('redirect_uri'));
        target.search = new URLSearchParams({ code, state: params.get('state') });
        return target;
      },
    };
  } catch (err) {
    await mf.dispose();
    throw err;
  }
}
