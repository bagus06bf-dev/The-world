import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { IntelligenceError } from '../worker/agent-profiles.js';

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const encode = JSON.stringify;
const decode = JSON.parse;
const migration = readFileSync(new URL('../migrations/intelligence/0001_workflow.sql', import.meta.url), 'utf8');
const readJson = (row, field) => row ? { ...row, [field]: decode(row[field]) } : null;

const CLAIM_STATES = ['PLANNING', 'CONTEXT_VALIDATION', 'REVIEWING', 'QUALITY_GATE'];
const INTERRUPTIONS = ['PAUSED', 'CANCEL_REQUESTED', 'CANCELLED', 'BLOCKED', 'FAILED', 'RECOVERY_REQUIRED'];
const ACTIVE_RESULTS = ['READY', 'REVISING', 'HUMAN_DECISION_REQUIRED', 'AWAITING_HUMAN_APPROVAL', ...INTERRUPTIONS];
const transitions = {
  RECEIVED: ['READY', ...CLAIM_STATES, ...INTERRUPTIONS],
  READY: [...CLAIM_STATES, ...ACTIVE_RESULTS],
  PLANNING: ACTIVE_RESULTS,
  CONTEXT_VALIDATION: ['EXECUTING', ...ACTIVE_RESULTS],
  EXECUTING: ACTIVE_RESULTS,
  REVIEWING: ACTIVE_RESULTS,
  REVISING: [...CLAIM_STATES, ...ACTIVE_RESULTS],
  QUALITY_GATE: [...ACTIVE_RESULTS],
  AWAITING_HUMAN_APPROVAL: ['REVISING', 'APPROVED', 'COMPLETED', 'CANCELLED'],
  APPROVED: ['COMPLETED'],
  PAUSED: ACTIVE_RESULTS,
  CANCEL_REQUESTED: ['CANCELLED', 'RECOVERY_REQUIRED']
};

export function assertWorkflowTransition(from, to) {
  if (from !== to && !transitions[from]?.includes(to)) {
    throw new IntelligenceError('INVALID_WORKFLOW_TRANSITION', 'Transisi tidak diizinkan dari ' + from + ' ke ' + to + '.', 409);
  }
}

