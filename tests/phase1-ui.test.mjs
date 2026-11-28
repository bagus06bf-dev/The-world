import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const TWParser = require('../js/parser.js');
const TWStudioMeta = require('../js/studio-meta.js');

test('normalizeTheme maps legacy and next-gen 3 themes accurately', () => {
  assert.equal(TWStudioMeta.normalizeTheme('dark'), 'cyber-hud');
  assert.equal(TWStudioMeta.normalizeTheme('cyber-hud'), 'cyber-hud');
  assert.equal(TWStudioMeta.normalizeTheme('dark-focus'), 'dark-focus');
  assert.equal(TWStudioMeta.normalizeTheme('light'), 'light-paper');
  assert.equal(TWStudioMeta.normalizeTheme('light-paper'), 'light-paper');
  assert.equal(TWStudioMeta.normalizeTheme('unknown'), 'cyber-hud');
});

test('extractCanonVersion detects versions dynamically without hardcoding v1.18', () => {
  const v119Doc = TWParser.parse('# THE WORLD — FINAL MASTER STORY BIBLE\n\n## Edisi Konsolidasi 1.19 · KANON AKTIF\n\nPembaruan TW-DEV-003 pada V1 dan V4.\n\n# Volume 1 — Fondasi\n');
  const meta119 = TWStudioMeta.extractCanonVersion(v119Doc);
  assert.equal(meta119.isAvailable, true);
  assert.equal(meta119.version, 'v1.19');
  assert.equal(meta119.checkpointCode, 'TW-DEV-003');

  const realMd = fs.readFileSync(new URL('../data/bible.md', import.meta.url), 'utf8');
  const realDoc = TWParser.parse(realMd);
  const metaReal = TWStudioMeta.extractCanonVersion(realDoc);
  assert.equal(metaReal.isAvailable, true);
  assert.equal(metaReal.version, 'v1.18');
  assert.equal(metaReal.checkpointCode, 'TW-AUD-100');

  const emptyMeta = TWStudioMeta.extractCanonVersion(null);
  assert.equal(emptyMeta.isAvailable, false);
  assert.equal(emptyMeta.label, 'Belum Tersedia');
});

test('computeRadialArcPositions places 5 items on inward 180-degree arc inside 320-430px viewports', () => {
  const viewports = [
    { w: 320, h: 568 },
    { w: 360, h: 740 },
    { w: 390, h: 844 },
    { w: 430, h: 932 }
  ];

  for (const side of ['right', 'left']) {
    for (const vp of viewports) {
      const geo = TWStudioMeta.computeRadialArcPositions({
        count: 5,
        side,
        viewportWidth: vp.w,
        viewportHeight: vp.h,
        reducedMotion: false
      });

      assert.equal(geo.items.length, 5);
      assert.equal(geo.items[0].delayMs, 0);
      assert.ok(geo.items[4].delayMs > geo.items[0].delayMs);

      for (const item of geo.items) {
        if (side === 'right') {
          assert.ok(item.dx <= 0, `right dock item ${item.index} must fan inward (dx=${item.dx})`);
        } else {
          assert.ok(item.dx >= 0, `left dock item ${item.index} must fan inward (dx=${item.dx})`);
        }
        assert.ok(item.absX >= 20 && item.absX <= vp.w - 20, `item absX=${item.absX} inside viewport ${vp.w}`);
        assert.ok(item.absY >= 60 && item.absY <= vp.h - 20, `item absY=${item.absY} inside viewport ${vp.h}`);
      }
    }
  }

  const reduced = TWStudioMeta.computeRadialArcPositions({
    count: 5,
    side: 'right',
    viewportWidth: 390,
    viewportHeight: 844,
    reducedMotion: true
  });
  for (const item of reduced.items) {
    assert.equal(item.delayMs, 0);
  }
});

test('buildDashboardTelemetry accurately separates actual canon stats, sync status, MCP, and NOT CONFIGURED AI', () => {
  const realMd = fs.readFileSync(new URL('../data/bible.md', import.meta.url), 'utf8');
  const realDoc = TWParser.parse(realMd);
  const telemetry = TWStudioMeta.buildDashboardTelemetry(
    realDoc,
    { lastChapter: 'N001', recentChapters: ['N001'], chapterMeta: {} },
    { mode: 'disk', appVersion: '1.20.0', mcpEnabled: false, mcpToolsCount: 10, aiProviderStatus: 'NOT_CONFIGURED' }
  );

  assert.equal(telemetry.appVersion, '1.20.0');
  assert.equal(telemetry.canon.version, 'v1.18');
  assert.equal(telemetry.stats.cards, 550);
  assert.equal(telemetry.stats.volumes, 10);
  assert.equal(telemetry.audit.totalIssues, 24);
  assert.equal(telemetry.sync.state, 'unsynced');
  assert.equal(telemetry.mcp.state, 'standby');
  assert.equal(telemetry.aiProvider.badge, 'NOT CONFIGURED');
  assert.equal(telemetry.aiProvider.state, 'not_configured');
});

test('Phase 1 Refinement: radial radius scales dynamically with viewport and labels stay unclipped & non-overlapping', () => {
  const small = TWStudioMeta.computeRadialArcPositions({ count: 5, side: 'right', viewportWidth: 320, viewportHeight: 568 });
  const medium = TWStudioMeta.computeRadialArcPositions({ count: 5, side: 'right', viewportWidth: 390, viewportHeight: 844 });
  const large = TWStudioMeta.computeRadialArcPositions({ count: 5, side: 'right', viewportWidth: 430, viewportHeight: 932 });

  assert.ok(small.radius <= medium.radius, `small radius (${small.radius}) <= medium (${medium.radius})`);
  assert.ok(medium.radius <= large.radius, `medium radius (${medium.radius}) <= large (${large.radius})`);

  for (const geo of [small, medium, large]) {
    for (let i = 0; i < geo.items.length; i++) {
      assert.ok(geo.items[i].maxLabelWidth >= 92, 'label must have readable minimum width');
      if (i > 0) {
        const dy = Math.abs(geo.items[i].absY - geo.items[i - 1].absY);
        assert.ok(dy >= 24, `adjacent radial labels must not vertically overlap (dy=${dy})`);
      }
    }
  }

  const prefsDefault = TWStudioMeta.normalizeUiPrefs({});
  assert.equal(prefsDefault.hideRadialInZen, true);
  assert.equal(prefsDefault.lineHeight, 1.85);

  const prefsCustom = TWStudioMeta.normalizeUiPrefs({ hideRadialInZen: false, lineHeight: 2.05 });
  assert.equal(prefsCustom.hideRadialInZen, false);
  assert.equal(prefsCustom.lineHeight, 2.05);
});


test('Reading a cloud snapshot is independent of author approval and master synchronization', () => {
  const doc = TWParser.parse('# Preview\n\n## Edisi Konsolidasi 1.18\n\n# Volume 1 — Contoh\n');
  const dashboard = TWStudioMeta.buildDashboardTelemetry(doc, {}, { mode: 'cloud', updatedAt: '2026-11-28' });
  assert.equal(dashboard.sync.state, 'unverified');
  assert.match(dashboard.sync.label, /v1\.18/);
  const disk = TWStudioMeta.buildDashboardTelemetry(doc, {}, { mode: 'cloud', storageBackend: 'disk' });
  assert.match(disk.sync.label, /Disk Lokal/);
});
