CREATE TABLE snapshot (
  project TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL,
  content TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(project,id,revision)
) STRICT;
CREATE TABLE snapshot_source (
  project TEXT NOT NULL, snapshot_id TEXT NOT NULL, snapshot_revision INTEGER NOT NULL, id TEXT NOT NULL, version TEXT NOT NULL, hash TEXT NOT NULL,
  PRIMARY KEY(project,snapshot_id,snapshot_revision,id),
  FOREIGN KEY(project,snapshot_id,snapshot_revision) REFERENCES snapshot(project,id,revision)
) STRICT;
CREATE TABLE workflow (
  id TEXT PRIMARY KEY, project TEXT NOT NULL, actor TEXT NOT NULL, request_key TEXT NOT NULL,
  state TEXT NOT NULL, version INTEGER NOT NULL, revision INTEGER NOT NULL CHECK(revision BETWEEN 0 AND 2),
  snapshot_id TEXT NOT NULL, snapshot_revision INTEGER NOT NULL, policy TEXT NOT NULL, data TEXT NOT NULL,
  UNIQUE(project,actor,request_key),
  FOREIGN KEY(project,snapshot_id,snapshot_revision) REFERENCES snapshot(project,id,revision)
) STRICT;
CREATE TABLE task (
  id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES workflow(id), ordinal INTEGER NOT NULL,
  code TEXT NOT NULL, agent TEXT NOT NULL, state TEXT NOT NULL, round INTEGER NOT NULL, contract TEXT NOT NULL,
  UNIQUE(workflow_id,ordinal)
) STRICT;
CREATE TABLE attempt (
  task_id TEXT NOT NULL REFERENCES task(id), number INTEGER NOT NULL, state TEXT NOT NULL,
  dispatch_id TEXT NOT NULL UNIQUE, reservation_ref TEXT, worker_pid INTEGER NOT NULL, started_at INTEGER NOT NULL, latency_ms INTEGER, actual_usd REAL NOT NULL CHECK(actual_usd = 0),
  PRIMARY KEY(task_id,number)
) STRICT;
CREATE TABLE artifact (
  id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES workflow(id), task_id TEXT REFERENCES task(id),
  kind TEXT NOT NULL, version INTEGER NOT NULL, parent_id TEXT REFERENCES artifact(id),
  payload TEXT NOT NULL, hash TEXT NOT NULL, sensitivity TEXT NOT NULL, lifecycle TEXT NOT NULL,
  UNIQUE(workflow_id,kind,version)
) STRICT;
CREATE TABLE artifact_dependency (
  artifact_id TEXT NOT NULL REFERENCES artifact(id), input_id TEXT NOT NULL REFERENCES artifact(id),
  PRIMARY KEY(artifact_id,input_id)
) STRICT;
CREATE TABLE event (
  workflow_id TEXT NOT NULL REFERENCES workflow(id), sequence INTEGER NOT NULL,
  type TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(workflow_id,sequence)
) STRICT;
CREATE TABLE finding (
  id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES workflow(id), fingerprint TEXT NOT NULL,
  status TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(workflow_id,fingerprint)
) STRICT;
CREATE TABLE finding_verification (
  finding_id TEXT NOT NULL REFERENCES finding(id), task_id TEXT NOT NULL REFERENCES task(id),
  artifact_id TEXT NOT NULL REFERENCES artifact(id), verdict TEXT NOT NULL, PRIMARY KEY(finding_id,task_id)
) STRICT;
CREATE TABLE checkpoint (
  workflow_id TEXT NOT NULL REFERENCES workflow(id), version INTEGER NOT NULL,
  payload TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(workflow_id,version)
) STRICT;
CREATE TABLE owner_decision (
  workflow_id TEXT PRIMARY KEY REFERENCES workflow(id), artifact_id TEXT NOT NULL REFERENCES artifact(id),
  gate_id TEXT NOT NULL REFERENCES artifact(id), record_id TEXT NOT NULL REFERENCES artifact(id), data TEXT NOT NULL
) STRICT;
CREATE TABLE narrative_state (
  project TEXT NOT NULL, chapter TEXT NOT NULL, version INTEGER NOT NULL, workflow_id TEXT NOT NULL UNIQUE REFERENCES owner_decision(workflow_id),
  manuscript_id TEXT NOT NULL REFERENCES artifact(id), delta_id TEXT NOT NULL REFERENCES artifact(id),
  PRIMARY KEY(project,chapter,version)
) STRICT;