export function openIntelligenceStore(path, { fault = () => {} } = {}) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL');
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  try {
    tx(() => {
      const version = one('PRAGMA user_version').user_version;
      if (version === 0) db.exec(migration + '\nPRAGMA user_version=1');
      if (version > 1) throw new Error('Unsupported intelligence database schema');
    });
  } catch (error) {
    db.close();
    throw error;
  }

  function workflow(id, project, actor) {
    const row = readJson(one('SELECT * FROM workflow WHERE id=? AND project=? AND actor=?', id, project, actor), 'data');
    if (!row) throw new IntelligenceError('WORKFLOW_NOT_FOUND', 'Workflow tidak ditemukan untuk proyek dan sesi ini.', 404);
    return row;
  }

  function artifact(id, workflowId) {
    if (!id) return null;
    const row = one('SELECT * FROM artifact WHERE id=? AND workflow_id=?', id, workflowId);
    if (!row || sha256(row.payload) !== row.hash) {
      throw new IntelligenceError('ARTIFACT_INTEGRITY_FAILED', 'Konten artifact hilang atau checksum berubah.', 409);
    }
    return readJson(row, 'payload');
  }

  const manuscriptTypes = ['MANUSCRIPT_DRAFT', 'REVISED_MANUSCRIPT', 'APPROVED_MANUSCRIPT'];
  function addArtifact(row, taskId, { kind, value, parentId = null, inputs = [], scope = 'SHARED_PROJECT', lifecycle = 'PROPOSED' }) {
    const lineage = parentId ? artifact(parentId, row.id) : null;
    if (lineage && lineage.kind !== kind && !(manuscriptTypes.includes(kind) && manuscriptTypes.includes(lineage.kind))) {
      throw new IntelligenceError('ARTIFACT_LINEAGE_INVALID', 'Tipe versi artifact tidak sesuai.');
    }
    for (const input of inputs) artifact(input, row.id);
    const payload = encode({
      ...value, projectId: row.project, workflowId: row.id, taskId,
      sourceSnapshot: { id: row.snapshot_id, revision: row.snapshot_revision }, executionMode: 'SIMULATION'
    });
    const version = manuscriptTypes.includes(kind) ? one(`SELECT coalesce(max(version),0)+1 AS next FROM artifact
      WHERE workflow_id=? AND kind IN ('MANUSCRIPT_DRAFT','REVISED_MANUSCRIPT','APPROVED_MANUSCRIPT')`, row.id).next :
      one('SELECT coalesce(max(version),0)+1 AS next FROM artifact WHERE workflow_id=? AND kind=?', row.id, kind).next;
    const id = randomUUID();
    run('INSERT INTO artifact VALUES (?,?,?,?,?,?,?,?,?,?)', id, row.id, taskId, kind,
      version, parentId, payload, sha256(payload), scope, lifecycle);
    for (const input of new Set(inputs)) run('INSERT INTO artifact_dependency VALUES (?,?)', id, input);
    fault('AFTER_ARTIFACT_WRITE');
    return artifact(id, row.id);
  }

  function checkpointBody(row) {
    return {
      workflowId: row.id, projectId: row.project, state: row.state, version: row.version, revision: row.revision,
      snapshot: [row.snapshot_id, row.snapshot_revision], policy: row.policy, metadataHash: sha256(encode(row.data)),
      tasks: all('SELECT id,state,round,contract FROM task WHERE workflow_id=? ORDER BY ordinal', row.id),
      artifacts: all('SELECT id,version,hash,parent_id FROM artifact WHERE workflow_id=? ORDER BY rowid', row.id),
      findings: all('SELECT id,status,data FROM finding WHERE workflow_id=? ORDER BY rowid', row.id),
      ledger: all('SELECT a.* FROM attempt a JOIN task t ON t.id=a.task_id WHERE t.workflow_id=? ORDER BY t.ordinal,a.number', row.id)
    };
  }

  function checkpoint(row) {
    const payload = encode(checkpointBody(row));
    run('INSERT INTO checkpoint VALUES (?,?,?,?)', row.id, row.version, payload, sha256(payload));
  }

  function verifyCheckpoint(row) {
    const data = one('SELECT * FROM checkpoint WHERE workflow_id=? ORDER BY version DESC LIMIT 1', row.id);
    const projected = encode(checkpointBody(row));
    const savedSnapshot = one('SELECT content,hash FROM snapshot WHERE project=? AND id=? AND revision=?', row.project, row.snapshot_id, row.snapshot_revision);
    if (!data || data.version !== row.version || data.hash !== sha256(data.payload) || data.payload !== projected ||
      !savedSnapshot || sha256(savedSnapshot.content) !== savedSnapshot.hash) {
      throw new IntelligenceError('CHECKPOINT_INTEGRITY_FAILED', 'Checkpoint atau metadata workflow tidak konsisten.', 409);
    }
    for (const { id } of decode(data.payload).artifacts) artifact(id, row.id);
  }

  function save(row, status, data = row.data, revision = row.revision) {
    assertWorkflowTransition(row.state, status);
    fault('BEFORE_WORKFLOW_COMMIT');
    const result = run('UPDATE workflow SET state=?,version=version+1,revision=?,data=? WHERE id=? AND version=?',
      status, revision, encode(data), row.id, row.version);
    if (result.changes !== 1) throw new IntelligenceError('WORKFLOW_VERSION_CONFLICT', 'Versi workflow berubah.', 409);
    const next = workflow(row.id, row.project, row.actor);
    checkpoint(next);
    return next;
  }

  function registerSnapshot(snapshot) {
    const { id, revision, projectId, sources } = snapshot;
    const payload = encode(snapshot);
    run('INSERT OR IGNORE INTO snapshot VALUES (?,?,?,?,?)', projectId, id, revision, payload, sha256(payload));
    const existing = one('SELECT content,hash FROM snapshot WHERE project=? AND id=? AND revision=?', projectId, id, revision);
    if (existing.hash !== sha256(existing.content) || existing.hash !== sha256(payload)) {
      throw new IntelligenceError('SNAPSHOT_INTEGRITY_FAILED', 'Snapshot persisten tidak cocok dengan registry.');
    }
    for (const source of sources) run('INSERT OR IGNORE INTO snapshot_source VALUES (?,?,?,?,?,?)',
      projectId, id, revision, source.sourceId, source.version, source.digest);
    for (const source of sources) {
      const metadata = one('SELECT version,hash FROM snapshot_source WHERE project=? AND snapshot_id=? AND snapshot_revision=? AND id=?',
        projectId, id, revision, source.sourceId);
      if (metadata.version !== source.version || metadata.hash !== source.digest) {
        throw new IntelligenceError('SNAPSHOT_SOURCE_INTEGRITY_FAILED', 'Provenance sumber persisten berbeda.');
      }
    }
  }

  function addTasks(row, contracts) {
    let ordinal = one('SELECT coalesce(max(ordinal),0) AS n FROM task WHERE workflow_id=?', row.id).n;
    let prior = one("SELECT id FROM task WHERE workflow_id=? AND state<>'SKIPPED' ORDER BY ordinal DESC LIMIT 1", row.id)?.id ?? null;
    for (const contract of contracts) {
      const id = randomUUID();
      run('INSERT INTO task VALUES (?,?,?,?,?,?,?,?)', id, row.id, ++ordinal, contract.code, contract.agent,
        'PENDING', row.revision, encode({ ...contract, parentTask: prior, dependencies: prior ? [prior] : [],
          id, workflowId: row.id, contextPackageRef: null, inputArtifactRefs: [], snapshot: row.snapshot_id,
          revisionRound: row.revision, attemptNumber: 0, budgetReservationRef: null, checkpointRef: row.version, executionMode: 'SIMULATION' }));
      prior = id;
    }
  }

  function event(row, type, { taskId = null, sender = 'RUNTIME', recipient = 'OWNER', sensitivity = 'OWNER_ONLY',
    artifactRef = null, code = null } = {}) {
    const previous = one('SELECT sequence,payload FROM event WHERE workflow_id=? ORDER BY sequence DESC LIMIT 1', row.id);
    const sequence = (previous?.sequence ?? 0) + 1;
    const record = { id: randomUUID(), projectId: row.project, workflowId: row.id, taskId, sender, recipient, sequence,
      correlationId: row.id, causationId: previous ? decode(previous.payload).id : null,
      snapshotRef: { id: row.snapshot_id, revision: row.snapshot_revision }, artifactRef, sensitivity,
      idempotencyRef: row.id + ':' + sequence, code, at: new Date().toISOString() };
    run('INSERT INTO event VALUES (?,?,?,?)', row.id, sequence, type, encode(record));
  }

  return { close: () => db.close(), tx, all, one, run, workflow, addArtifact, artifact, save, checkpoint,
    verifyCheckpoint, registerSnapshot, addTasks, event, fault };
}
