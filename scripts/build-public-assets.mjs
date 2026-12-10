import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..');
export const PUBLIC_DIR = path.join(REPO_ROOT, 'public');

export const PUBLIC_ASSET_ALLOWLIST = Object.freeze([
  'index.html',
  'css/styles.css',
  'js/parser.js',
  'js/studio-meta.js',
  'js/storage.js',
  'js/radial-nav.js',
  'js/bible-view.js',
  'js/cards-view.js',
  'js/writer-engine.js',
  'js/ai-agent-sim.js',
  'js/ai-control-center.js',
  'js/ai-agent-panel.js',
  'js/writer-view.js',
  'js/app.js'
]);

const FORBIDDEN_ROOT_PREFIXES = [
  'data/',
  'worker/',
  'migrations/',
  'exports/',
  'tests/',
  'scripts/',
  'docs/',
  '.git/',
  '.env',
  '.dev.vars',
  'server.js',
  'package.json',
  'package-lock.json',
  'wrangler'
];

function stripJsoncComments(text) {
  let out = '';
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inLineComment) {
      if (ch === '\n' || ch === '\r') {
        inLineComment = false;
        out += ch;
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      } else if (ch === '\n' || ch === '\r') {
        out += ch;
      }
      continue;
    }
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    out += ch;
  }
  return out;
}

export function parseJsonc(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(stripJsoncComments(raw));
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walkFiles(dir, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(abs, baseDir));
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      results.push(path.relative(baseDir, abs).split(path.sep).join('/'));
    }
  }
  return results.sort();
}

function removeUnexpectedPublicEntries(rootDir, allowSet) {
  if (!fs.existsSync(rootDir)) return;
  const existing = walkFiles(rootDir);
  for (const rel of existing) {
    if (!allowSet.has(rel)) {
      fs.rmSync(path.join(rootDir, rel), { force: true });
    }
  }
  // Bersihkan direktori kosong
  function pruneEmptyDirs(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        pruneEmptyDirs(path.join(dir, entry.name));
      }
    }
    if (dir !== rootDir && fs.readdirSync(dir).length === 0) {
      fs.rmdirSync(dir);
    }
  }
  pruneEmptyDirs(rootDir);
}

export function readVersionAlignment(rootDir = REPO_ROOT) {
  const storagePath = path.join(rootDir, 'js/storage.js');
  const workerPath = path.join(rootDir, 'worker/worker.js');
  const serverPath = path.join(rootDir, 'server.js');
  const wranglerProdPath = path.join(rootDir, 'wrangler.jsonc');
  const wranglerTestPath = path.join(rootDir, 'wrangler.testing.jsonc');
  const wranglerStagePath = path.join(rootDir, 'wrangler.staging.jsonc');

  const storageText = fs.readFileSync(storagePath, 'utf8');
  const workerText = fs.readFileSync(workerPath, 'utf8');
  const serverText = fs.readFileSync(serverPath, 'utf8');

  const feMatch = storageText.match(/FRONTEND_APP_VERSION\s*=\s*'([^']+)'/);
  const wkMatch = workerText.match(/BACKEND_APP_VERSION\s*=\s*'([^']+)'/);
  const srvMatch = serverText.match(/BACKEND_APP_VERSION\s*=\s*process\.env\.BACKEND_APP_VERSION\s*\|\|\s*'([^']+)'/);

  const wranglerProd = parseJsonc(wranglerProdPath);
  const wranglerTest = fs.existsSync(wranglerTestPath) ? parseJsonc(wranglerTestPath) : null;
  const wranglerStage = fs.existsSync(wranglerStagePath) ? parseJsonc(wranglerStagePath) : null;

  const versions = {
    frontendStorage: feMatch ? feMatch[1] : null,
    workerDefault: wkMatch ? wkMatch[1] : null,
    serverDefault: srvMatch ? srvMatch[1] : null,
    wranglerProdVar: wranglerProd?.vars?.BACKEND_APP_VERSION || null,
    wranglerTestingVar: wranglerTest?.vars?.BACKEND_APP_VERSION || null,
    wranglerStagingVar: wranglerStage?.vars?.BACKEND_APP_VERSION || null
  };

  const publicStoragePath = path.join(rootDir, 'public/js/storage.js');
  if (fs.existsSync(publicStoragePath)) {
    const pubStorageText = fs.readFileSync(publicStoragePath, 'utf8');
    const pubFeMatch = pubStorageText.match(/FRONTEND_APP_VERSION\s*=\s*'([^']+)'/);
    versions.publicStorage = pubFeMatch ? pubFeMatch[1] : null;
  } else {
    versions.publicStorage = null;
  }

  const expected = versions.frontendStorage;
  const mismatches = [];

  // Label versi frontend/backend wajib sama dengan "v" + versi package.json,
  // agar header X-TW-Backend-Version tidak tertinggal dari rilis aplikasi.
  const packageJsonPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(packageJsonPath)) {
    const pkgVersion = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')).version;
    versions.packageJson = pkgVersion ? `v${pkgVersion}` : null;
  }

  if (!expected) {
    mismatches.push('FRONTEND_APP_VERSION tidak ditemukan di js/storage.js');
  } else {
    for (const [key, val] of Object.entries(versions)) {
      if (val !== expected) {
        mismatches.push(`${key} (${val || 'MISSING'}) != frontendStorage (${expected})`);
      }
    }
  }

  return {
    ok: mismatches.length === 0,
    expectedVersion: expected,
    versions,
    mismatches
  };
}

