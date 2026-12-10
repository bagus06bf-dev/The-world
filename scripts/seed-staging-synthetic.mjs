/*
 * THE WORLD STUDIO — Phase 5C-R2: Synthetic Canon & Manuscript Seeder for Staging Only
 * DILARANG keras membaca data/bible.md, data/chapters, atau KV/D1 production.
 * Menghasilkan kanon sintetis terisolasi yang 100% kompatibel dengan TWParser dan
 * Canon Knowledge Engine (non-blocked), serta memakai field `content` baku pada bab N001.
 */

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { SYNTHETIC_STAGING_MARKER, STAGING_SYNTHETIC_BIBLE_MD, STAGING_SYNTHETIC_CHAPTER_N001,
  STAGING_SYNTHETIC_WORKSPACE } from '../worker/staging-fixtures.js';
export { SYNTHETIC_STAGING_MARKER, STAGING_SYNTHETIC_BIBLE_MD, STAGING_SYNTHETIC_CHAPTER_N001 };

export const PRODUCTION_LEAK_SIGNATURE_RE = /(?:228\.?938|\b550\s+bab\b|\bHUKUM RECALL\b|\bTW-AUD-\d+\b|e8268c28-0281-414a-bdaa-c046e49364f5|919b8407f0ca454c9aeede3d3527a4c6)/i;

export function assertStagingPayloadSynthetic(payload) {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload || {});
  if (PRODUCTION_LEAK_SIGNATURE_RE.test(serialized)) {
    throw new Error('SECURITY_BLOCK: Payload staging dilarang memuat ID resource atau penanda kanon production.');
  }
  if (!serialized.includes(SYNTHETIC_STAGING_MARKER)) {
    throw new Error('SECURITY_BLOCK: Payload staging wajib memuat penanda sintetis eksplisit.');
  }
  return true;
}

export function buildStagingSyntheticBundle() {
  const payload = {
    syntheticOnly: true,
    productionDataCopied: false,
    syntheticMarker: SYNTHETIC_STAGING_MARKER,
    bibleKey: 'bible:main',
    bibleMarkdown: STAGING_SYNTHETIC_BIBLE_MD,
    workspace: STAGING_SYNTHETIC_WORKSPACE,
    chapters: {
      'chapter:N001': STAGING_SYNTHETIC_CHAPTER_N001
    }
  };
  assertStagingPayloadSynthetic(payload);
  return payload;
}

const isCli = process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url);
if (isCli) {
  const outIdx = process.argv.indexOf('--out');
  const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : null;
  const bundle = buildStagingSyntheticBundle();
  if (outPath) {
    fs.writeFileSync(outPath, JSON.stringify(bundle, null, 2));
    console.log(`[staging-seed] Synthetic staging payload ditulis ke ${outPath} (${bundle.bibleMarkdown.length} chars, productionDataCopied=false)`);
  } else {
    console.log(JSON.stringify({
      ok: true,
      syntheticOnly: true,
      productionDataCopied: false,
      bibleChars: bundle.bibleMarkdown.length,
      chapterIds: Object.keys(bundle.chapters)
    }, null, 2));
  }
}
