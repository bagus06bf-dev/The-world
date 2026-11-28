// The disk server writes next to its source. Give this preview its own copy.
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const dir = await mkdtemp(join(tmpdir(), 'the-world-preview-'));
try {
  await mkdir(join(dir, 'data'));
  for (const file of ['server.js', 'index.html', 'js', 'css']) {
    await cp(new URL('../' + file, import.meta.url), join(dir, file), { recursive: true });
  }
  await cp(new URL('../tests/fixtures/ui-demo.md', import.meta.url), join(dir, 'data/bible.md'));
  const server = spawn(process.execPath, ['server.js'], {
    cwd: dir,
    env: { HOST: '127.0.0.1', PORT: process.env.PORT || '3000' },
    stdio: 'inherit'
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.kill(signal));
  const [code] = await once(server, 'exit');
  process.exitCode = code || 0;
} finally {
  await rm(dir, { recursive: true, force: true });
}
