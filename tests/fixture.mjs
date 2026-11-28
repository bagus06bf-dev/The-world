import { readFile } from 'node:fs/promises';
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

export async function fixture() {
  const codes = new Map();
  const profiles = new Map();
  const { outputFiles } = await build({
    entryPoints: ['worker/worker.js'],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    write: false,
  });
  const mf = new Miniflare({
    modules: true,
    script: outputFiles[0].text,
    compatibilityDate: '2025-01-01',
    host: '127.0.0.1',
    cf: false,
    log: new Log(LogLevel.ERROR),
    kvNamespaces: ['TW_KV'],
    d1Databases: ['AUTH_DB'],
    bindings: {
      GOOGLE_CLIENT_ID: 'local.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'test-only',
      GOOGLE_ALLOWED_EMAILS: 'author@example.test',
      MCP_ALLOWED_REDIRECT_URIS: redirect,
    },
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
      if (url.origin === 'https://raw.githubusercontent.com') {
        const asset = url.pathname.split('/main/')[1];
        if (
          [
            'index.html',
            'css/styles.css',
            'js/app.js',
            'js/storage.js',
            'js/parser.js',
            'js/bible-view.js',
            'js/cards-view.js',
            'js/writer-view.js',
          ].includes(asset)
        ) {
          return new Response(await readFile(asset));
        }
      }
      return new Response(null, { status: 404 });
    },
  });
  try {
    const db = await mf.getD1Database('AUTH_DB');
    for (const sql of (await readFile('migrations/auth/0001_records.sql', 'utf8'))
      .split(';')
      .filter((s) => s.trim())) {
      await db.prepare(sql).run();
    }
    const kv = await mf.getKVNamespace('TW_KV');
    await kv.put('bible:main', '# Fixture\n\nA local regression fixture for the MCP read-only tools.');
    return {
      mf,
      db,
      kv,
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