export function buildPublicAssets({ rootDir = REPO_ROOT, publicDir = path.join(rootDir, 'public') } = {}) {
  const allowSet = new Set(PUBLIC_ASSET_ALLOWLIST);
  fs.mkdirSync(publicDir, { recursive: true });
  removeUnexpectedPublicEntries(publicDir, allowSet);

  const builtFiles = [];
  for (const rel of PUBLIC_ASSET_ALLOWLIST) {
    const src = path.join(rootDir, rel);
    if (!fs.existsSync(src)) {
      throw new Error(`Aset sumber wajib tidak ditemukan: ${rel}`);
    }
    const dst = path.join(publicDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const buf = fs.readFileSync(src);
    fs.writeFileSync(dst, buf);
    builtFiles.push({
      path: rel,
      bytes: buf.byteLength,
      sha256: sha256Buffer(buf)
    });
  }

  return {
    ok: true,
    publicDir,
    count: builtFiles.length,
    files: builtFiles
  };
}

export function verifyPublicAssetsAndConfigs({ rootDir = REPO_ROOT, publicDir = path.join(rootDir, 'public') } = {}) {
  const errors = [];
  const allowSet = new Set(PUBLIC_ASSET_ALLOWLIST);

  if (!fs.existsSync(publicDir)) {
    errors.push(`Direktori publik tidak ditemukan: ${publicDir}`);
  } else {
    const actualFiles = walkFiles(publicDir);
    for (const rel of actualFiles) {
      const normalized = rel.toLowerCase();
      if (!allowSet.has(rel) || FORBIDDEN_ROOT_PREFIXES.some((p) => normalized.startsWith(p))) {
        errors.push(`Berkas non-allowlist atau sensitif ditemukan dalam public/: ${rel}`);
      }
    }

    for (const rel of PUBLIC_ASSET_ALLOWLIST) {
      const src = path.join(rootDir, rel);
      const dst = path.join(publicDir, rel);
      if (!fs.existsSync(src)) {
        errors.push(`Berkas sumber hilang: ${rel}`);
        continue;
      }
      if (!fs.existsSync(dst)) {
        errors.push(`Berkas publik hilang: public/${rel}`);
        continue;
      }
      const srcBuf = fs.readFileSync(src);
      const dstBuf = fs.readFileSync(dst);
      if (!srcBuf.equals(dstBuf)) {
        errors.push(`public/${rel} tidak sinkron dengan berkas sumber ${rel}`);
      }
    }
  }

  const versionReport = readVersionAlignment(rootDir);
  if (!versionReport.ok) {
    errors.push(...versionReport.mismatches.map((m) => `Version mismatch: ${m}`));
  }

  // Validasi konfigurasi Wrangler production & testing
  const prodCfgPath = path.join(rootDir, 'wrangler.jsonc');
  const testCfgPath = path.join(rootDir, 'wrangler.testing.jsonc');
  if (!fs.existsSync(prodCfgPath)) {
    errors.push('wrangler.jsonc tidak ditemukan.');
  } else {
    const prodCfg = parseJsonc(prodCfgPath);
    if (prodCfg?.assets?.directory !== './public') {
      errors.push(`wrangler.jsonc assets.directory wajib "./public" (saat ini: ${prodCfg?.assets?.directory || 'UNSET'})`);
    }
    if (prodCfg?.assets?.run_worker_first !== true) {
      errors.push('wrangler.jsonc assets.run_worker_first wajib true');
    }
    if (prodCfg?.vars?.MCP_OAUTH_DIAGNOSTICS !== '0') {
      errors.push('wrangler.jsonc vars.MCP_OAUTH_DIAGNOSTICS wajib "0"');
    }
  }

  if (!fs.existsSync(testCfgPath)) {
    errors.push('wrangler.testing.jsonc tidak ditemukan.');
  } else {
    const testCfg = parseJsonc(testCfgPath);
    if (testCfg?.assets?.directory !== './public') {
      errors.push(`wrangler.testing.jsonc assets.directory wajib "./public" (saat ini: ${testCfg?.assets?.directory || 'UNSET'})`);
    }
    if (testCfg?.assets?.binding !== 'ASSETS') {
      errors.push('wrangler.testing.jsonc assets.binding wajib "ASSETS"');
    }
    if (testCfg?.assets?.run_worker_first !== true) {
      errors.push('wrangler.testing.jsonc assets.run_worker_first wajib true');
    }
    if (testCfg?.vars?.MCP_OAUTH_DIAGNOSTICS !== '0') {
      errors.push('wrangler.testing.jsonc vars.MCP_OAUTH_DIAGNOSTICS wajib "0"');
    }
    for (const flagKey of ['AI_LIVE_OPENROUTER', 'AI_LIVE_OPENAI', 'AI_LIVE_ANTHROPIC', 'AI_LIVE_GEMINI']) {
      if (testCfg?.vars?.[flagKey] !== 'false') {
        errors.push(`wrangler.testing.jsonc vars.${flagKey} wajib "false"`);
      }
    }
    const aiControlBinding = Array.isArray(testCfg?.d1_databases)
      ? testCfg.d1_databases.find((d) => d && d.binding === 'AI_CONTROL_DB')
      : null;
    if (!aiControlBinding || aiControlBinding.migrations_dir !== 'migrations/ai-control') {
      errors.push('wrangler.testing.jsonc wajib mengonfigurasi AI_CONTROL_DB dengan migrations_dir "migrations/ai-control"');
    }
    const rawTestText = fs.readFileSync(testCfgPath, 'utf8');
    if (rawTestText.includes('e8268c28-0281-414a-bdaa-c046e49364f5') || rawTestText.includes('919b8407f0ca454c9aeede3d3527a4c6')) {
      errors.push('wrangler.testing.jsonc dilarang mereferensikan ID production AUTH_DB atau TW_KV');
    }
    if (testCfg?.routes && Array.isArray(testCfg.routes) && testCfg.routes.length > 0) {
      errors.push('wrangler.testing.jsonc tidak boleh memasang routes domain produksi');
    }
  }

  const stageCfgPath = path.join(rootDir, 'wrangler.staging.jsonc');
  if (!fs.existsSync(stageCfgPath)) {
    errors.push('wrangler.staging.jsonc tidak ditemukan.');
  } else {
    const stageCfg = parseJsonc(stageCfgPath);
    if (stageCfg?.name !== 'the-world-studio-staging') {
      errors.push(`wrangler.staging.jsonc name wajib "the-world-studio-staging" (saat ini: ${stageCfg?.name || 'UNSET'})`);
    }
    if (stageCfg?.workers_dev !== false) {
      errors.push('wrangler.staging.jsonc workers_dev wajib false');
    }
    if (stageCfg?.assets?.directory !== './public' || stageCfg?.assets?.binding !== 'ASSETS' || stageCfg?.assets?.run_worker_first !== true) {
      errors.push('wrangler.staging.jsonc wajib mengonfigurasi assets ./public dengan binding ASSETS dan run_worker_first: true');
    }
    if (stageCfg?.vars?.ENVIRONMENT !== 'staging' || stageCfg?.vars?.SYNTHETIC_ONLY !== 'true') {
      errors.push('wrangler.staging.jsonc wajib menyertakan ENVIRONMENT="staging" dan SYNTHETIC_ONLY="true"');
    }
    if (stageCfg?.vars?.PIN_AUTH_DISABLED !== 'true') {
      errors.push('wrangler.staging.jsonc wajib menyertakan PIN_AUTH_DISABLED="true"');
    }
    if (stageCfg?.vars?.CF_ACCESS_ENABLED !== 'true') {
      errors.push('wrangler.staging.jsonc wajib menyertakan CF_ACCESS_ENABLED="true"');
    }
    if (stageCfg?.vars?.MCP_OAUTH_DIAGNOSTICS !== '0') {
      errors.push('wrangler.staging.jsonc vars.MCP_OAUTH_DIAGNOSTICS wajib "0"');
    }
    for (const flagKey of ['AI_LIVE_OPENROUTER', 'AI_LIVE_OPENAI', 'AI_LIVE_ANTHROPIC', 'AI_LIVE_GEMINI']) {
      if (stageCfg?.vars?.[flagKey] !== 'false') {
        errors.push(`wrangler.staging.jsonc vars.${flagKey} wajib "false"`);
      }
    }
    const authDb = Array.isArray(stageCfg?.d1_databases) ? stageCfg.d1_databases.find((d) => d && d.binding === 'AUTH_DB') : null;
    const ctrlDb = Array.isArray(stageCfg?.d1_databases) ? stageCfg.d1_databases.find((d) => d && d.binding === 'AI_CONTROL_DB') : null;
    if (!authDb || authDb.database_name !== 'the-world-auth-staging') {
      errors.push('wrangler.staging.jsonc wajib mendefinisikan D1 AUTH_DB bernama "the-world-auth-staging"');
    }
    if (!ctrlDb || ctrlDb.database_name !== 'the-world-ai-control-staging' || ctrlDb.migrations_dir !== 'migrations/ai-control') {
      errors.push('wrangler.staging.jsonc wajib mendefinisikan D1 AI_CONTROL_DB bernama "the-world-ai-control-staging"');
    }
    const rawStageText = fs.readFileSync(stageCfgPath, 'utf8');
    if (rawStageText.includes('e8268c28-0281-414a-bdaa-c046e49364f5') || rawStageText.includes('919b8407f0ca454c9aeede3d3527a4c6')) {
      errors.push('wrangler.staging.jsonc dilarang mereferensikan ID resource production');
    }
    if (stageCfg?.routes && Array.isArray(stageCfg.routes) && stageCfg.routes.length > 0) {
      errors.push('wrangler.staging.jsonc tidak boleh memasang routes domain produksi');
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    versionReport
  };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const verifyOnly = process.argv.includes('--verify');
  if (!verifyOnly) {
    const built = buildPublicAssets();
    console.log(`[build-public] ${built.count} aset publik disalin ke ${built.publicDir}`);
  }
  const verified = verifyPublicAssetsAndConfigs();
  if (!verified.ok) {
    console.error('[verify-public] GAGAL:');
    for (const err of verified.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`[verify-public] OK (versi=${verified.versionReport.expectedVersion}, allowlist=${PUBLIC_ASSET_ALLOWLIST.length} berkas)`);
}
