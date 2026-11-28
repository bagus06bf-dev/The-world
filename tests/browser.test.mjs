import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { authorizeUrl, fixture, redirect, client, verifier } from './fixture.mjs';

// Browser navigation and HTTPS headers are real. Both external parties are local fixtures.
for (const restricted of [false, true]) {
  test('Chromium popup and parallel sign-ins, third-party cookie restriction ' + restricted, async (t) => {
    const f = await fixture();
    t.after(() => f.mf.dispose());
    const dir = await mkdtemp(join(tmpdir(), 'the-world-chromium-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    // Terminate TLS only on loopback and forward each Set-Cookie separately.
    const key = join(dir, 'local.key'),
      cert = join(dir, 'local.crt');
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        key,
        '-out',
        cert,
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
      ],
      { stdio: 'ignore' },
    );
    const pendingStates = new Set();
    const front = createServer({ key: await readFile(key), cert: await readFile(cert) }, async (req, res) => {
      try {
        const host = req.headers.host.split(':')[0];
        const here = new URL(req.url, 'https://' + req.headers.host);
        if (host === 'studio.site.test' && here.pathname === '/fixture/prime') {
          res.writeHead(200, { 'set-cookie': 'fixture_probe=1; Secure; SameSite=None; HttpOnly; Path=/' });
          return res.end('Cookie control');
        }
        if (host === 'studio.site.test' && here.pathname === '/fixture/probe') {
          const received = (req.headers.cookie || '').split('; ').includes('fixture_probe=1');
          res.writeHead(200, { 'content-type': 'text/html' });
          return res.end(received ? 'Control cookie received' : 'Control cookie blocked');
        }
        if (host === 'idp.example.test') {
          const callback = f.callback(here);
          res.writeHead(200, { 'content-type': 'text/html' });
          return res.end('<a href="' + callback.href.replaceAll('&', '&amp;') + '">Continue test login</a>');
        }
        if (host === 'gemini-ui.example.test' && here.pathname === '/complete') {
          res.writeHead(200, { 'content-type': 'text/html' });
          return res.end(here.searchParams.get('outcome') === 'ok' ? 'Connected fixture' : 'Denied fixture');
        }
        if (host === new URL(redirect).hostname) {
          if (here.pathname === '/return') {
            if (!pendingStates.delete(here.searchParams.get('state')))
              throw new Error('Client state mismatch');
            const code = here.searchParams.get('code');
            if (code) {
              const exchange = await f.mf.dispatchFetch(origin + '/oauth/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                  grant_type: 'authorization_code',
                  client_id: client,
                  redirect_uri: redirect,
                  code,
                  code_verifier: verifier,
                }).toString(),
              });
              if (exchange.status !== 200) throw new Error('Token exchange failed');
              const token = await exchange.json();
              for (const [method, params] of [
                [
                  'initialize',
                  {
                    protocolVersion: '2025-11-25',
                    clientInfo: { name: 'browser-fixture', version: '1' },
                    capabilities: {},
                  },
                ],
                ['tools/list', {}],
                ['tools/call', { name: 'get_project_status', arguments: {} }],
              ]) {
                const reply = await f.mf.dispatchFetch(origin + '/mcp', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'MCP-Protocol-Version': '2025-11-25',
                    Authorization: 'Bearer ' + token.access_token,
                  },
                  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
                });
                const { result } = await reply.json();
                if (reply.status !== 200 || !result || result.isError)
                  throw new Error('Local MCP call failed');
              }
            } else if (here.searchParams.get('error') !== 'access_denied')
              throw new Error('Unexpected relay response');
            // Simulasikan hop redirect kedua lintas-domain seperti oauth-redirect.googleusercontent.com -> gemini.google.com
            res.writeHead(302, {
              location: 'https://gemini-ui.example.test/complete?outcome=' + (code ? 'ok' : 'denied'),
            });
            return res.end();
          }
          if (here.pathname === '/fixture/frame') {
            res.writeHead(200, { 'content-type': 'text/html' });
            return res.end('<iframe src="' + origin + '/fixture/probe"></iframe>');
          }
          if (here.pathname !== '/') {
            res.writeHead(404);
            return res.end();
          }
          const metadata = await f.mf.dispatchFetch(origin + '/.well-known/oauth-protected-resource/mcp');
          const as = (await metadata.json()).authorization_servers[0];
          const server = await f.mf.dispatchFetch(as + '/.well-known/oauth-authorization-server');
          const connect = authorizeUrl(origin);
          if ((await server.json()).authorization_endpoint !== origin + connect.pathname)
            throw new Error('Unexpected issuer');
          pendingStates.add(connect.searchParams.get('state'));
          res.writeHead(200, { 'content-type': 'text/html' });
          return res.end(
            '<a target="_blank" href="' + connect.href.replaceAll('&', '&amp;') + '">Connect</a>',
          );
        }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const response = await f.mf.dispatchFetch(new URL(req.url, origin).href, {
          method: req.method,
          headers: req.headers,
          body: chunks.length ? Buffer.concat(chunks) : undefined,
          redirect: 'manual',
        });
        const headers = Object.fromEntries(response.headers);
        if (headers.location?.startsWith('https://accounts.google.com/')) {
          const idp = new URL(headers.location);
          idp.hostname = 'idp.example.test';
          headers.location = idp.href;
        }
        res.writeHead(response.status, { ...headers, 'set-cookie': response.headers.getSetCookie() });
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch {
        res.writeHead(500);
        res.end();
      }
    });
    await new Promise((resolve) => front.listen(0, '127.0.0.1', resolve));
    const origin = 'https://studio.site.test';
    t.after(() => front.close());
    await mkdir(join(dir, 'Default'));
    await writeFile(
      join(dir, 'Default', 'Preferences'),
      JSON.stringify({ profile: { cookie_controls_mode: restricted ? 1 : 0 } }),
    );
    const context = await chromium.launchPersistentContext(dir, {
      executablePath: process.env.CHROME_BIN || chromium.executablePath(),
      headless: true,
      ignoreHTTPSErrors: true,
      args: [
        '--disable-background-networking',
        '--no-proxy-server',
        '--disable-dev-shm-usage',
        '--host-resolver-rules=MAP *.example.test 127.0.0.1:' +
          front.address().port +
          ', MAP studio.site.test 127.0.0.1:' +
          front.address().port +
          ', MAP * ~NOTFOUND',
      ],
    });
    try {
      const clientOrigin = new URL(redirect).origin;
      context.setDefaultTimeout(10000);
      const clientPage = await context.newPage();
      const website = await context.newPage();
      await website.goto(origin);
      await website.locator('#auth-gate').waitFor();
      await clientPage.goto(origin + '/fixture/prime');
      await clientPage.goto(clientOrigin + '/fixture/frame');
      const control = clientPage.frameLocator('iframe');
      await control.getByText(restricted ? 'Control cookie blocked' : 'Control cookie received').waitFor();
      async function openPopup() {
        await clientPage.goto(clientOrigin);
        const popup = clientPage.waitForEvent('popup');
        await clientPage.getByRole('link', { name: 'Connect' }).click();
        return popup;
      }
      const a = await openPopup();
      const b = await openPopup();
      for (const page of [a, b]) {
        await page.getByText('Continue test login').click();
        await page.getByRole('button', { name: 'Izinkan Akses' }).waitFor();
      }
      for (const page of [a, b]) {
        await page.getByRole('button', { name: 'Izinkan Akses' }).click();
        await page.getByText('Connected fixture').waitFor();
      }
      const repeat = await openPopup();
      await repeat.getByRole('button', { name: 'Tolak' }).click();
      await repeat.getByText('Denied fixture').waitFor();
      // Open the five website views using the same Google session as consent.
      await website.bringToFront();
      await website.reload();
      for (const view of ['dashboard', 'bible', 'audit', 'cards', 'writer']) {
        await website.locator('button[data-view="' + view + '"]').click();
        await website.locator('#view-' + view + '.active').waitFor();
      }
      if (!restricted) await verifyResponsiveStudio(website);
      const cookieNames = (await context.cookies(origin)).map((c) => c.name);
      assert.ok(cookieNames.includes('__Host-tw_session'));
      assert.ok(
        cookieNames.every(
          (name) => !name.startsWith('__Host-tw_mcp_tx_') && !name.startsWith('__Host-tw_oauth_state_'),
        ),
      );
    } finally {
      await context.close();
    }
  });
}

