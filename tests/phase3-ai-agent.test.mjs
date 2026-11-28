import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const TWAiAgentSim = require('../js/ai-agent-sim.js');

const SAMPLE_CTX = {
  chapterId: 'N001',
  chapter: {
    title: 'Kehidupan yang Pernah Dijalani',
    timelineNote: '2 Juli 2026; pesisir Lampung',
    content: 'Sehubungan dengan hal tersebut, ia menatap dengan tatapan dingin di tengah keheningan yang mencekam.',
    handoverNote: ''
  },
  card: {
    id: 'N001',
    title: 'Kehidupan yang Pernah Dijalani',
    target: { min: 3000, max: 4000 },
    fields: {
      waktu: '2 Juli 2026',
      tempat: 'Pesisir Lampung',
      fokus: 'Penutup kehidupan pertama sebelum titik balik.'
    }
  },
  meta: { status: 'draf', gates: { k1: true, k2: false, k3: true, k4: false, k5: false } },
  prevHandover: '',
  dictionFindings: [{ code: 'D-11', count: 1 }],
  pinnedRefs: ['v1-d', 'v2-a'],
  gates: [
    { key: 'k1', code: 'V9.K.1' },
    { key: 'k2', code: 'V9.K.2' },
    { key: 'k3', code: 'V9.K.3' },
    { key: 'k4', code: 'V9.K.4' },
    { key: 'k5', code: 'V9.K.5' }
  ]
};

test('AI Agent Sim exposes exactly 5 required roles and explicit simulation notice', () => {
  const roleIds = TWAiAgentSim.ROLES.map((r) => r.id);
  assert.deepEqual(roleIds, ['director', 'guardian', 'author', 'editor', 'auditor']);
  assert.match(TWAiAgentSim.SIMULATION_NOTICE, /SIMULASI/i);
  assert.match(TWAiAgentSim.SIMULATION_NOTICE, /BUKAN AI PRODUKSI/i);
});

test('Editor Agent cleans V9.M diction issues and produces deterministic diff proposal', () => {
  const turn = TWAiAgentSim.simulateAgentTurn({
    roleId: 'editor',
    actionId: 'polish-diction',
    context: SAMPLE_CTX
  });
  assert.equal(turn.isSimulation, true);
  assert.ok(turn.proposal, 'Editor Agent must return a revision proposal when V9.M issues exist');
  assert.equal(turn.proposal.status, 'pending');
  assert.equal(turn.proposal.diff.hasChanges, true);
  assert.ok(!/menatap dengan tatapan/i.test(turn.proposal.afterText));
  assert.ok(!/sehubungan dengan hal tersebut/i.test(turn.proposal.afterText));
});

test('Author Agent and AI Director generate reviewable simulation proposals without mutating input', () => {
  const originalContent = SAMPLE_CTX.chapter.content;

  const authorTurn = TWAiAgentSim.simulateAgentTurn({
    roleId: 'author',
    actionId: 'expand-scene',
    context: SAMPLE_CTX
  });
  assert.equal(authorTurn.isSimulation, true);
  assert.ok(authorTurn.proposal);
  assert.ok(authorTurn.proposal.afterText.length > originalContent.length);
  assert.equal(SAMPLE_CTX.chapter.content, originalContent, 'simulation must never mutate input directly');

  const dirTurn = TWAiAgentSim.simulateAgentTurn({
    roleId: 'director',
    actionId: 'scene-beats',
    context: SAMPLE_CTX
  });
  assert.equal(dirTurn.isSimulation, true);
  assert.ok(dirTurn.proposal);
  assert.ok(dirTurn.proposal.afterText.includes('## Adegan 2'));
});

test('Canon Guardian and Continuity Auditor inspect active chapter context and V9.K gates', () => {
  const guardianTurn = TWAiAgentSim.simulateAgentTurn({
    roleId: 'guardian',
    actionId: 'canon-brief',
    context: SAMPLE_CTX
  });
  assert.equal(guardianTurn.isSimulation, true);
  assert.match(guardianTurn.text, /N001/);
  assert.match(guardianTurn.text, /V9\.K\.3/);

  const auditorTurn = TWAiAgentSim.simulateAgentTurn({
    roleId: 'auditor',
    actionId: 'continuity-audit',
    context: SAMPLE_CTX
  });
  assert.equal(auditorTurn.isSimulation, true);
  assert.match(auditorTurn.text, /2 \/ 5/);
});

test('Mobile Bottom Sheet snap helper transitions across collapsed, half (65%), and expanded', () => {
  assert.deepEqual(TWAiAgentSim.SHEET_SNAPS, ['collapsed', 'half', 'expanded']);
  assert.equal(TWAiAgentSim.nextSheetSnap('collapsed', 'up'), 'half');
  assert.equal(TWAiAgentSim.nextSheetSnap('half', 'up'), 'expanded');
  assert.equal(TWAiAgentSim.nextSheetSnap('expanded', 'up'), 'expanded');
  assert.equal(TWAiAgentSim.nextSheetSnap('expanded', 'down'), 'half');
  assert.equal(TWAiAgentSim.nextSheetSnap('half', 'down'), 'collapsed');
});
