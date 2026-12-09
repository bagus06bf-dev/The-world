import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function startLocalStudio(t, extraEnv = {}, { withHandle = false, nodeArgs = [] } = {}) {
  const loopback = '127.0.0.1';
  const probe = createServer();
  probe.listen(0, loopback);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  const stateDir = await mkdtemp(join(tmpdir(), 'tw-intelligence-web-'));
  const child = spawn(process.execPath, [...nodeArgs, 'server.js'], { env: {
    ...process.env, HOST: loopback, PORT: String(port), ENVIRONMENT: 'local',
    NODE_ENV: 'test', REQUIRE_AUTH: 'false', SYNTHETIC_ONLY: 'false', TW_INTELLIGENCE_DB: join(stateDir, 'workflow.sqlite'), ...extraEnv
  }, stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = once(child, 'exit');
  async function stop() {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  }
  t.after(async () => {
    await stop();
    await rm(stateDir, { recursive: true, force: true });
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (line) => { stderr += line; });
  const ready = once(child.stdout, 'data').then(([line]) => {
    if (!line.toString().includes('THE WORLD Studio server berjalan')) throw new Error('Studio did not become ready');
  });
  await Promise.race([ready, exited.then(([code]) => { throw new Error('Studio exited ' + code + '\n' + stderr); })]);
  const origin = 'http://' + loopback + ':' + port;
  return withHandle ? { origin, stop, stderr: () => stderr } : origin;
}