async function verifyResponsiveStudio(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const trigger = page.locator('#radial-trigger');
  const settings = page.locator('#btn-display-settings');
  const dialog = page.locator('#display-modal');
  for (const width of [320, 360, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 780 });
    await trigger.click();
    const items = page.getByRole('menuitem');
    assert.equal(await items.count(), 5);
    for (const label of await page.locator('.radial-item-label').all()) {
      const box = await label.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1, 'Radial label at ' + width);
    }
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.locator('#view-bible.active').waitFor();
    await trigger.click();
    await page.locator('#radial-swap-side').click();
    await page.keyboard.press('Escape');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    await settings.click();
    assert.ok(await dialog.evaluate(el => el.matches(':modal')));
    if (width === 320) {
      await dialog.locator('#pref-ui-font').selectOption('inter');
      await dialog.locator('#pref-editor-font').selectOption('mono');
    }
    await page.locator('[data-theme-choice="light-paper"]').click();
    await page.keyboard.press('Escape');
    assert.ok(await settings.evaluate(el => document.activeElement === el));
    await trigger.click();
    await page.locator('#radial-switch-bar').click();
    await page.locator('[data-alt-view="cards"]').click();
    await page.locator('#view-cards.active').waitFor();
    await page.locator('#mobile-switch-radial').click();
    await trigger.click();
    await page.locator('#radial-backdrop').click({ position: { x: 8, y: 80 } });
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await trigger.click();
  await page.locator('[data-radial-view="writer"]').click();
  const editor = page.locator('#wr-editor');
  await page.locator('#view-writer .font-mono').waitFor();
  assert.equal(await page.locator('html').getAttribute('data-ui-font'), 'inter');
  await editor.focus();
  await page.setViewportSize({ width: 390, height: 475 });
  await page.locator('body.keyboard-open').waitFor({ state: 'attached' });
  assert.equal(await trigger.isVisible(), false);
  await page.setViewportSize({ width: 390, height: 800 });
  await trigger.waitFor();
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const toggle = page.locator('#btn-toggle-rail');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  }
  for (const theme of ['dark-focus', 'cyber-hud', 'light-paper']) {
    await settings.click();
    await page.locator('[data-theme-choice="' + theme + '"]').click();
    await page.keyboard.press('Escape');
    await page.reload();
    await page.locator('#app-shell:not(.hidden)').waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
  }
}
