/*
 * THE WORLD STUDIO — Phase 5A Hardening Round 2: Distributed AI Control Store
 * Menyediakan penyimpanan strongly consistent berbasis Cloudflare D1 (binding AI_CONTROL_DB)
 * untuk SEC-01, SEC-02, SEC-09, SEC-10, SEC-11:
 *   - Lifecycle reservasi lengkap: reserved -> dispatched -> pending_reconciliation -> settled / partial_failed / released
 *   - Reservasi yang sudah dikirim ke provider (dispatched) TIDAK pernah dilepas otomatis saat TTL habis, timeout, disconnect, atau restart
 *   - Rekonsiliasi idempotent & pemulihan setelah Worker berhenti mendadak
 *   - Atomic idempotency claim sebelum inference (processing / completed / failed / pending_reconciliation) terikat fingerprint payload
 *   - Akumulasi biaya per tahap tanpa mengabaikan biaya estimasi maupun menghitung ganda (actual_usd + estimated_usd + uncertain_usd)
 *   - Global Emergency Stop lintas instance & Rate limiting lintas instance
 *   - Cache tarif model terverifikasi sisi server
 *
 * Fail-closed: Live inference WAJIB menolak permintaan (503 AI_CONTROL_STORE_UNAVAILABLE)
 * bila AI_CONTROL_DB tidak tersedia atau mengalami kegagalan penyimpanan.
 */

export const DEFAULT_EXPERIMENT_KEY = 'exp_phase5';
export const DEFAULT_RESERVATION_TTL_MS = 90 * 1000;
export const PENDING_RECONCILIATION_IDEM_TTL_MS = 24 * 60 * 60 * 1000;

export const RESERVATION_STATUSES = Object.freeze([
  'reserved',
  'dispatched',
  'pending_reconciliation',
  'settled',
  'partial_failed',
  'released'
]);

export const IDEMPOTENCY_STATUSES = Object.freeze([
  'processing',
  'completed',
  'failed',
  'pending_reconciliation'
]);

export function getBudgetPeriodKeys(nowMs = Date.now(), experimentKey = DEFAULT_EXPERIMENT_KEY) {
  const d = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const cleanExp = String(experimentKey || DEFAULT_EXPERIMENT_KEY).trim().slice(0, 64) || DEFAULT_EXPERIMENT_KEY;
  return {
    dayKey: `${yyyy}-${mm}-${dd}`,
    monthKey: `${yyyy}-${mm}`,
    experimentKey: cleanExp
  };
}

function roundUsd(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Number(Math.max(0, v).toFixed(6));
}

export function redactAuditText(raw, maxLen = 480) {
  const text = String(raw || '')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'Bearer [REDACTED]')
    .replace(/\b(?:sk-[a-zA-Z0-9_-]{6,}|AIza[0-9A-Za-z_-]{8,}|GOCSPX-[0-9A-Za-z_-]{8,})/g, '[REDACTED]')
    .replace(/\b(api[_-]?key|secret|token|authorization)\s*[:=]\s*[^\s,;'"`]+/gi, '$1=[REDACTED]');
  return text.slice(0, Math.max(16, Number(maxLen) || 480));
}

function safeJsonParse(raw, fallback = null) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function makeControlStoreError(message, cause = null) {
  const err = new Error(message || 'Penyimpanan kontrol anggaran AI (AI_CONTROL_DB) tidak tersedia.');
  err.code = 'AI_CONTROL_STORE_UNAVAILABLE';
  if (cause) err.cause = cause;
  return err;
}

export function buildReconciliationFingerprint({
  outcome = 'settled',
  actualUsd = 0,
  estimatedUsd = 0,
  stagesCompleted = 0
} = {}) {
  const cleanOutcome = ['settled', 'partial_failed', 'released'].includes(outcome) ? outcome : 'settled';
  const act = cleanOutcome === 'released' ? 0 : roundUsd(actualUsd);
  const est = cleanOutcome === 'released' ? 0 : roundUsd(estimatedUsd);
  const st = Math.max(0, Math.round(Number(stagesCompleted) || 0));
  return `${cleanOutcome}|act=${act.toFixed(6)}|est=${est.toFixed(6)}|stages=${st}`;
}

// Replay intentionally preserves only typed execution and billing metadata.
export function redactIdempotencyResponsePayload(payload) {
  const result = { fullResultAvailable: false };
  if (typeof payload?.ok === 'boolean') result.ok = payload.ok;
  for (const key of ['paidCallsExecuted', 'totalCostUsd', 'budgetCapUsd']) {
    const value = payload?.[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) result[key] = value;
  }
  return result;
}

function formatReservationRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    actorKey: r.actor_key ?? r.actorKey,
    workflowId: r.workflow_id ?? r.workflowId,
    providerId: r.provider_id ?? r.providerId,
    dayKey: r.day_key ?? r.dayKey,
    monthKey: r.month_key ?? r.monthKey,
    experimentKey: r.experiment_key ?? r.experimentKey,
    reservedUsd: roundUsd(r.reserved_usd ?? r.reservedUsd ?? 0),
    actualUsd: (r.actual_usd ?? r.actualUsd) === null || (r.actual_usd ?? r.actualUsd) === undefined
      ? null
      : roundUsd(r.actual_usd ?? r.actualUsd),
    estimatedUsd: (r.estimated_usd ?? r.estimatedUsd) === null || (r.estimated_usd ?? r.estimatedUsd) === undefined
      ? null
      : roundUsd(r.estimated_usd ?? r.estimatedUsd),
    uncertainUsd: roundUsd(r.uncertain_usd ?? r.uncertainUsd ?? 0),
    lateSettlementUsd: roundUsd(r.late_settlement_usd ?? r.lateSettlementUsd ?? 0),
    isSmokeTest: Boolean(r.is_smoke_test === 1 || r.isSmokeTest === true),
    authorizedModels: typeof r.authorized_models_json === 'string'
      ? safeJsonParse(r.authorized_models_json, null)
      : (Array.isArray(r.authorizedModels) ? r.authorizedModels : null),
    status: r.status,
    stagesCompleted: Number(r.stages_completed ?? r.stagesCompleted ?? 0),
    dispatchCount: Number(r.dispatch_count ?? r.dispatchCount ?? 0),
    lastStageIndex: Number(r.last_stage_index ?? r.lastStageIndex ?? 0),
    stageLedger: typeof r.stage_ledger_json === 'string'
      ? safeJsonParse(r.stage_ledger_json, null)
      : (r.stageLedger || null),
    reconciliationKey: r.reconciliation_key ?? r.reconciliationKey ?? null,
    reconciliationFingerprint: r.reconciliation_fingerprint ?? r.reconciliationFingerprint ?? null,
    resolutionNote: r.resolution_note ?? r.resolutionNote ?? null,
    idempotencyCacheKey: r.idempotency_cache_key ?? r.idempotencyCacheKey ?? null,
    createdAt: Number(r.created_at ?? r.createdAt ?? 0),
    dispatchedAt: (r.dispatched_at ?? r.dispatchedAt) ? Number(r.dispatched_at ?? r.dispatchedAt) : null,
    expiresAt: Number(r.expires_at ?? r.expiresAt ?? 0),
    settledAt: (r.settled_at ?? r.settledAt) ? Number(r.settled_at ?? r.settledAt) : null
  };
}

function conservativePendingHold(r) {
  const resv = roundUsd(r.reservedUsd ?? r.reserved_usd ?? 0);
  const act = roundUsd(r.actualUsd ?? r.actual_usd ?? 0);
  const est = roundUsd(r.estimatedUsd ?? r.estimated_usd ?? 0);
  const unc = roundUsd(r.uncertainUsd ?? r.uncertain_usd ?? 0);
  return roundUsd(Math.max(resv, act + est + unc));
}

/* ---------- 1. Strongly Consistent Cloudflare D1 Store (Production & Multi-Instance) ---------- */

export function createD1AiControlStore(db) {
  if (!db || typeof db.prepare !== 'function') {
    throw makeControlStoreError('Binding D1 AI_CONTROL_DB tidak valid atau belum dikonfigurasi.');
  }

  async function expireStaleReservations(nowMs = Date.now()) {
    const idemPendingUntil = nowMs + PENDING_RECONCILIATION_IDEM_TTL_MS;
    try {
      // SEC-09:
      // 1) Hanya reservasi 'reserved' (BELUM pernah dikirim ke provider) yang boleh dilepas saat TTL habis.
      // 2) Reservasi 'dispatched' (SUDAH dikirim ke provider) yang melewati TTL TIDAK pernah dilepas ke $0;
      //    transisikan ke 'pending_reconciliation' sambil mempertahankan batas reservasi konservatif!
      // 3) Sinkronkan baris ai_idempotency_cache terkait agar status menjadi 'pending_reconciliation'.
      const results = await db.batch([
        db
          .prepare(
            `UPDATE ai_budget_reservations
             SET status = 'released',
                 actual_usd = 0,
                 estimated_usd = 0,
                 uncertain_usd = 0,
                 settled_at = ?,
                 resolution_note = COALESCE(resolution_note, 'expired_before_dispatch')
             WHERE status = 'reserved' AND expires_at <= ?`
          )
          .bind(nowMs, nowMs),
        db
          .prepare(
            `UPDATE ai_budget_reservations
             SET status = 'pending_reconciliation',
                 uncertain_usd = MAX(
                   COALESCE(uncertain_usd, 0),
                   MAX(0, reserved_usd - COALESCE(actual_usd, 0) - COALESCE(estimated_usd, 0))
                 ),
                 resolution_note = COALESCE(resolution_note, 'dispatched_ttl_expired_recovery')
             WHERE status = 'dispatched' AND expires_at <= ?`
          )
          .bind(nowMs),
        db
          .prepare(
            `UPDATE ai_idempotency_cache
             SET status = 'pending_reconciliation',
                 http_status = 409,
                 updated_at = ?,
                 expires_at = MAX(expires_at, ?)
             WHERE status = 'processing'
               AND reservation_id IN (
                 SELECT id FROM ai_budget_reservations WHERE status = 'pending_reconciliation'
               )`
          )
          .bind(nowMs, idemPendingUntil)
      ]);
      const releasedPreDispatch = Number((results[0] && results[0].meta && results[0].meta.changes) || 0);
      const promotedPending = Number((results[1] && results[1].meta && results[1].meta.changes) || 0);
      return releasedPreDispatch + promotedPending;
    } catch (err) {
      throw makeControlStoreError('Gagal memulihkan / memeriksa kedaluwarsa reservasi pada AI_CONTROL_DB.', err);
    }
  }

  async function getEmergencyStop() {
    try {
      const row = await db
        .prepare("SELECT value_json, updated_at, updated_by FROM ai_control_state WHERE key = 'emergency_stop'")
        .first();
      if (!row) {
        return { active: false, updatedAt: null, updatedBy: null, source: 'd1_ai_control_db' };
      }
      const parsed = safeJsonParse(row.value_json, {}) || {};
      return {
        active: Boolean(parsed.active),
        updatedAt: row.updated_at ? new Date(Number(row.updated_at)).toISOString() : null,
        updatedBy: row.updated_by || null,
        source: 'd1_ai_control_db'
      };
    } catch (err) {
      throw makeControlStoreError('Gagal membaca status Global Emergency Stop dari AI_CONTROL_DB.', err);
    }
  }

  async function setEmergencyStop({ active, updatedBy = 'author', nowMs = Date.now() } = {}) {
    const flag = Boolean(active);
    const payload = JSON.stringify({ active: flag });
    try {
      await db
        .prepare(
          `INSERT INTO ai_control_state (key, value_json, updated_at, updated_by)
           VALUES ('emergency_stop', ?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET
             value_json = excluded.value_json,
             updated_at = excluded.updated_at,
             updated_by = excluded.updated_by`
        )
        .bind(payload, nowMs, String(updatedBy || 'author').slice(0, 120))
        .run();
      return {
        ok: true,
        active: flag,
        emergencyStop: flag,
        updatedAt: new Date(nowMs).toISOString(),
        updatedBy: String(updatedBy || 'author'),
        source: 'd1_ai_control_db',
        upstreamCancellationNotice:
          'Emergency Stop global menolak permintaan live baru di seluruh instance dan menghentikan tahap workflow berikutnya. Panggilan upstream yang sudah terlanjur dikirim dan diterima provider tidak dapat dijamin batal di sisi provider.'
      };
    } catch (err) {
      throw makeControlStoreError('Gagal menyimpan Global Emergency Stop ke AI_CONTROL_DB.', err);
    }
  }

  function buildSummarySqlByWhere(whereClause) {
    return `SELECT
      COALESCE(SUM(
        CASE
          WHEN status = 'reserved' AND expires_at > ? THEN reserved_usd
          WHEN status IN ('dispatched', 'pending_reconciliation') THEN MAX(reserved_usd, COALESCE(actual_usd, 0) + COALESCE(estimated_usd, 0) + COALESCE(uncertain_usd, 0))
          ELSE 0
        END
      ), 0) AS reserved_usd,
      COALESCE(SUM(
        CASE
          WHEN status IN ('dispatched', 'pending_reconciliation') THEN MAX(reserved_usd, COALESCE(actual_usd, 0) + COALESCE(estimated_usd, 0) + COALESCE(uncertain_usd, 0))
          ELSE 0
        END
      ), 0) AS pending_reconcile_usd,
      SUM(CASE WHEN status = 'pending_reconciliation' THEN 1 ELSE 0 END) AS pending_reconcile_count,
      SUM(CASE WHEN status = 'dispatched' THEN 1 ELSE 0 END) AS dispatched_count,
      COALESCE(SUM(CASE WHEN status IN ('settled', 'partial_failed') THEN COALESCE(actual_usd, 0) ELSE 0 END), 0) AS actual_usd,
      COALESCE(SUM(CASE WHEN status IN ('settled', 'partial_failed') THEN COALESCE(estimated_usd, 0) ELSE 0 END), 0) AS estimated_usd
    FROM ai_budget_reservations
    WHERE ${whereClause}`;
  }

  async function readPeriodSpendSnapshot({ dayKey, monthKey, experimentKey, nowMs = Date.now() }) {
    try {
      const [dayRow, monthRow, expRow, globalRow, smokeRow] = await db.batch([
        db.prepare(buildSummarySqlByWhere('day_key = ?')).bind(nowMs, dayKey),
        db.prepare(buildSummarySqlByWhere('month_key = ?')).bind(nowMs, monthKey),
        db.prepare(buildSummarySqlByWhere('experiment_key = ?')).bind(nowMs, experimentKey),
        db.prepare(buildSummarySqlByWhere('1 = 1')).bind(nowMs),
        db.prepare(buildSummarySqlByWhere('is_smoke_test = 1')).bind(nowMs)
      ]);
      const d = (dayRow && dayRow.results && dayRow.results[0]) || {};
      const m = (monthRow && monthRow.results && monthRow.results[0]) || {};
      const e = (expRow && expRow.results && expRow.results[0]) || {};
      const g = (globalRow && globalRow.results && globalRow.results[0]) || {};
      const s = (smokeRow && smokeRow.results && smokeRow.results[0]) || {};
      return {
        dayKey,
        monthKey,
        experimentKey,
        dailyReservedUsd: roundUsd(d.reserved_usd),
        dailyActualSpendUsd: roundUsd(d.actual_usd),
        dailyEstimatedSpendUsd: roundUsd(d.estimated_usd),
        dailyPendingReconciliationUsd: roundUsd(d.pending_reconcile_usd),
        dailyPendingReconciliationCount: Number(d.pending_reconcile_count || 0),
        dailyDispatchedCount: Number(d.dispatched_count || 0),
        dailyCommittedSpendUsd: roundUsd(Number(d.actual_usd || 0) + Number(d.estimated_usd || 0)),
        dailyCommittedPlusReservedUsd: roundUsd(Number(d.reserved_usd || 0) + Number(d.actual_usd || 0) + Number(d.estimated_usd || 0)),
        monthlyReservedUsd: roundUsd(m.reserved_usd),
        monthlyActualSpendUsd: roundUsd(m.actual_usd),
        monthlyEstimatedSpendUsd: roundUsd(m.estimated_usd),
        monthlyPendingReconciliationUsd: roundUsd(m.pending_reconcile_usd),
        monthlyCommittedSpendUsd: roundUsd(Number(m.actual_usd || 0) + Number(m.estimated_usd || 0)),
        monthlyCommittedPlusReservedUsd: roundUsd(Number(m.reserved_usd || 0) + Number(m.actual_usd || 0) + Number(m.estimated_usd || 0)),
        experimentReservedUsd: roundUsd(e.reserved_usd),
        experimentActualSpendUsd: roundUsd(e.actual_usd),
        experimentEstimatedSpendUsd: roundUsd(e.estimated_usd),
        experimentPendingReconciliationUsd: roundUsd(e.pending_reconcile_usd),
        experimentPendingReconciliationCount: Number(e.pending_reconcile_count || 0),
        experimentDispatchedCount: Number(e.dispatched_count || 0),
        experimentCommittedSpendUsd: roundUsd(Number(e.actual_usd || 0) + Number(e.estimated_usd || 0)),
        experimentCommittedPlusReservedUsd: roundUsd(Number(e.reserved_usd || 0) + Number(e.actual_usd || 0) + Number(e.estimated_usd || 0)),
        globalLifetimeReservedUsd: roundUsd(g.reserved_usd),
        globalLifetimeActualSpendUsd: roundUsd(g.actual_usd),
        globalLifetimeEstimatedSpendUsd: roundUsd(g.estimated_usd),
        globalLifetimePendingReconciliationUsd: roundUsd(g.pending_reconcile_usd),
        globalLifetimePendingReconciliationCount: Number(g.pending_reconcile_count || 0),
        globalLifetimeDispatchedCount: Number(g.dispatched_count || 0),
        globalLifetimeCommittedSpendUsd: roundUsd(Number(g.actual_usd || 0) + Number(g.estimated_usd || 0)),
        globalLifetimeCommittedPlusReservedUsd: roundUsd(Number(g.reserved_usd || 0) + Number(g.actual_usd || 0) + Number(g.estimated_usd || 0)),
        smokeReservedUsd: roundUsd(s.reserved_usd),
        smokeActualSpendUsd: roundUsd(s.actual_usd),
        smokeEstimatedSpendUsd: roundUsd(s.estimated_usd),
        smokePendingReconciliationUsd: roundUsd(s.pending_reconcile_usd),
        smokeCommittedSpendUsd: roundUsd(Number(s.actual_usd || 0) + Number(s.estimated_usd || 0)),
        smokeCommittedPlusReservedUsd: roundUsd(Number(s.reserved_usd || 0) + Number(s.actual_usd || 0) + Number(s.estimated_usd || 0)),
        smokeCumulativeUsd: roundUsd(Number(s.reserved_usd || 0) + Number(s.actual_usd || 0) + Number(s.estimated_usd || 0))
      };
    } catch (err) {
      throw makeControlStoreError('Gagal membaca ringkasan anggaran dari AI_CONTROL_DB.', err);
    }
  }

  function buildCapSubqueryByWhere(whereClause) {
    return `COALESCE((
      SELECT SUM(
        CASE
          WHEN status = 'reserved' AND expires_at > ? THEN reserved_usd
          WHEN status IN ('dispatched', 'pending_reconciliation') THEN MAX(reserved_usd, COALESCE(actual_usd, 0) + COALESCE(estimated_usd, 0) + COALESCE(uncertain_usd, 0))
          WHEN status IN ('settled', 'partial_failed') THEN COALESCE(actual_usd, 0) + COALESCE(estimated_usd, 0)
          ELSE 0
        END
      )
      FROM ai_budget_reservations
      WHERE ${whereClause}
    ), 0)`;
  }

  async function getLegacyExactSmokeActors(modelId) {
    try {
      const { results } = await db.prepare(
        `SELECT DISTINCT actor_key FROM ai_budget_reservations
         WHERE is_smoke_test = 1 AND provider_id = 'openrouter'
           AND authorized_models_json = ? AND idempotency_cache_key IS NOT NULL
           AND exact_smoke_approval_hash IS NULL`
      ).bind(JSON.stringify([modelId])).all();
      return results.map(row => row.actor_key);
    } catch (err) {
      throw makeControlStoreError('Gagal memeriksa riwayat persetujuan smoke pada AI_CONTROL_DB.', err);
    }
  }

  async function reserveBudgetAtomic({
    reservationId,
    actorKey,
    workflowId,
    providerId,
    dayKey,
    monthKey,
    experimentKey = DEFAULT_EXPERIMENT_KEY,
    reservedUsd,
    estimatedUsd,
    dailyLimitUsd,
    monthlyLimitUsd,
    experimentLimitUsd,
    globalLifetimeLimitUsd = 5.0,
    isSmokeTest = false,
    smokeLimitUsd = 0.05,
    authorizedModels = null,
    idempotencyCacheKey = null,
    idempotencyKey = null,
    exactSmokeApproval = null,
    ttlMs = DEFAULT_RESERVATION_TTL_MS,
    nowMs = Date.now()
  }) {
    const periods = getBudgetPeriodKeys(nowMs, experimentKey);
    const dk = dayKey || periods.dayKey;
    const mk = monthKey || periods.monthKey;
    const ek = experimentKey || periods.experimentKey;
    const cleanReserved = roundUsd(reservedUsd !== undefined ? reservedUsd : estimatedUsd);
    const cleanDaily = Math.min(1.0, roundUsd(dailyLimitUsd !== undefined ? dailyLimitUsd : 1.0));
    const cleanGlobal = Math.min(5.0, roundUsd(globalLifetimeLimitUsd !== undefined && globalLifetimeLimitUsd !== null ? globalLifetimeLimitUsd : 5.0));
    const cleanMonthly = Math.min(5.0, roundUsd(monthlyLimitUsd !== undefined ? monthlyLimitUsd : 5.0));
    const cleanExp = Math.min(5.0, roundUsd(experimentLimitUsd !== undefined ? experimentLimitUsd : 5.0));
    const cleanSmoke = Math.min(0.05, roundUsd(smokeLimitUsd !== undefined && smokeLimitUsd !== null ? smokeLimitUsd : 0.05));
    const smokeFlag = isSmokeTest ? 1 : 0;
    const idemKey = idempotencyCacheKey || idempotencyKey || null;
    const authModelsJson = Array.isArray(authorizedModels) && authorizedModels.length
      ? JSON.stringify(authorizedModels)
      : null;
    const expiresAt = nowMs + Math.max(250, Number(ttlMs) || DEFAULT_RESERVATION_TTL_MS);

    await expireStaleReservations(nowMs);

    try {
      // Older exact smoke reservations still retain the actor-scoped key after cache expiry.
      const approvalLookup = exactSmokeApproval ? `SELECT 1 FROM ai_budget_reservations
        WHERE exact_smoke_approval_hash = ?
           OR (exact_smoke_approval_hash IS NULL AND is_smoke_test = 1
             AND provider_id = 'openrouter' AND authorized_models_json = ?
             AND idempotency_cache_key IN (SELECT value FROM json_each(?)))` : '';
      const approvalBindings = exactSmokeApproval
        ? [exactSmokeApproval.hash, authModelsJson, JSON.stringify(exactSmokeApproval.legacyKeys)]
        : [];
      const insertRes = await db
        .prepare(
          `INSERT INTO ai_budget_reservations (
             id, actor_key, workflow_id, provider_id, day_key, month_key, experiment_key,
             reserved_usd, actual_usd, estimated_usd, uncertain_usd, status, stages_completed,
             dispatched_at, dispatch_count, last_stage_index, stage_ledger_json,
             reconciliation_key, resolution_note, idempotency_cache_key,
             is_smoke_test, authorized_models_json, reconciliation_fingerprint, late_settlement_usd,
             created_at, expires_at, settled_at${exactSmokeApproval ? ', exact_smoke_approval_hash' : ''}
           )
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, 'reserved', 0,
                  NULL, 0, 0, NULL, NULL, NULL, ?,
                  ?, ?, NULL, 0,
                  ?, ?, NULL${exactSmokeApproval ? ', ?' : ''}
           WHERE NOT EXISTS (
             SELECT 1 FROM ai_control_state
             WHERE key = 'emergency_stop'
               AND (json_extract(value_json, '$.active') = 1 OR value_json LIKE '%"active":true%')
           )
           AND (${buildCapSubqueryByWhere('day_key = ?')} + ? <= ? + 1e-9)
           AND (${buildCapSubqueryByWhere('experiment_key = ?')} + ? <= ? + 1e-9)
           AND (${buildCapSubqueryByWhere('month_key = ?')} + ? <= ? + 1e-9)
           AND (${buildCapSubqueryByWhere('1 = 1')} + ? <= ? + 1e-9)
           AND (? = 0 OR ${buildCapSubqueryByWhere('is_smoke_test = 1')} + ? <= ? + 1e-9)
           ${exactSmokeApproval ? `AND NOT EXISTS (${approvalLookup})` : ''}`
        )
        .bind(
          reservationId,
          String(actorKey || 'local').slice(0, 128),
          String(workflowId || 'unspecified').slice(0, 64),
          String(providerId || 'openrouter').slice(0, 32),
          dk,
          mk,
          ek,
          cleanReserved,
          idemKey ? String(idemKey).slice(0, 256) : null,
          smokeFlag,
          authModelsJson,
          nowMs,
          expiresAt,
          ...(exactSmokeApproval ? [exactSmokeApproval.hash] : []),
          nowMs,
          dk,
          cleanReserved,
          cleanDaily,
          nowMs,
          ek,
          cleanReserved,
          cleanExp,
          nowMs,
          mk,
          cleanReserved,
          cleanMonthly,
          nowMs,
          cleanReserved,
          cleanGlobal,
          smokeFlag,
          nowMs,
          cleanReserved,
          cleanSmoke,
          ...approvalBindings
        )
        .run();

      const changes = Number((insertRes && insertRes.meta && insertRes.meta.changes) || 0);
      if (changes === 1) {
        return {
          ok: true,
          reservationId,
          status: 'reserved',
          reservedUsd: cleanReserved,
          expiresAt,
          dayKey: dk,
          monthKey: mk,
          experimentKey: ek,
          isSmokeTest: smokeFlag === 1,
          reservation: {
            id: reservationId,
            status: 'reserved',
            reserved_usd: cleanReserved,
            expires_at: new Date(expiresAt).toISOString()
          }
        };
      }

      if (exactSmokeApproval && await db.prepare(approvalLookup).bind(...approvalBindings).first()) {
        return { ok: false, code: 'EXACT_SMOKE_APPROVAL_CONSUMED', reason: 'Exact smoke approval has already authorized a reservation.' };
      }

      const [estop, snap] = await Promise.all([
        getEmergencyStop(),
        readPeriodSpendSnapshot({ dayKey: dk, monthKey: mk, experimentKey: ek, nowMs })
      ]);

      if (estop.active) {
        return { ok: false, code: 'EMERGENCY_STOP_ACTIVE', reason: 'EMERGENCY_STOP_ACTIVE', snapshot: snap, emergencyStop: true };
      }
      if (smokeFlag === 1 && snap.smokeCumulativeUsd + cleanReserved > cleanSmoke + 1e-9) {
        return { ok: false, code: 'SMOKE_LIMIT_EXCEEDED', reason: 'SMOKE_LIMIT_EXCEEDED', snapshot: snap };
      }
      if (snap.dailyCommittedPlusReservedUsd + cleanReserved > cleanDaily + 1e-9) {
        return { ok: false, code: 'DAILY_LIMIT_EXCEEDED', reason: 'DAILY_LIMIT_EXCEEDED', snapshot: snap };
      }
      if (snap.globalLifetimeCommittedPlusReservedUsd + cleanReserved > cleanGlobal + 1e-9) {
        return { ok: false, code: 'GLOBAL_LIFETIME_LIMIT_EXCEEDED', reason: 'GLOBAL_LIFETIME_LIMIT_EXCEEDED', snapshot: snap };
      }
      if (snap.experimentCommittedPlusReservedUsd + cleanReserved > cleanExp + 1e-9) {
        return { ok: false, code: 'EXPERIMENT_LIMIT_EXCEEDED', reason: 'EXPERIMENT_LIMIT_EXCEEDED', snapshot: snap };
      }
      return { ok: false, code: 'MONTHLY_LIMIT_EXCEEDED', reason: 'MONTHLY_LIMIT_EXCEEDED', snapshot: snap };
    } catch (err) {
      if (err && err.code === 'AI_CONTROL_STORE_UNAVAILABLE') throw err;
      throw makeControlStoreError('Gagal melakukan reservasi anggaran atomik pada AI_CONTROL_DB.', err);
    }
  }

  async function markReservationDispatched({
    reservationId,
    stageIndex = 0,
    idempotencyCacheKey = null,
    extendTtlMs = 0,
    nowMs = Date.now()
  }) {
    if (!reservationId) return { ok: true, dispatched: false };
    const nextMinExpiry = extendTtlMs > 0 ? nowMs + extendTtlMs : 0;
    try {
      const res = await db
        .prepare(
          `UPDATE ai_budget_reservations
           SET status = 'dispatched',
               dispatched_at = COALESCE(dispatched_at, ?),
               dispatch_count = COALESCE(dispatch_count, 0) + 1,
               last_stage_index = MAX(COALESCE(last_stage_index, 0), ?),
               idempotency_cache_key = COALESCE(idempotency_cache_key, ?),
               expires_at = MAX(expires_at, ?)
           WHERE id = ?
             AND (status = 'dispatched' OR (status = 'reserved' AND expires_at > ?))
             AND NOT EXISTS (
               SELECT 1 FROM ai_control_state
               WHERE key = 'emergency_stop' AND json_extract(value_json, '$.active') = 1
             )`
        )
        .bind(
          nowMs,
          Math.max(0, Number(stageIndex) || 0),
          idempotencyCacheKey ? String(idempotencyCacheKey).slice(0, 256) : null,
          nextMinExpiry,
          reservationId,
          nowMs
        )
        .run();

      const dispatched = Number((res && res.meta && res.meta.changes) || 0) === 1;
      return { ok: dispatched, dispatched, status: dispatched ? 'dispatched' : null };
    } catch (err) {
      throw makeControlStoreError('Gagal menandai reservasi sebagai dispatched pada AI_CONTROL_DB.', err);
    }
  }

  async function markReservationPendingReconciliation({
    reservationId,
    actualUsd = 0,
    estimatedUsd = 0,
    uncertainUsd = null,
    stagesCompleted = 0,
    stageLedger = null,
    resolutionNote = 'upstream_uncertain_after_dispatch',
    nowMs = Date.now()
  }) {
    if (!reservationId) return { ok: false, updated: false };
    const act = roundUsd(actualUsd);
    const est = roundUsd(estimatedUsd);
    try {
      const existing = await db
        .prepare('SELECT * FROM ai_budget_reservations WHERE id = ?')
        .bind(reservationId)
        .first();
      if (!existing) return { ok: false, updated: false, code: 'RESERVATION_NOT_FOUND' };
      if (['settled', 'partial_failed', 'released'].includes(existing.status)) {
        return { ok: true, updated: false, alreadySettled: true, status: existing.status };
      }

      const resv = roundUsd(existing.reserved_usd);
      const calcUncertain = uncertainUsd !== null && uncertainUsd !== undefined
        ? roundUsd(uncertainUsd)
        : roundUsd(Math.max(0, resv - act - est));
      const stageJson = stageLedger ? JSON.stringify(stageLedger) : existing.stage_ledger_json;

      const res = await db
        .prepare(
          `UPDATE ai_budget_reservations
           SET status = 'pending_reconciliation',
               actual_usd = ?,
               estimated_usd = ?,
               uncertain_usd = MAX(COALESCE(uncertain_usd, 0), ?),
               stages_completed = MAX(COALESCE(stages_completed, 0), ?),
               stage_ledger_json = ?,
               resolution_note = ?
           WHERE id = ? AND status IN ('dispatched', 'pending_reconciliation')`
        )
        .bind(
          act,
          est,
          calcUncertain,
          Math.max(0, Number(stagesCompleted) || 0),
          stageJson,
          redactAuditText(resolutionNote || 'upstream_uncertain_after_dispatch', 300),
          reservationId
        )
        .run();

      const updated = Number((res && res.meta && res.meta.changes) || 0) === 1;
      if (updated) {
        await db
          .prepare(
            `UPDATE ai_idempotency_cache
             SET status = 'pending_reconciliation',
                 updated_at = ?,
                 expires_at = MAX(expires_at, ?)
             WHERE reservation_id = ?`
          )
          .bind(nowMs, nowMs + PENDING_RECONCILIATION_IDEM_TTL_MS, reservationId)
          .run();
      }
      return {
        ok: true,
        updated,
        status: 'pending_reconciliation',
        actualUsd: act,
        estimatedUsd: est,
        uncertainUsd: calcUncertain,
        conservativeHoldUsd: roundUsd(Math.max(resv, act + est + calcUncertain))
      };
    } catch (err) {
      throw makeControlStoreError('Gagal memindahkan reservasi ke pending_reconciliation pada AI_CONTROL_DB.', err);
    }
  }

  async function getReservation(reservationId) {
    if (!reservationId) return null;
    try {
      const row = await db
        .prepare('SELECT * FROM ai_budget_reservations WHERE id = ?')
        .bind(String(reservationId))
        .first();
      return formatReservationRow(row);
    } catch (err) {
      throw makeControlStoreError('Gagal membaca detail reservasi dari AI_CONTROL_DB.', err);
    }
  }

  async function settleSmokeUsage({
    reservationId, fixtureId, modelId, inputTokens, outputTokens, reasoningTokens, actualUsd, nowMs = Date.now()
  }) {
    if (!reservationId || !fixtureId || !modelId ||
        ![inputTokens, outputTokens, reasoningTokens].every(n => Number.isSafeInteger(n) && n >= 0) ||
        !Number.isFinite(actualUsd) || actualUsd < 0) {
      return { ok: false, code: 'SMOKE_USAGE_INVALID' };
    }
    const cost = roundUsd(actualUsd);
    const ledgerId = 'smoke_usage:' + reservationId;
    const fingerprint = buildReconciliationFingerprint({ actualUsd: cost, stagesCompleted: 1 });
    try {
      const [update, insert] = await db.batch([
        db.prepare(
          `UPDATE ai_budget_reservations
           SET status = 'settled', actual_usd = ?, estimated_usd = 0, uncertain_usd = 0,
               stages_completed = 1, reconciliation_key = ?, reconciliation_fingerprint = ?, settled_at = ?
           WHERE id = ? AND is_smoke_test = 1 AND provider_id = 'openrouter'
             AND authorized_models_json = json_array(?)
             AND status IN ('dispatched', 'pending_reconciliation')
             AND COALESCE(actual_usd, 0) IN (0, ?) AND COALESCE(estimated_usd, 0) = 0`
        ).bind(cost, ledgerId, fingerprint, nowMs, reservationId, modelId, cost),
        db.prepare(
          `INSERT INTO ai_ledger_entries (
             id, reservation_id, actor_key, chapter_id, workflow_id, provider_id, model_id,
             day_key, month_key, experiment_key, status, actual_input_tokens, actual_output_tokens,
             reasoning_tokens, actual_usd, estimated_usd, cost_source, usage_source, created_at
           )
           SELECT ?, id, actor_key, ?, workflow_id, provider_id, ?, day_key, month_key, experiment_key,
                  'SETTLED', ?, ?, ?, actual_usd, 0, 'provider_reported_actual', 'provider_actual', ?
           FROM ai_budget_reservations WHERE id = ? AND changes() = 1`
        ).bind(ledgerId, fixtureId, modelId, inputTokens, outputTokens, reasoningTokens, nowMs, reservationId)
      ]);
      if (update.meta.changes === 1 && insert.meta.changes === 1) {
        return { ok: true, settled: true, idempotent: false };
      }

      const saved = await db.prepare(
        `SELECT 1 FROM ai_ledger_entries
         WHERE id = ? AND reservation_id = ? AND chapter_id = ? AND model_id = ?
           AND actual_input_tokens = ? AND actual_output_tokens = ? AND reasoning_tokens = ? AND actual_usd = ?`
      ).bind(ledgerId, reservationId, fixtureId, modelId, inputTokens, outputTokens, reasoningTokens, cost).first();
      return saved
        ? { ok: true, settled: true, idempotent: true }
        : { ok: false, code: 'SMOKE_USAGE_UNCONFIRMED' };
    } catch (err) {
      throw makeControlStoreError('Gagal mencatat penggunaan smoke dan menyelesaikan reservasi pada AI_CONTROL_DB.', err);
    }
  }

  async function settleReservation({
    reservationId,
    status = 'settled',
    actualUsd = null,
    estimatedUsd = null,
    uncertainUsd = 0,
    stagesCompleted = 0,
    stageLedger = null,
    reconciliationKey = null,
    resolutionNote = null,
    forceReconcileZero = false,
    isLateExecutionSettlement = false,
    nowMs = Date.now()
  }) {
    if (!reservationId) return { ok: true, settled: false };
    const safeStatus = ['settled', 'partial_failed', 'released', 'pending_reconciliation'].includes(status)
      ? status
      : 'settled';

    if (safeStatus === 'pending_reconciliation') {
      return await markReservationPendingReconciliation({
        reservationId,
        actualUsd: actualUsd ?? 0,
        estimatedUsd: estimatedUsd ?? 0,
        uncertainUsd,
        stagesCompleted,
        stageLedger,
        resolutionNote: resolutionNote || 'upstream_uncertain',
        nowMs
      });
    }

    const act = actualUsd === null || actualUsd === undefined ? 0 : roundUsd(actualUsd);
    const est = estimatedUsd === null || estimatedUsd === undefined ? 0 : roundUsd(estimatedUsd);
    const unc = roundUsd(uncertainUsd || 0);
    const stageJson = stageLedger ? JSON.stringify(stageLedger) : null;
    const recKey = reconciliationKey ? String(reconciliationKey).slice(0, 128) : null;
    const note = resolutionNote ? String(resolutionNote).slice(0, 300) : null;

    try {
      if (isLateExecutionSettlement) {
        const targetStatus = safeStatus === 'released' ? 'settled' : safeStatus;
        const ledgerId = `late_${crypto.randomUUID()}`;
        const finalStageCount = Math.max(0, Number(stagesCompleted) || 0);
        const [, lateUpdate] = await db.batch([
          db.prepare(
            `INSERT INTO ai_ledger_entries (
               id, reservation_id, actor_key, chapter_id, workflow_id, provider_id,
               day_key, month_key, experiment_key, status,
               actual_usd, estimated_usd, uncertain_usd, stage_breakdown_json,
               cost_source, usage_source, note, created_at
             )
             SELECT ?, id, actor_key, 'LATE_SETTLE', workflow_id, provider_id,
               day_key, month_key, experiment_key, 'RECONCILED_LATE_SETTLEMENT',
               MAX(COALESCE(actual_usd, 0), ?), MAX(COALESCE(estimated_usd, 0), ?), 0, ?,
               CASE
                 WHEN MAX(COALESCE(actual_usd, 0), ?) > 0 AND MAX(COALESCE(estimated_usd, 0), ?) > 0
                   THEN 'mixed_actual_and_estimated'
                 WHEN MAX(COALESCE(actual_usd, 0), ?) > 0 THEN 'provider_reported_actual'
                 ELSE 'server_verified_token_estimate'
               END, 'late_settlement', ?, ?
             FROM ai_budget_reservations
             WHERE id = ? AND (status IN ('reserved', 'dispatched', 'pending_reconciliation', 'released')
               OR COALESCE(actual_usd, 0) < ? OR COALESCE(estimated_usd, 0) < ?
               OR stages_completed < ?)`
          ).bind(ledgerId, act, est, stageJson, act, est, act, redactAuditText(note || 'Late execution settlement', 480),
            nowMs, reservationId, act, est, finalStageCount),
          db.prepare(
            `UPDATE ai_budget_reservations
             SET status = CASE WHEN status IN ('reserved', 'dispatched', 'pending_reconciliation', 'released') THEN ? ELSE status END,
                 late_settlement_usd = ROUND(COALESCE(late_settlement_usd, 0) + MAX(0, ? - COALESCE(actual_usd, 0)), 6),
                 actual_usd = MAX(COALESCE(actual_usd, 0), ?),
                 estimated_usd = MAX(COALESCE(estimated_usd, 0), ?),
                 uncertain_usd = 0,
                 stages_completed = MAX(stages_completed, ?),
                 stage_ledger_json = COALESCE(?, stage_ledger_json),
                 resolution_note = COALESCE(?, resolution_note),
                 settled_at = COALESCE(settled_at, ?)
             WHERE id = ? AND changes() = 1`
          ).bind(targetStatus, act, act, est, finalStageCount, stageJson, note || 'late_execution_settlement', nowMs, reservationId)
        ]);
        const reservation = await getReservation(reservationId);
        if (!reservation) return { ok: false, settled: false, code: 'RESERVATION_NOT_FOUND' };
        const settled = Number(lateUpdate?.meta?.changes || 0) === 1;
        return {
          ok: true,
          settled,
          idempotent: !settled,
          lateSettlement: true,
          status: reservation.status,
          actualUsd: reservation.actualUsd,
          estimatedUsd: reservation.estimatedUsd,
          reservation
        };
      }

      // SEC-09: Reservasi yang SUDAH dikirim ke provider ('dispatched' / 'pending_reconciliation')
      // TIDAK pernah boleh dilepas ke 'released' ($0) kecuali rekonsiliasi eksplisit (forceReconcileZero: true).
      const allowedSourceStatuses = safeStatus === 'released' && !forceReconcileZero
        ? "('reserved')"
        : "('reserved', 'dispatched', 'pending_reconciliation')";

      const recFp = buildReconciliationFingerprint({
        outcome: safeStatus,
        actualUsd: safeStatus === 'released' ? 0 : act,
        estimatedUsd: safeStatus === 'released' ? 0 : est,
        stagesCompleted: Math.max(0, Number(stagesCompleted) || 0)
      });

      const res = await db
        .prepare(
          `UPDATE ai_budget_reservations
           SET status = ?,
               actual_usd = CASE WHEN ? = 'released' THEN 0 ELSE MAX(COALESCE(actual_usd, 0), ?) END,
               estimated_usd = CASE WHEN ? = 'released' THEN 0 ELSE MAX(COALESCE(estimated_usd, 0), ?) END,
               uncertain_usd = ?,
               stages_completed = MAX(COALESCE(stages_completed, 0), ?),
               stage_ledger_json = COALESCE(?, stage_ledger_json),
               reconciliation_key = COALESCE(?, reconciliation_key),
               reconciliation_fingerprint = COALESCE(reconciliation_fingerprint, ?),
               resolution_note = COALESCE(?, resolution_note),
               settled_at = ?
           WHERE id = ? AND status IN ${allowedSourceStatuses}`
        )
        .bind(
          safeStatus,
          safeStatus,
          act,
          safeStatus,
          est,
          unc,
          Math.max(0, Number(stagesCompleted) || 0),
          stageJson,
          recKey,
          recFp,
          note,
          nowMs,
          reservationId
        )
        .run();

      const changes = Number((res && res.meta && res.meta.changes) || 0);
      if (changes === 1) {
        return {
          ok: true,
          settled: true,
          idempotent: false,
          status: safeStatus,
          actualUsd: act,
          estimatedUsd: est,
          uncertainUsd: unc
        };
      }

      const existing = await db
        .prepare('SELECT * FROM ai_budget_reservations WHERE id = ?')
        .bind(reservationId)
        .first();
      if (!existing) {
        return { ok: false, settled: false, code: 'RESERVATION_NOT_FOUND' };
      }
      if (safeStatus === 'released' && !forceReconcileZero && ['dispatched', 'pending_reconciliation'].includes(existing.status)) {
        return await markReservationPendingReconciliation({
          reservationId,
          actualUsd: existing.actual_usd ?? act,
          estimatedUsd: existing.estimated_usd ?? est,
          stagesCompleted: Math.max(Number(existing.stages_completed || 0), Number(stagesCompleted || 0)),
          stageLedger,
          resolutionNote: note || 'blocked_unsafe_release_after_dispatch',
          nowMs
        });
      }
      return {
        ok: true,
        settled: false,
        alreadySettled: true,
        idempotent: true,
        status: existing.status,
        reservation: formatReservationRow(existing)
      };
    } catch (err) {
      throw makeControlStoreError('Gagal merekonsiliasi reservasi anggaran pada AI_CONTROL_DB.', err);
    }
  }

  async function reconcileReservation({
    reservationId,
    reconciliationId = null,
    outcome = 'settled',
    actualUsd = 0,
    estimatedUsd = 0,
    stagesCompleted = null,
    stageLedger = null,
    note = '',
    idempotencyStatus = null,
    nowMs = Date.now()
  }) {
    if (!reservationId) {
      return { ok: false, httpStatus: 400, code: 'INVALID_RESERVATION_ID', error: 'reservationId wajib disertakan.' };
    }
    const cleanOutcome = ['settled', 'partial_failed', 'released'].includes(outcome) ? outcome : 'settled';
    const cleanRecKey = String(reconciliationId || `reconcile_${reservationId}`).trim().slice(0, 128);
    const act = cleanOutcome === 'released' ? 0 : roundUsd(actualUsd);
    const est = cleanOutcome === 'released' ? 0 : roundUsd(estimatedUsd);

    try {
      const existing = await db
        .prepare('SELECT * FROM ai_budget_reservations WHERE id = ?')
        .bind(reservationId)
        .first();
      if (!existing) {
        return { ok: false, httpStatus: 404, code: 'RESERVATION_NOT_FOUND', error: 'Reservasi tidak ditemukan.' };
      }

      const finalStages = stagesCompleted === null || stagesCompleted === undefined
        ? Number(existing.stages_completed || 0)
        : Math.max(0, Number(stagesCompleted) || 0);
      const incomingFp = buildReconciliationFingerprint({
        outcome: cleanOutcome,
        actualUsd: act,
        estimatedUsd: est,
        stagesCompleted: finalStages
      });

      if (['settled', 'partial_failed', 'released'].includes(existing.status)) {
        const existingFp = existing.reconciliation_fingerprint || buildReconciliationFingerprint({
          outcome: existing.status,
          actualUsd: existing.actual_usd || 0,
          estimatedUsd: existing.estimated_usd || 0,
          stagesCompleted: existing.stages_completed || 0
        });
        if (existingFp !== incomingFp) {
          return {
            ok: false,
            httpStatus: 409,
            code: 'RECONCILIATION_CONFLICT',
            error: 'Parameter rekonsiliasi bertentangan dengan hasil rekonsiliasi final sebelumnya.',
            expectedFingerprint: existingFp,
            receivedFingerprint: incomingFp,
            reservation: formatReservationRow(existing)
          };
        }
        return {
          ok: true,
          reconciled: false,
          alreadyReconciled: true,
          idempotent: true,
          status: existing.status,
          reconciliationId: existing.reconciliation_key || cleanRecKey,
          reservation: formatReservationRow(existing)
        };
      }

      if (existing.status === 'dispatched') {
        return {
          ok: false,
          httpStatus: 409,
          code: 'RESERVATION_STILL_IN_FLIGHT',
          error: 'Reservasi masih berstatus dispatched (sedang berjalan). Tunggu selesai atau transisi ke pending_reconciliation sebelum rekonsiliasi manual.',
          reservation: formatReservationRow(existing)
        };
      }

      const floorAct = roundUsd(existing.actual_usd || 0);
      const floorEst = roundUsd(existing.estimated_usd || 0);
      const floorStages = Number(existing.stages_completed || 0);

      if (cleanOutcome === 'released' && (floorAct > 0 || floorEst > 0 || floorStages > 0)) {
        return {
          ok: false,
          httpStatus: 400,
          code: 'CONFIRMED_COST_CANNOT_RELEASE_TO_ZERO',
          error: 'Reservasi dengan stage atau biaya terkonfirmasi tidak dapat di-release ke $0.',
          reservation: formatReservationRow(existing)
        };
      }

      if (cleanOutcome !== 'released' && act + 1e-9 < floorAct) {
        return {
          ok: false,
          httpStatus: 400,
          code: 'ACTUAL_COST_CANNOT_BE_REDUCED',
          error: `actualUsd (${act}) tidak boleh lebih rendah dari biaya aktual terkonfirmasi (${floorAct}).`,
          reservation: formatReservationRow(existing)
        };
      }

      const finalAct = cleanOutcome === 'released' ? 0 : Math.max(floorAct, act);
      const finalEst = cleanOutcome === 'released' ? 0 : est;
      const stageJson = stageLedger ? JSON.stringify(stageLedger) : existing.stage_ledger_json;

      const update = db
        .prepare(
          `UPDATE ai_budget_reservations
           SET status = ?,
               actual_usd = ?,
               estimated_usd = ?,
               uncertain_usd = 0,
               stages_completed = ?,
               stage_ledger_json = ?,
               reconciliation_key = ?,
               reconciliation_fingerprint = ?,
               resolution_note = ?,
               settled_at = ?
           WHERE id = ? AND status = ?
             AND actual_usd IS ? AND estimated_usd IS ? AND uncertain_usd IS ?
             AND stages_completed = ? AND stage_ledger_json IS ?`
        )
        .bind(
          cleanOutcome,
          finalAct,
          finalEst,
          finalStages,
          stageJson,
          cleanRecKey,
          incomingFp,
          redactAuditText(note || 'Rekonsiliasi idempotent selesai.', 300),
          nowMs,
          reservationId,
          existing.status,
          existing.actual_usd,
          existing.estimated_usd,
          existing.uncertain_usd,
          existing.stages_completed,
          existing.stage_ledger_json
        );

      const finalIdemStatus = idempotencyStatus || (cleanOutcome === 'settled' ? 'completed' : 'failed');
      const ledgerId = `rec_${reservationId}_${cleanRecKey}`.slice(0, 128);
      const periods = getBudgetPeriodKeys(nowMs, existing.experiment_key);
      const [updateRes] = await db.batch([
        update,
        db
          .prepare(
            `INSERT INTO ai_ledger_entries (
               id, reservation_id, actor_key, chapter_id, workflow_id, provider_id, model_id,
               day_key, month_key, experiment_key, status,
               actual_input_tokens, actual_output_tokens, reasoning_tokens,
               estimated_input_tokens, estimated_output_tokens,
               actual_usd, estimated_usd, uncertain_usd, stage_breakdown_json,
               cost_source, usage_source, note, created_at
             ) SELECT ?, ?, ?, 'RECONCILE', ?, ?, NULL, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, ?, 0, ?, ?, 'reconciled', ?, ? WHERE changes() = 1`
          )
          .bind(
            ledgerId,
            reservationId,
            existing.actor_key || 'operator',
            existing.workflow_id || 'unspecified',
            existing.provider_id || 'openrouter',
            existing.day_key || periods.dayKey,
            existing.month_key || periods.monthKey,
            existing.experiment_key || periods.experimentKey,
            `RECONCILED_${cleanOutcome.toUpperCase()}`,
            finalAct,
            finalEst,
            stageJson,
            cleanOutcome === 'released'
              ? 'reconciled_zero_cost'
              : (finalAct > 0 && finalEst > 0 ? 'mixed_actual_and_estimated' : (finalAct > 0 ? 'provider_reported_actual' : 'server_verified_token_estimate')),
            redactAuditText(note || `Rekonsiliasi idempotent ${cleanRecKey}`, 480),
            nowMs
          ),
        db
          .prepare(
            `UPDATE ai_idempotency_cache
             SET status = ?,
                 updated_at = ?
             WHERE changes() = 1 AND reservation_id = ? AND status IN ('processing', 'pending_reconciliation')`
          )
          .bind(finalIdemStatus, nowMs, reservationId)
      ]);

      const changes = Number((updateRes && updateRes.meta && updateRes.meta.changes) || 0);
      if (changes === 0) {
        const afterRace = await getReservation(reservationId);
        if (afterRace && afterRace.status === 'dispatched') {
          return {
            ok: false,
            httpStatus: 409,
            code: 'RESERVATION_STILL_IN_FLIGHT',
            error: 'Reservasi sedang berjalan (dispatched).',
            reservation: afterRace
          };
        }
        const afterFp = afterRace?.reconciliationFingerprint || buildReconciliationFingerprint({
          outcome: afterRace?.status || 'settled',
          actualUsd: afterRace?.actualUsd || 0,
          estimatedUsd: afterRace?.estimatedUsd || 0,
          stagesCompleted: afterRace?.stagesCompleted || 0
        });
        if (afterFp !== incomingFp) {
          return {
            ok: false,
            httpStatus: 409,
            code: 'RECONCILIATION_CONFLICT',
            error: 'Konflik rekonsiliasi paralel dengan parameter berbeda.',
            reservation: afterRace
          };
        }
        return {
          ok: true,
          reconciled: false,
          alreadyReconciled: true,
          idempotent: true,
          status: afterRace ? afterRace.status : cleanOutcome,
          reconciliationId: (afterRace && afterRace.reconciliationKey) || cleanRecKey,
          reservation: afterRace
        };
      }

      const updatedRow = await getReservation(reservationId);
      return {
        ok: true,
        reconciled: true,
        alreadyReconciled: false,
        idempotent: false,
        status: cleanOutcome,
        reconciliationId: cleanRecKey,
        reservation: updatedRow
      };
    } catch (err) {
      throw makeControlStoreError('Gagal mengeksekusi rekonsiliasi reservasi pada AI_CONTROL_DB.', err);
    }
  }

  async function getPendingReconciliations(limit = 50, nowMs = Date.now()) {
    await expireStaleReservations(nowMs);
    const safeLimit = Math.max(1, Math.min(200, Math.round(Number(limit) || 50)));
    try {
      const res = await db
        .prepare(
          `SELECT * FROM ai_budget_reservations
           WHERE status IN ('dispatched', 'pending_reconciliation')
           ORDER BY created_at DESC
           LIMIT ?`
        )
        .bind(safeLimit)
        .all();
      const rows = (res && res.results) || [];
      return rows.map(formatReservationRow);
    } catch (err) {
      throw makeControlStoreError('Gagal membaca daftar reservasi pending_reconciliation dari AI_CONTROL_DB.', err);
    }
  }

  async function recordLedgerEntry(entry) {
    const nowMs = Number.isFinite(entry.createdAtMs) ? entry.createdAtMs : Date.now();
    const periods = getBudgetPeriodKeys(nowMs, entry.experimentKey || DEFAULT_EXPERIMENT_KEY);
    const stageJson = entry.stageBreakdown ? JSON.stringify(entry.stageBreakdown) : null;
    try {
      await db
        .prepare(
          `INSERT INTO ai_ledger_entries (
             id, reservation_id, actor_key, chapter_id, workflow_id, provider_id, model_id,
             day_key, month_key, experiment_key, status,
             actual_input_tokens, actual_output_tokens, reasoning_tokens,
             estimated_input_tokens, estimated_output_tokens,
             actual_usd, estimated_usd, uncertain_usd, stage_breakdown_json,
             cost_source, usage_source, note, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          String(entry.id),
          entry.reservationId || null,
          String(entry.actorKey || 'local').slice(0, 128),
          String(entry.chapterId || 'SYSTEM').slice(0, 32),
          String(entry.workflow || entry.workflowId || 'unspecified').slice(0, 64),
          String(entry.provider || entry.providerId || 'demo').slice(0, 32),
          entry.modelId ? String(entry.modelId).slice(0, 120) : null,
          entry.dayKey || periods.dayKey,
          entry.monthKey || periods.monthKey,
          entry.experimentKey || periods.experimentKey,
          String(entry.status || 'UNKNOWN').slice(0, 64),
          Math.max(0, Math.round(Number(entry.actualInputTokens) || 0)),
          Math.max(0, Math.round(Number(entry.actualOutputTokens) || 0)),
          Math.max(0, Math.round(Number(entry.reasoningTokens) || 0)),
          Math.max(0, Math.round(Number(entry.estimatedInputTokens) || 0)),
          Math.max(0, Math.round(Number(entry.estimatedOutputTokens) || 0)),
          entry.actualUsd === null || entry.actualUsd === undefined ? null : roundUsd(entry.actualUsd),
          entry.estimatedUsd === null || entry.estimatedUsd === undefined ? null : roundUsd(entry.estimatedUsd),
          roundUsd(entry.uncertainUsd || 0),
          stageJson,
          String(entry.costSource || 'none').slice(0, 48),
          String(entry.usageSource || 'demo_mock').slice(0, 48),
          redactAuditText(entry.note || '', 480),
          nowMs
        )
        .run();
      return { ok: true };
    } catch (err) {
      throw makeControlStoreError('Gagal mencatat entri ledger AI ke AI_CONTROL_DB.', err);
    }
  }

  async function getUsageSummary({ dayKey, monthKey, experimentKey = DEFAULT_EXPERIMENT_KEY, nowMs = Date.now() } = {}) {
    const periods = getBudgetPeriodKeys(nowMs, experimentKey);
    const dk = dayKey || periods.dayKey;
    const mk = monthKey || periods.monthKey;
    const ek = experimentKey || periods.experimentKey;

    await expireStaleReservations(nowMs);
    const snap = await readPeriodSpendSnapshot({ dayKey: dk, monthKey: mk, experimentKey: ek, nowMs });

    try {
      const tokRow = await db
        .prepare(
          `SELECT
             COALESCE(SUM(actual_input_tokens), 0) AS actual_in,
             COALESCE(SUM(actual_output_tokens), 0) AS actual_out,
             COALESCE(SUM(reasoning_tokens), 0) AS reasoning_tok,
             COALESCE(SUM(estimated_input_tokens), 0) AS est_in,
             COALESCE(SUM(estimated_output_tokens), 0) AS est_out
           FROM ai_ledger_entries
           WHERE experiment_key = ?`
        )
        .bind(ek)
        .first();
      const t = tokRow || {};
      return {
        ...snap,
        actualInputTokens: Number(t.actual_in || 0),
        actualOutputTokens: Number(t.actual_out || 0),
        reasoningTokens: Number(t.reasoning_tok || 0),
        estimatedInputTokens: Number(t.est_in || 0),
        estimatedOutputTokens: Number(t.est_out || 0),
        storeKind: 'd1_ai_control_db',
        isDistributed: true
      };
    } catch (err) {
      throw makeControlStoreError('Gagal membaca ringkasan token ledger dari AI_CONTROL_DB.', err);
    }
  }

  async function getHistory(limit = 60) {
    const safeLimit = Math.max(1, Math.min(200, Math.round(Number(limit) || 60)));
    try {
      const res = await db
        .prepare(
          `SELECT id, reservation_id, actor_key, chapter_id, workflow_id, provider_id, model_id,
                  day_key, month_key, experiment_key, status,
                  actual_input_tokens, actual_output_tokens, reasoning_tokens,
                  estimated_input_tokens, estimated_output_tokens,
                  actual_usd, estimated_usd, uncertain_usd, stage_breakdown_json,
                  cost_source, usage_source, note, created_at
           FROM ai_ledger_entries
           ORDER BY created_at DESC
           LIMIT ?`
        )
        .bind(safeLimit)
        .all();
      const rows = (res && res.results) || [];
      return rows.map((r) => {
        const act = Number(r.actual_usd || 0);
        const est = Number(r.estimated_usd || 0);
        const unc = Number(r.uncertain_usd || 0);
        const totalKnown = roundUsd(act + est);
        return {
          id: r.id,
          reservationId: r.reservation_id,
          timestamp: new Date(Number(r.created_at)).toISOString(),
          chapterId: r.chapter_id,
          workflow: r.workflow_id,
          provider: r.provider_id,
          modelId: r.model_id,
          status: r.status,
          tokens: Number(r.actual_input_tokens || 0) + Number(r.actual_output_tokens || 0) +
            Number(r.estimated_input_tokens || 0) + Number(r.estimated_output_tokens || 0),
          actualInputTokens: Number(r.actual_input_tokens || 0),
          actualOutputTokens: Number(r.actual_output_tokens || 0),
          reasoningTokens: Number(r.reasoning_tokens || 0),
          estimatedInputTokens: Number(r.estimated_input_tokens || 0),
          estimatedOutputTokens: Number(r.estimated_output_tokens || 0),
          actualUsd: r.actual_usd,
          estimatedUsd: r.estimated_usd,
          uncertainUsd: unc,
          totalCommittedUsd: totalKnown,
          stageBreakdown: safeJsonParse(r.stage_breakdown_json, null),
          costSource: r.cost_source,
          usageSource: r.usage_source,
          estimatedCost: unc > 0
            ? `$${totalKnown.toFixed(4)} + $${unc.toFixed(4)} tertahan (pending_reconciliation)`
            : (act > 0 && est > 0
                ? `$${totalKnown.toFixed(4)} ($${act.toFixed(4)} aktual + $${est.toFixed(4)} est)`
                : (r.actual_usd !== null && r.actual_usd !== undefined && act > 0
                    ? `$${act.toFixed(4)} (${r.cost_source === 'provider_reported_actual' ? 'aktual provider' : 'terhitung server'})`
                    : (r.estimated_usd !== null && r.estimated_usd !== undefined ? `$${est.toFixed(4)} (est)` : '$0.00'))),
          note: r.note || ''
        };
      });
    } catch (err) {
      throw makeControlStoreError('Gagal membaca riwayat aktivitas AI dari AI_CONTROL_DB.', err);
    }
  }

  /* ---------- SEC-10: Atomic Idempotency Claim + Payload Fingerprint Binding ---------- */

  async function claimIdempotencyAtomic({
    cacheKey,
    actorKey = 'local',
    payloadFingerprint,
    claimToken,
    processingTtlMs = 120 * 1000,
    nowMs = Date.now()
  }) {
    const cleanKey = String(cacheKey);
    const cleanFp = String(payloadFingerprint || '');
    const cleanToken = String(claimToken || '');
    const expiresAt = nowMs + Math.max(1000, Number(processingTtlMs) || 120 * 1000);

    await expireStaleReservations(nowMs);

    try {
      await db.batch([
        // Bersihkan entri terminal yang sudah melewati TTL
        db
          .prepare("DELETE FROM ai_idempotency_cache WHERE expires_at <= ? AND status IN ('completed', 'failed')")
          .bind(nowMs),
        // Jika baris 'processing' sudah kedaluwarsa TANPA reservasi dispatched/pending, bersihkan agar bisa diclaim ulang;
        // jika terikat reservasi dispatched/pending_reconciliation, promosikan ke 'pending_reconciliation'.
        db
          .prepare(
            `UPDATE ai_idempotency_cache
             SET status = 'pending_reconciliation',
                 http_status = 409,
                 updated_at = ?,
                 expires_at = MAX(expires_at, ?)
             WHERE expires_at <= ? AND status = 'processing'
               AND reservation_id IN (
                 SELECT id FROM ai_budget_reservations WHERE status IN ('dispatched', 'pending_reconciliation')
               )`
          )
          .bind(nowMs, nowMs + PENDING_RECONCILIATION_IDEM_TTL_MS, nowMs),
        db
          .prepare(
            `DELETE FROM ai_idempotency_cache
             WHERE expires_at <= ? AND status = 'processing'
               AND (
                 reservation_id IS NULL OR
                 reservation_id NOT IN (
                   SELECT id FROM ai_budget_reservations WHERE status IN ('dispatched', 'pending_reconciliation')
                 )
               )`
          )
          .bind(nowMs)
      ]);

      const insertRes = await db
        .prepare(
          `INSERT INTO ai_idempotency_cache (
             cache_key, actor_key, payload_fingerprint, status, http_status,
             reservation_id, response_json, claim_token, created_at, updated_at, expires_at
           ) VALUES (?, ?, ?, 'processing', 202, NULL, ?, ?, ?, ?, ?)
           ON CONFLICT(cache_key) DO NOTHING`
        )
        .bind(
          cleanKey,
          String(actorKey || 'local').slice(0, 128),
          cleanFp,
          JSON.stringify({ ok: false, code: 'IDEMPOTENCY_IN_PROGRESS', status: 'processing' }),
          cleanToken,
          nowMs,
          nowMs,
          expiresAt
        )
        .run();

      if (Number((insertRes && insertRes.meta && insertRes.meta.changes) || 0) === 1) {
        return { claimed: true, status: 'processing', claimToken: cleanToken };
      }

      const existing = await db
        .prepare('SELECT * FROM ai_idempotency_cache WHERE cache_key = ?')
        .bind(cleanKey)
        .first();

      if (!existing) {
        // Coba sekali lagi jika pembersih paralel baru menghapus baris kedaluwarsa tepat saat INSERT
        const retryRes = await db
          .prepare(
            `INSERT INTO ai_idempotency_cache (
               cache_key, actor_key, payload_fingerprint, status, http_status,
               reservation_id, response_json, claim_token, created_at, updated_at, expires_at
             ) VALUES (?, ?, ?, 'processing', 202, NULL, ?, ?, ?, ?, ?)
             ON CONFLICT(cache_key) DO NOTHING`
          )
          .bind(
            cleanKey,
            String(actorKey || 'local').slice(0, 128),
            cleanFp,
            JSON.stringify({ ok: false, code: 'IDEMPOTENCY_IN_PROGRESS', status: 'processing' }),
            cleanToken,
            nowMs,
            nowMs,
            expiresAt
          )
          .run();
        if (Number((retryRes && retryRes.meta && retryRes.meta.changes) || 0) === 1) {
          return { claimed: true, status: 'processing', claimToken: cleanToken };
        }
      }

      const row = existing || await db.prepare('SELECT * FROM ai_idempotency_cache WHERE cache_key = ?').bind(cleanKey).first();
      if (!row) {
        return { claimed: false, status: 'processing', httpStatus: 409, code: 'IDEMPOTENCY_IN_PROGRESS', response: null };
      }
      if (row.payload_fingerprint && cleanFp && row.payload_fingerprint !== cleanFp) {
        return {
          claimed: false,
          conflict: 'PAYLOAD_MISMATCH',
          status: row.status,
          expectedFingerprint: row.payload_fingerprint,
          receivedFingerprint: cleanFp
        };
      }
      return {
        claimed: false,
        status: row.status || 'completed',
        httpStatus: Number(row.http_status || (row.status === 'completed' ? 200 : 409)),
        reservationId: row.reservation_id || null,
        response: redactIdempotencyResponsePayload(safeJsonParse(row.response_json, null))
      };
    } catch (err) {
      throw makeControlStoreError('Gagal melakukan klaim idempotency atomik pada AI_CONTROL_DB.', err);
    }
  }

  async function attachIdempotencyReservation({ cacheKey, claimToken, reservationId, nowMs = Date.now() }) {
    if (!cacheKey || !claimToken || !reservationId) return { ok: false };
    try {
      await db
        .prepare(
          `UPDATE ai_idempotency_cache
           SET reservation_id = ?, updated_at = ?
           WHERE cache_key = ? AND claim_token = ?`
        )
        .bind(reservationId, nowMs, String(cacheKey), String(claimToken))
        .run();
      return { ok: true };
    } catch (err) {
      throw makeControlStoreError('Gagal menautkan reservationId pada klaim idempotency AI_CONTROL_DB.', err);
    }
  }

  async function finalizeIdempotencyClaim({
    cacheKey,
    claimToken,
    status = 'completed',
    httpStatus = 200,
    reservationId = null,
    responseObj,
    ttlMs = 8000,
    nowMs = Date.now()
  }) {
    if (!cacheKey || !claimToken) return { ok: false };
    const cleanStatus = IDEMPOTENCY_STATUSES.includes(status) ? status : 'completed';
    const effectiveTtl = cleanStatus === 'pending_reconciliation'
      ? Math.max(PENDING_RECONCILIATION_IDEM_TTL_MS, Number(ttlMs) || 8000)
      : Math.max(1000, Number(ttlMs) || 8000);
    const expiresAt = nowMs + effectiveTtl;
    const redactedResponse = redactIdempotencyResponsePayload(responseObj || {});
    try {
      const res = await db
        .prepare(
          `UPDATE ai_idempotency_cache
           SET status = ?,
               http_status = ?,
               reservation_id = COALESCE(?, reservation_id),
               response_json = ?,
               updated_at = ?,
               expires_at = ?
           WHERE cache_key = ? AND claim_token = ?`
        )
        .bind(
          cleanStatus,
          Number(httpStatus) || 200,
          reservationId || null,
          JSON.stringify(redactedResponse),
          nowMs,
          expiresAt,
          String(cacheKey),
          String(claimToken)
        )
        .run();
      return { ok: Number((res && res.meta && res.meta.changes) || 0) === 1, status: cleanStatus };
    } catch (err) {
      throw makeControlStoreError('Gagal memfinalisasi klaim idempotency pada AI_CONTROL_DB.', err);
    }
  }

  async function getIdempotency(cacheKey, nowMs = Date.now()) {
    try {
      const row = await db
        .prepare('SELECT status, payload_fingerprint, http_status, response_json, expires_at FROM ai_idempotency_cache WHERE cache_key = ?')
        .bind(String(cacheKey))
        .first();
      if (!row) return null;
      if (Number(row.expires_at) <= nowMs && ['completed', 'failed'].includes(row.status)) {
        await db.prepare('DELETE FROM ai_idempotency_cache WHERE cache_key = ?').bind(String(cacheKey)).run();
        return null;
      }
      return redactIdempotencyResponsePayload(safeJsonParse(row.response_json, null));
    } catch (err) {
      throw makeControlStoreError('Gagal membaca cache idempotency dari AI_CONTROL_DB.', err);
    }
  }

  async function setIdempotency(cacheKey, responseObj, ttlMs = 8000, nowMs = Date.now(), extra = {}) {
    const expiresAt = nowMs + Math.max(1000, Number(ttlMs) || 8000);
    const status = IDEMPOTENCY_STATUSES.includes(extra.status) ? extra.status : 'completed';
    const httpStatus = Number(extra.httpStatus || 200);
    const fp = String(extra.payloadFingerprint || '');
    const redactedResponse = redactIdempotencyResponsePayload(responseObj || {});
    try {
      await db.batch([
        db.prepare("DELETE FROM ai_idempotency_cache WHERE expires_at <= ? AND status IN ('completed', 'failed')").bind(nowMs),
        db
          .prepare(
            `INSERT INTO ai_idempotency_cache (
               cache_key, actor_key, payload_fingerprint, status, http_status,
               reservation_id, response_json, claim_token, created_at, updated_at, expires_at
             )
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               payload_fingerprint = excluded.payload_fingerprint,
               status = excluded.status,
               http_status = excluded.http_status,
               reservation_id = excluded.reservation_id,
               response_json = excluded.response_json,
               updated_at = excluded.updated_at,
               expires_at = excluded.expires_at`
          )
          .bind(
            String(cacheKey),
            String(extra.actorKey || 'local').slice(0, 128),
            fp,
            status,
            httpStatus,
            extra.reservationId || null,
            JSON.stringify(redactedResponse),
            String(extra.claimToken || 'legacy'),
            nowMs,
            nowMs,
            expiresAt
          )
      ]);
      return { ok: true };
    } catch (err) {
      throw makeControlStoreError('Gagal menyimpan cache idempotency ke AI_CONTROL_DB.', err);
    }
  }

  async function checkAndIncrementRateLimit({ actorKey, maxRequests = 20, windowMs = 60000, nowMs = Date.now() }) {
    const safeWindow = Math.max(1000, Number(windowMs) || 60000);
    const windowStart = Math.floor(nowMs / safeWindow) * safeWindow;
    const expiresAt = windowStart + safeWindow;
    const key = String(actorKey || 'local').slice(0, 128);
    try {
      const results = await db.batch([
        db.prepare('DELETE FROM ai_rate_limits WHERE expires_at <= ?').bind(nowMs),
        db
          .prepare(
            `INSERT INTO ai_rate_limits (actor_key, window_start, count, expires_at)
             VALUES (?, ?, 1, ?)
             ON CONFLICT(actor_key, window_start) DO UPDATE SET
               count = ai_rate_limits.count + 1`
          )
          .bind(key, windowStart, expiresAt),
        db
          .prepare('SELECT count FROM ai_rate_limits WHERE actor_key = ? AND window_start = ?')
          .bind(key, windowStart)
      ]);
      const countRow = results && results[2] && results[2].results && results[2].results[0];
      const count = Number((countRow && countRow.count) || 1);
      if (count > maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil((expiresAt - nowMs) / 1000))
        };
      }
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - count),
        retryAfterSec: 0
      };
    } catch (err) {
      throw makeControlStoreError('Gagal menegakkan rate limit lintas instance pada AI_CONTROL_DB.', err);
    }
  }

  async function upsertVerifiedPricing({
    providerId,
    modelId,
    inputUsdPerMillion,
    outputUsdPerMillion,
    reasoningUsdPerMillion = null,
    contextLength = null,
    zdrSupported = null,
    upstreamProviders = null,
    zdrCatalogVerified = null,
    strictZdrSupported = null,
    safetyRetentionOnly = null,
    strictZdrProviders = null,
    safetyRetentionProviders = null,
    isDynamicRouter = false,
    isFreeTierVerified = false,
    source = 'provider_discovery_api',
    fetchedAt = null,
    ttlMs = 6 * 60 * 60 * 1000,
    nowMs = Date.now()
  }) {
    if (!providerId || !modelId) return { ok: false };
    const inRate = Number(inputUsdPerMillion);
    const outRate = Number(outputUsdPerMillion);
    if (!Number.isFinite(inRate) || !Number.isFinite(outRate) || inRate < 0 || outRate < 0) return { ok: false };
    const reasonRate = reasoningUsdPerMillion === null || reasoningUsdPerMillion === undefined
      ? null
      : (Number.isFinite(Number(reasoningUsdPerMillion)) ? Number(reasoningUsdPerMillion) : null);
    const parsedFetchedAt = fetchedAt ? Date.parse(fetchedAt) : NaN;
    const verifiedAtMs = Number.isFinite(parsedFetchedAt) ? parsedFetchedAt : nowMs;
    const expiresAt = nowMs + Math.max(60000, Number(ttlMs) || 6 * 60 * 60 * 1000);

    const SAFETY_RETENTION_SLUGS = new Set(['google-vertex', 'vertex']);
    const cleanStrictList = Array.isArray(strictZdrProviders)
      ? Array.from(new Set(strictZdrProviders.map((s) => String(s || '').trim().toLowerCase()).filter((s) => s && !SAFETY_RETENTION_SLUGS.has(s))))
      : null;
    const rawSafetyList = Array.isArray(safetyRetentionProviders)
      ? safetyRetentionProviders.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
      : [];
    if (Array.isArray(strictZdrProviders)) {
      for (const s of strictZdrProviders) {
        const slug = String(s || '').trim().toLowerCase();
        if (SAFETY_RETENTION_SLUGS.has(slug)) rawSafetyList.push(slug);
      }
    }
    const cleanSafetyList = rawSafetyList.length > 0 ? Array.from(new Set(rawSafetyList)) : null;

    const zdrCatalogVerifiedFlag = zdrCatalogVerified === true ? 1 : 0;
    const strictZdrSupportedFlag = strictZdrSupported === true
      ? 1
      : (strictZdrSupported === false ? 0 : (cleanStrictList && cleanStrictList.length > 0 && zdrCatalogVerifiedFlag === 1 ? 1 : 0));
    const safetyRetentionOnlyFlag = safetyRetentionOnly === true
      ? 1
      : (cleanSafetyList && cleanSafetyList.length > 0 && (!cleanStrictList || cleanStrictList.length === 0) ? 1 : 0);

    try {
      await db
        .prepare(
          `INSERT INTO ai_verified_pricing (
             provider_id, model_id, input_usd_per_million, output_usd_per_million,
             reasoning_usd_per_million, context_length, zdr_supported, upstream_providers_json,
             zdr_catalog_verified, strict_zdr_supported, safety_retention_only,
             strict_zdr_providers_json, safety_retention_providers_json,
             is_dynamic_router, is_free_tier_verified,
             source, verified_at, expires_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(provider_id, model_id) DO UPDATE SET
             input_usd_per_million = excluded.input_usd_per_million,
             output_usd_per_million = excluded.output_usd_per_million,
             reasoning_usd_per_million = excluded.reasoning_usd_per_million,
             context_length = excluded.context_length,
             zdr_supported = excluded.zdr_supported,
             upstream_providers_json = excluded.upstream_providers_json,
             zdr_catalog_verified = excluded.zdr_catalog_verified,
             strict_zdr_supported = excluded.strict_zdr_supported,
             safety_retention_only = excluded.safety_retention_only,
             strict_zdr_providers_json = excluded.strict_zdr_providers_json,
             safety_retention_providers_json = excluded.safety_retention_providers_json,
             is_dynamic_router = excluded.is_dynamic_router,
             is_free_tier_verified = excluded.is_free_tier_verified,
             source = excluded.source,
             verified_at = excluded.verified_at,
             expires_at = excluded.expires_at`
        )
        .bind(
          String(providerId),
          String(modelId),
          inRate,
          outRate,
          reasonRate,
          typeof contextLength === 'number' ? Math.round(contextLength) : null,
          typeof zdrSupported === 'boolean' ? (zdrSupported ? 1 : 0) : null,
          Array.isArray(upstreamProviders) ? JSON.stringify(upstreamProviders) : null,
          zdrCatalogVerifiedFlag,
          strictZdrSupportedFlag,
          safetyRetentionOnlyFlag,
          cleanStrictList ? JSON.stringify(cleanStrictList) : null,
          cleanSafetyList ? JSON.stringify(cleanSafetyList) : null,
          isDynamicRouter ? 1 : 0,
          isFreeTierVerified ? 1 : 0,
          String(source || 'provider_discovery_api').slice(0, 64),
          verifiedAtMs,
          expiresAt
        )
        .run();
      return { ok: true };
    } catch (err) {
      throw makeControlStoreError('Gagal menyimpan metadata tarif model terverifikasi ke AI_CONTROL_DB.', err);
    }
  }

  async function getVerifiedPricing(providerId, modelId, nowMs = Date.now()) {
    if (!providerId || !modelId) return null;
    try {
      const row = await db
        .prepare(
          `SELECT provider_id, model_id, input_usd_per_million, output_usd_per_million,
                  reasoning_usd_per_million, context_length, zdr_supported,
                  upstream_providers_json, zdr_catalog_verified, strict_zdr_supported,
                  safety_retention_only, strict_zdr_providers_json, safety_retention_providers_json,
                  is_dynamic_router, is_free_tier_verified, source, verified_at, expires_at
           FROM ai_verified_pricing
           WHERE provider_id = ? AND model_id = ? AND expires_at > ?`
        )
        .bind(String(providerId), String(modelId), nowMs)
        .first();
      if (!row) return null;
      const upstreamProviders = row.upstream_providers_json ? safeJsonParse(row.upstream_providers_json, null) : null;
      const strictZdrProviders = row.strict_zdr_providers_json ? safeJsonParse(row.strict_zdr_providers_json, []) : [];
      const safetyRetentionProviders = row.safety_retention_providers_json ? safeJsonParse(row.safety_retention_providers_json, []) : [];
      return {
        providerId: row.provider_id,
        modelId: row.model_id,
        input: Number(row.input_usd_per_million),
        output: Number(row.output_usd_per_million),
        reasoning: row.reasoning_usd_per_million === null || row.reasoning_usd_per_million === undefined
          ? null
          : Number(row.reasoning_usd_per_million),
        contextLength: row.context_length === null ? null : Number(row.context_length),
        zdrSupported: row.zdr_supported === null ? null : row.zdr_supported === 1,
        upstreamProviders,
        zdrCatalogVerified: row.zdr_catalog_verified === 1,
        strictZdrSupported: row.strict_zdr_supported === 1,
        safetyRetentionOnly: row.safety_retention_only === 1,
        strictZdrProviders: Array.isArray(strictZdrProviders) ? strictZdrProviders : [],
        safetyRetentionProviders: Array.isArray(safetyRetentionProviders) ? safetyRetentionProviders : [],
        isDynamicRouter: row.is_dynamic_router === 1,
        isFreeTierVerified: row.is_free_tier_verified === 1,
        source: row.source,
        fetchedAt: new Date(Number(row.verified_at)).toISOString(),
        verifiedAt: new Date(Number(row.verified_at)).toISOString(),
        expiresAt: new Date(Number(row.expires_at)).toISOString(),
        verifiedByServer: true
      };
    } catch (err) {
      throw makeControlStoreError('Gagal membaca tarif model terverifikasi dari AI_CONTROL_DB.', err);
    }
  }

  return {
    kind: 'd1_ai_control_db',
    isDistributed: true,
    expireStaleReservations,
    getEmergencyStop,
    setEmergencyStop,
    reserveBudgetAtomic,
    markReservationDispatched,
    markReservationPendingReconciliation,
    settleReservation,
    settleSmokeUsage,
    reconcileReservation,
    getReservation,
    getPendingReconciliations,
    recordLedgerEntry,
    getUsageSummary,
    getHistory,
    getLegacyExactSmokeActors,
    claimIdempotencyAtomic,
    attachIdempotencyReservation,
    finalizeIdempotencyClaim,
    getIdempotency,
    setIdempotency,
    checkAndIncrementRateLimit,
    upsertVerifiedPricing,
    getVerifiedPricing
  };
}

/* ---------- 2. Local Preview Store (Dev/Demo Mode ONLY — NOT Distributed Production) ---------- */

export function createLocalMemoryControlStore() {
  let emergencyStop = { active: false, updatedAt: null, updatedBy: null };
  const reservations = new Map();
  const ledger = [];
  const ledgerIds = new Set();
  const idempotency = new Map();
  const rateLimits = new Map();
  const verifiedPricing = new Map();

  function expireStaleReservations(nowMs = Date.now()) {
    let count = 0;
    for (const r of reservations.values()) {
      if (r.status === 'reserved' && r.expiresAt <= nowMs) {
        r.status = 'released';
        r.actualUsd = 0;
        r.estimatedUsd = 0;
        r.uncertainUsd = 0;
        r.settledAt = nowMs;
        r.resolutionNote = r.resolutionNote || 'expired_before_dispatch';
        count++;
      } else if (r.status === 'dispatched' && r.expiresAt <= nowMs) {
        r.status = 'pending_reconciliation';
        r.uncertainUsd = Math.max(
          roundUsd(r.uncertainUsd || 0),
          roundUsd(Math.max(0, r.reservedUsd - roundUsd(r.actualUsd || 0) - roundUsd(r.estimatedUsd || 0)))
        );
        r.resolutionNote = r.resolutionNote || 'dispatched_ttl_expired_recovery';
        count++;
      }
    }
    for (const rec of idempotency.values()) {
      if (rec.status === 'processing' && rec.reservationId) {
        const res = reservations.get(rec.reservationId);
        if (res && res.status === 'pending_reconciliation') {
          rec.status = 'pending_reconciliation';
          rec.httpStatus = 409;
          rec.updatedAt = nowMs;
          rec.expiresAt = Math.max(rec.expiresAt, nowMs + PENDING_RECONCILIATION_IDEM_TTL_MS);
        }
      }
    }
    return count;
  }

  function sumPeriod(fieldOrFn, key, nowMs) {
    let reserved = 0;
    let pendingReconcileUsd = 0;
    let pendingReconcileCount = 0;
    let dispatchedCount = 0;
    let actual = 0;
    let estimated = 0;
    for (const r of reservations.values()) {
      if (typeof fieldOrFn === 'function') {
        if (!fieldOrFn(r)) continue;
      } else if (fieldOrFn) {
        if (r[fieldOrFn] !== key) continue;
      }
      if (r.status === 'reserved' && r.expiresAt > nowMs) {
        reserved += r.reservedUsd;
      } else if (r.status === 'dispatched' || r.status === 'pending_reconciliation') {
        const hold = conservativePendingHold(r);
        reserved += hold;
        pendingReconcileUsd += hold;
        if (r.status === 'pending_reconciliation') pendingReconcileCount++;
        if (r.status === 'dispatched') dispatchedCount++;
      } else if (r.status === 'settled' || r.status === 'partial_failed') {
        actual += roundUsd(r.actualUsd || 0);
        estimated += roundUsd(r.estimatedUsd || 0);
      }
    }
    const committed = roundUsd(actual + estimated);
    return {
      reserved: roundUsd(reserved),
      pendingReconcileUsd: roundUsd(pendingReconcileUsd),
      pendingReconcileCount,
      dispatchedCount,
      actual: roundUsd(actual),
      estimated: roundUsd(estimated),
      committed,
      total: roundUsd(reserved + committed)
    };
  }

  return {
    kind: 'local_dev_memory',
    isDistributed: false,
    async expireStaleReservations(nowMs = Date.now()) {
      return expireStaleReservations(nowMs);
    },
    async getEmergencyStop() {
      return { ...emergencyStop, source: 'local_dev_memory' };
    },
    async setEmergencyStop({ active, updatedBy = 'author', nowMs = Date.now() } = {}) {
      emergencyStop = {
        active: Boolean(active),
        updatedAt: new Date(nowMs).toISOString(),
        updatedBy: String(updatedBy || 'author')
      };
      return {
        ok: true,
        active: emergencyStop.active,
        emergencyStop: emergencyStop.active,
        updatedAt: emergencyStop.updatedAt,
        updatedBy: emergencyStop.updatedBy,
        source: 'local_dev_memory',
        upstreamCancellationNotice:
          'Emergency Stop menolak permintaan baru dan menghentikan tahap workflow berikutnya. Panggilan upstream yang sudah dikirim dan diterima provider tidak dapat dijamin batal.'
      };
    },
    async reserveBudgetAtomic({
      reservationId,
      actorKey,
      workflowId,
      providerId,
      dayKey,
      monthKey,
      experimentKey = DEFAULT_EXPERIMENT_KEY,
      reservedUsd,
      estimatedUsd,
      dailyLimitUsd,
      monthlyLimitUsd,
      experimentLimitUsd,
      globalLifetimeLimitUsd = 5.0,
      isSmokeTest = false,
      smokeLimitUsd = 0.05,
      authorizedModels = null,
      idempotencyCacheKey = null,
      idempotencyKey = null,
      exactSmokeApproval = null,
      ttlMs = DEFAULT_RESERVATION_TTL_MS,
      nowMs = Date.now()
    }) {
      expireStaleReservations(nowMs);
      const periods = getBudgetPeriodKeys(nowMs, experimentKey);
      const dk = dayKey || periods.dayKey;
      const mk = monthKey || periods.monthKey;
      const ek = experimentKey || periods.experimentKey;
      const cleanReserved = roundUsd(reservedUsd !== undefined ? reservedUsd : estimatedUsd);
      const cleanDaily = Math.min(1.0, roundUsd(dailyLimitUsd !== undefined ? dailyLimitUsd : 1.0));
      const cleanGlobal = Math.min(5.0, roundUsd(globalLifetimeLimitUsd !== undefined && globalLifetimeLimitUsd !== null ? globalLifetimeLimitUsd : 5.0));
      const cleanMonthly = Math.min(5.0, roundUsd(monthlyLimitUsd !== undefined ? monthlyLimitUsd : 5.0));
      const cleanExp = Math.min(5.0, roundUsd(experimentLimitUsd !== undefined ? experimentLimitUsd : 5.0));
      const cleanSmoke = Math.min(0.05, roundUsd(smokeLimitUsd !== undefined && smokeLimitUsd !== null ? smokeLimitUsd : 0.05));
      const idemKey = idempotencyCacheKey || idempotencyKey || null;
      if (exactSmokeApproval && [...reservations.values()].some(reservation =>
        reservation.exactSmokeApprovalHash === exactSmokeApproval.hash
      )) {
        return { ok: false, code: 'EXACT_SMOKE_APPROVAL_CONSUMED', reason: 'Exact smoke approval has already authorized a reservation.' };
      }

      const d = sumPeriod('dayKey', dk, nowMs);
      const m = sumPeriod('monthKey', mk, nowMs);
      const e = sumPeriod('experimentKey', ek, nowMs);
      const g = sumPeriod(null, null, nowMs);
      const s = sumPeriod((r) => Boolean(r.isSmokeTest), null, nowMs);
      const snap = {
        dayKey: dk,
        monthKey: mk,
        experimentKey: ek,
        dailyReservedUsd: d.reserved,
        dailyActualSpendUsd: d.actual,
        dailyEstimatedSpendUsd: d.estimated,
        dailyPendingReconciliationUsd: d.pendingReconcileUsd,
        dailyPendingReconciliationCount: d.pendingReconcileCount,
        dailyDispatchedCount: d.dispatchedCount,
        dailyCommittedSpendUsd: d.committed,
        dailyCommittedPlusReservedUsd: d.total,
        monthlyReservedUsd: m.reserved,
        monthlyActualSpendUsd: m.actual,
        monthlyEstimatedSpendUsd: m.estimated,
        monthlyPendingReconciliationUsd: m.pendingReconcileUsd,
        monthlyCommittedSpendUsd: m.committed,
        monthlyCommittedPlusReservedUsd: m.total,
        experimentReservedUsd: e.reserved,
        experimentActualSpendUsd: e.actual,
        experimentEstimatedSpendUsd: e.estimated,
        experimentPendingReconciliationUsd: e.pendingReconcileUsd,
        experimentPendingReconciliationCount: e.pendingReconcileCount,
        experimentDispatchedCount: e.dispatchedCount,
        experimentCommittedSpendUsd: e.committed,
        experimentCommittedPlusReservedUsd: e.total,
        globalLifetimeReservedUsd: g.reserved,
        globalLifetimeActualSpendUsd: g.actual,
        globalLifetimeEstimatedSpendUsd: g.estimated,
        globalLifetimePendingReconciliationUsd: g.pendingReconcileUsd,
        globalLifetimePendingReconciliationCount: g.pendingReconcileCount,
        globalLifetimeDispatchedCount: g.dispatchedCount,
        globalLifetimeCommittedSpendUsd: g.committed,
        globalLifetimeCommittedPlusReservedUsd: g.total,
        smokeReservedUsd: s.reserved,
        smokeActualSpendUsd: s.actual,
        smokeEstimatedSpendUsd: s.estimated,
        smokePendingReconciliationUsd: s.pendingReconcileUsd,
        smokeCommittedSpendUsd: s.committed,
        smokeCommittedPlusReservedUsd: s.total,
        smokeCumulativeUsd: s.total
      };
      if (emergencyStop.active) return { ok: false, code: 'EMERGENCY_STOP_ACTIVE', reason: 'EMERGENCY_STOP_ACTIVE', snapshot: snap, emergencyStop: true };
      if (isSmokeTest && s.total + cleanReserved > cleanSmoke + 1e-9) return { ok: false, code: 'SMOKE_LIMIT_EXCEEDED', reason: 'SMOKE_LIMIT_EXCEEDED', snapshot: snap };
      if (d.total + cleanReserved > cleanDaily + 1e-9) return { ok: false, code: 'DAILY_LIMIT_EXCEEDED', reason: 'DAILY_LIMIT_EXCEEDED', snapshot: snap };
      if (g.total + cleanReserved > cleanGlobal + 1e-9) return { ok: false, code: 'GLOBAL_LIFETIME_LIMIT_EXCEEDED', reason: 'GLOBAL_LIFETIME_LIMIT_EXCEEDED', snapshot: snap };
      if (e.total + cleanReserved > cleanExp + 1e-9) return { ok: false, code: 'EXPERIMENT_LIMIT_EXCEEDED', reason: 'EXPERIMENT_LIMIT_EXCEEDED', snapshot: snap };
      if (m.total + cleanReserved > cleanMonthly + 1e-9) return { ok: false, code: 'MONTHLY_LIMIT_EXCEEDED', reason: 'MONTHLY_LIMIT_EXCEEDED', snapshot: snap };

      const expiresAt = nowMs + Math.max(250, Number(ttlMs) || DEFAULT_RESERVATION_TTL_MS);
      reservations.set(reservationId, {
        id: reservationId,
        actorKey,
        workflowId,
        providerId,
        dayKey: dk,
        monthKey: mk,
        experimentKey: ek,
        reservedUsd: cleanReserved,
        actualUsd: null,
        estimatedUsd: null,
        uncertainUsd: 0,
        lateSettlementUsd: 0,
        isSmokeTest: Boolean(isSmokeTest),
        authorizedModels: Array.isArray(authorizedModels) ? [...authorizedModels] : null,
        status: 'reserved',
        stagesCompleted: 0,
        dispatchCount: 0,
        lastStageIndex: 0,
        stageLedger: null,
        reconciliationKey: null,
        reconciliationFingerprint: null,
        resolutionNote: null,
        idempotencyCacheKey: idemKey || null,
        exactSmokeApprovalHash: exactSmokeApproval?.hash || null,
        createdAt: nowMs,
        dispatchedAt: null,
        expiresAt,
        settledAt: null
      });
      return {
        ok: true,
        reservationId,
        status: 'reserved',
        reservedUsd: cleanReserved,
        expiresAt,
        dayKey: dk,
        monthKey: mk,
        experimentKey: ek,
        isSmokeTest: Boolean(isSmokeTest),
        reservation: {
          id: reservationId,
          status: 'reserved',
          reserved_usd: cleanReserved,
          expires_at: new Date(expiresAt).toISOString()
        }
      };
    },
    async markReservationDispatched({
      reservationId,
      stageIndex = 0,
      idempotencyCacheKey = null,
      extendTtlMs = 0,
      nowMs = Date.now()
    }) {
      const rec = reservations.get(reservationId);
      if (!rec) return { ok: false, dispatched: false };
      if (rec.status !== 'dispatched' && !(rec.status === 'reserved' && rec.expiresAt > nowMs)) {
        return { ok: false, dispatched: false };
      }
      rec.status = 'dispatched';
      if (!rec.dispatchedAt) rec.dispatchedAt = nowMs;
      rec.dispatchCount = (rec.dispatchCount || 0) + 1;
      rec.lastStageIndex = Math.max(rec.lastStageIndex || 0, Number(stageIndex) || 0);
      if (!rec.idempotencyCacheKey && idempotencyCacheKey) rec.idempotencyCacheKey = idempotencyCacheKey;
      if (extendTtlMs > 0) rec.expiresAt = Math.max(rec.expiresAt, nowMs + extendTtlMs);
      return { ok: true, dispatched: true, status: 'dispatched' };
    },
    async markReservationPendingReconciliation({
      reservationId,
      actualUsd = 0,
      estimatedUsd = 0,
      uncertainUsd = null,
      stagesCompleted = 0,
      stageLedger = null,
      resolutionNote = 'upstream_uncertain_after_dispatch',
      nowMs = Date.now()
    }) {
      const rec = reservations.get(reservationId);
      if (!rec) return { ok: false, updated: false, code: 'RESERVATION_NOT_FOUND' };
      if (['settled', 'partial_failed', 'released'].includes(rec.status)) {
        return { ok: true, updated: false, alreadySettled: true, status: rec.status };
      }
      if (!['dispatched', 'pending_reconciliation'].includes(rec.status)) {
        return { ok: false, updated: false };
      }
      const act = roundUsd(actualUsd);
      const est = roundUsd(estimatedUsd);
      const calcUnc = uncertainUsd !== null && uncertainUsd !== undefined
        ? roundUsd(uncertainUsd)
        : roundUsd(Math.max(0, rec.reservedUsd - act - est));
      rec.status = 'pending_reconciliation';
      rec.actualUsd = act;
      rec.estimatedUsd = est;
      rec.uncertainUsd = Math.max(roundUsd(rec.uncertainUsd || 0), calcUnc);
      rec.stagesCompleted = Math.max(rec.stagesCompleted || 0, Number(stagesCompleted) || 0);
      if (stageLedger) rec.stageLedger = stageLedger;
      rec.resolutionNote = resolutionNote;

      for (const idem of idempotency.values()) {
        if (idem.reservationId === reservationId) {
          idem.status = 'pending_reconciliation';
          idem.updatedAt = nowMs;
          idem.expiresAt = Math.max(idem.expiresAt, nowMs + PENDING_RECONCILIATION_IDEM_TTL_MS);
        }
      }
      return {
        ok: true,
        updated: true,
        status: 'pending_reconciliation',
        actualUsd: act,
        estimatedUsd: est,
        uncertainUsd: rec.uncertainUsd,
        conservativeHoldUsd: conservativePendingHold(rec)
      };
    },
    async getReservation(reservationId) {
      return formatReservationRow(reservations.get(reservationId) || null);
    },
    async settleReservation({
      reservationId,
      status = 'settled',
      actualUsd = null,
      estimatedUsd = null,
      uncertainUsd = 0,
      stagesCompleted = 0,
      stageLedger = null,
      reconciliationKey = null,
      resolutionNote = null,
      forceReconcileZero = false,
      isLateExecutionSettlement = false,
      nowMs = Date.now()
    }) {
      const rec = reservations.get(reservationId);
      if (!rec) return { ok: false, settled: false, code: 'RESERVATION_NOT_FOUND' };
      const safeStatus = ['settled', 'partial_failed', 'released', 'pending_reconciliation'].includes(status)
        ? status
        : 'settled';
      if (safeStatus === 'pending_reconciliation') {
        return await this.markReservationPendingReconciliation({
          reservationId,
          actualUsd: actualUsd ?? 0,
          estimatedUsd: estimatedUsd ?? 0,
          uncertainUsd,
          stagesCompleted,
          stageLedger,
          resolutionNote: resolutionNote || 'upstream_uncertain',
          nowMs
        });
      }

      const act = actualUsd === null || actualUsd === undefined ? 0 : roundUsd(actualUsd);
      const est = estimatedUsd === null || estimatedUsd === undefined ? 0 : roundUsd(estimatedUsd);

      if (isLateExecutionSettlement) {
        const prevAct = roundUsd(rec.actualUsd || 0);
        const prevEst = roundUsd(rec.estimatedUsd || 0);
        const deltaLate = roundUsd(Math.max(0, act - prevAct));
        if (['reserved', 'dispatched', 'pending_reconciliation', 'released'].includes(rec.status)) {
          rec.status = safeStatus === 'released' ? 'settled' : safeStatus;
        }
        rec.actualUsd = Math.max(prevAct, act);
        rec.estimatedUsd = Math.max(prevEst, est);
        rec.uncertainUsd = 0;
        rec.lateSettlementUsd = roundUsd((rec.lateSettlementUsd || 0) + deltaLate);
        rec.stagesCompleted = Math.max(rec.stagesCompleted || 0, Number(stagesCompleted) || 0);
        if (stageLedger) rec.stageLedger = stageLedger;
        rec.resolutionNote = resolutionNote || 'late_execution_settlement';
        if (!rec.settledAt) rec.settledAt = nowMs;

        await this.recordLedgerEntry({
          id: `late_${reservationId}_${nowMs}`.slice(0, 128),
          reservationId,
          actorKey: rec.actorKey,
          chapterId: 'LATE_SETTLE',
          workflow: rec.workflowId,
          provider: rec.providerId,
          dayKey: rec.dayKey,
          monthKey: rec.monthKey,
          experimentKey: rec.experimentKey,
          status: 'RECONCILED_LATE_SETTLEMENT',
          actualUsd: rec.actualUsd,
          estimatedUsd: rec.estimatedUsd,
          uncertainUsd: 0,
          stageBreakdown: rec.stageLedger,
          costSource: rec.actualUsd > 0 && rec.estimatedUsd > 0
            ? 'mixed_actual_and_estimated'
            : (rec.actualUsd > 0 ? 'provider_reported_actual' : 'server_verified_token_estimate'),
          usageSource: 'late_settlement',
          note: `Late execution settlement (+${deltaLate.toFixed(6)} actual USD). ${resolutionNote || ''}`,
          createdAtMs: nowMs
        });
        return {
          ok: true,
          settled: true,
          lateSettlement: true,
          status: rec.status,
          actualUsd: rec.actualUsd,
          estimatedUsd: rec.estimatedUsd,
          lateDeltaUsd: deltaLate,
          reservation: formatReservationRow(rec)
        };
      }

      if (['settled', 'partial_failed', 'released'].includes(rec.status)) {
        return { ok: true, settled: false, alreadySettled: true, idempotent: true, status: rec.status, reservation: formatReservationRow(rec) };
      }
      if (safeStatus === 'released' && !forceReconcileZero && ['dispatched', 'pending_reconciliation'].includes(rec.status)) {
        return await this.markReservationPendingReconciliation({
          reservationId,
          actualUsd: rec.actualUsd ?? 0,
          estimatedUsd: rec.estimatedUsd ?? 0,
          stagesCompleted: Math.max(rec.stagesCompleted || 0, Number(stagesCompleted || 0)),
          stageLedger,
          resolutionNote: resolutionNote || 'blocked_unsafe_release_after_dispatch',
          nowMs
        });
      }
      rec.status = safeStatus;
      rec.actualUsd = safeStatus === 'released' ? 0 : Math.max(roundUsd(rec.actualUsd || 0), act);
      rec.estimatedUsd = safeStatus === 'released' ? 0 : Math.max(roundUsd(rec.estimatedUsd || 0), est);
      rec.uncertainUsd = roundUsd(uncertainUsd || 0);
      rec.stagesCompleted = Math.max(rec.stagesCompleted || 0, Number(stagesCompleted) || 0);
      if (stageLedger) rec.stageLedger = stageLedger;
      if (reconciliationKey) rec.reconciliationKey = reconciliationKey;
      if (!rec.reconciliationFingerprint) {
        rec.reconciliationFingerprint = buildReconciliationFingerprint({
          outcome: safeStatus,
          actualUsd: rec.actualUsd,
          estimatedUsd: rec.estimatedUsd,
          stagesCompleted: rec.stagesCompleted
        });
      }
      if (resolutionNote) rec.resolutionNote = resolutionNote;
      rec.settledAt = nowMs;
      return { ok: true, settled: true, idempotent: false, status: safeStatus, actualUsd: rec.actualUsd, estimatedUsd: rec.estimatedUsd };
    },
    async reconcileReservation({
      reservationId,
      reconciliationId = null,
      outcome = 'settled',
      actualUsd = 0,
      estimatedUsd = 0,
      stagesCompleted = null,
      stageLedger = null,
      note = '',
      idempotencyStatus = null,
      nowMs = Date.now()
    }) {
      if (!reservationId) {
        return { ok: false, httpStatus: 400, code: 'INVALID_RESERVATION_ID', error: 'reservationId wajib disertakan.' };
      }
      const rec = reservations.get(reservationId);
      if (!rec) return { ok: false, httpStatus: 404, code: 'RESERVATION_NOT_FOUND', error: 'Reservasi tidak ditemukan.' };
      const cleanOutcome = ['settled', 'partial_failed', 'released'].includes(outcome) ? outcome : 'settled';
      const cleanRecKey = String(reconciliationId || `reconcile_${reservationId}`).trim().slice(0, 128);
      const act = cleanOutcome === 'released' ? 0 : roundUsd(actualUsd);
      const est = cleanOutcome === 'released' ? 0 : roundUsd(estimatedUsd);
      const finalStages = stagesCompleted === null || stagesCompleted === undefined
        ? Number(rec.stagesCompleted || 0)
        : Math.max(0, Number(stagesCompleted) || 0);
      const incomingFp = buildReconciliationFingerprint({
        outcome: cleanOutcome,
        actualUsd: act,
        estimatedUsd: est,
        stagesCompleted: finalStages
      });

      if (['settled', 'partial_failed', 'released'].includes(rec.status)) {
        const existingFp = rec.reconciliationFingerprint || buildReconciliationFingerprint({
          outcome: rec.status,
          actualUsd: rec.actualUsd || 0,
          estimatedUsd: rec.estimatedUsd || 0,
          stagesCompleted: rec.stagesCompleted || 0
        });
        if (existingFp !== incomingFp) {
          return {
            ok: false,
            httpStatus: 409,
            code: 'RECONCILIATION_CONFLICT',
            error: 'Parameter rekonsiliasi bertentangan dengan hasil rekonsiliasi final sebelumnya.',
            expectedFingerprint: existingFp,
            receivedFingerprint: incomingFp,
            reservation: formatReservationRow(rec)
          };
        }
        return {
          ok: true,
          reconciled: false,
          alreadyReconciled: true,
          idempotent: true,
          status: rec.status,
          reconciliationId: rec.reconciliationKey || cleanRecKey,
          reservation: formatReservationRow(rec)
        };
      }

      if (rec.status === 'dispatched') {
        return {
          ok: false,
          httpStatus: 409,
          code: 'RESERVATION_STILL_IN_FLIGHT',
          error: 'Reservasi masih berstatus dispatched (sedang berjalan). Tunggu selesai atau transisi ke pending_reconciliation sebelum rekonsiliasi manual.',
          reservation: formatReservationRow(rec)
        };
      }

      const floorAct = roundUsd(rec.actualUsd || 0);
      const floorEst = roundUsd(rec.estimatedUsd || 0);
      const floorStages = Number(rec.stagesCompleted || 0);
      if (cleanOutcome === 'released' && (floorAct > 0 || floorEst > 0 || floorStages > 0)) {
        return {
          ok: false,
          httpStatus: 400,
          code: 'CONFIRMED_COST_CANNOT_RELEASE_TO_ZERO',
          error: 'Reservasi dengan stage atau biaya terkonfirmasi tidak dapat di-release ke $0.',
          reservation: formatReservationRow(rec)
        };
      }
      if (cleanOutcome !== 'released' && act + 1e-9 < floorAct) {
        return {
          ok: false,
          httpStatus: 400,
          code: 'ACTUAL_COST_CANNOT_BE_REDUCED',
          error: `actualUsd (${act}) tidak boleh lebih rendah dari biaya aktual terkonfirmasi (${floorAct}).`,
          reservation: formatReservationRow(rec)
        };
      }

      const finalAct = cleanOutcome === 'released' ? 0 : Math.max(floorAct, act);
      const finalEst = cleanOutcome === 'released' ? 0 : est;
      rec.status = cleanOutcome;
      rec.actualUsd = finalAct;
      rec.estimatedUsd = finalEst;
      rec.uncertainUsd = 0;
      rec.stagesCompleted = finalStages;
      if (stageLedger) rec.stageLedger = stageLedger;
      rec.reconciliationKey = cleanRecKey;
      rec.reconciliationFingerprint = incomingFp;
      rec.resolutionNote = note || 'Rekonsiliasi idempotent selesai.';
      rec.settledAt = nowMs;

      const finalIdemStatus = idempotencyStatus || (cleanOutcome === 'settled' ? 'completed' : 'failed');
      for (const idem of idempotency.values()) {
        if (idem.reservationId === reservationId && ['processing', 'pending_reconciliation'].includes(idem.status)) {
          idem.status = finalIdemStatus;
          idem.updatedAt = nowMs;
        }
      }
      await this.recordLedgerEntry({
        id: `rec_${reservationId}_${cleanRecKey}`.slice(0, 128),
        reservationId,
        actorKey: rec.actorKey,
        chapterId: 'RECONCILE',
        workflow: rec.workflowId,
        provider: rec.providerId,
        dayKey: rec.dayKey,
        monthKey: rec.monthKey,
        experimentKey: rec.experimentKey,
        status: `RECONCILED_${cleanOutcome.toUpperCase()}`,
        actualUsd: finalAct,
        estimatedUsd: finalEst,
        uncertainUsd: 0,
        stageBreakdown: rec.stageLedger,
        costSource: cleanOutcome === 'released'
          ? 'reconciled_zero_cost'
          : (finalAct > 0 && finalEst > 0 ? 'mixed_actual_and_estimated' : (finalAct > 0 ? 'provider_reported_actual' : 'server_verified_token_estimate')),
        usageSource: 'reconciled',
        note: rec.resolutionNote,
        createdAtMs: nowMs
      });
      return {
        ok: true,
        reconciled: true,
        alreadyReconciled: false,
        idempotent: false,
        status: cleanOutcome,
        reconciliationId: cleanRecKey,
        reservation: formatReservationRow(rec)
      };
    },
    async getPendingReconciliations(limit = 50, nowMs = Date.now()) {
      expireStaleReservations(nowMs);
      return Array.from(reservations.values())
        .filter((r) => r.status === 'dispatched' || r.status === 'pending_reconciliation')
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, limit)
        .map(formatReservationRow);
    },
    async recordLedgerEntry(entry) {
      if (ledgerIds.has(entry.id)) return { ok: true, idempotent: true };
      ledgerIds.add(entry.id);
      const nowMs = Number.isFinite(entry.createdAtMs) ? entry.createdAtMs : Date.now();
      const periods = getBudgetPeriodKeys(nowMs, entry.experimentKey || DEFAULT_EXPERIMENT_KEY);
      const act = entry.actualUsd ?? null;
      const est = entry.estimatedUsd ?? null;
      const unc = roundUsd(entry.uncertainUsd || 0);
      const actNum = roundUsd(act || 0);
      const estNum = roundUsd(est || 0);
      const totalCommitted = roundUsd(actNum + estNum);
      ledger.unshift({
        id: entry.id,
        reservationId: entry.reservationId || null,
        timestamp: new Date(nowMs).toISOString(),
        chapterId: entry.chapterId || 'SYSTEM',
        workflow: entry.workflow || entry.workflowId || 'unspecified',
        provider: entry.provider || entry.providerId || 'demo',
        modelId: entry.modelId || null,
        dayKey: entry.dayKey || periods.dayKey,
        monthKey: entry.monthKey || periods.monthKey,
        experimentKey: entry.experimentKey || periods.experimentKey,
        status: entry.status || 'UNKNOWN',
        tokens: Math.max(0, Math.round(Number(entry.actualInputTokens) || 0)) +
          Math.max(0, Math.round(Number(entry.actualOutputTokens) || 0)) +
          Math.max(0, Math.round(Number(entry.estimatedInputTokens) || 0)) +
          Math.max(0, Math.round(Number(entry.estimatedOutputTokens) || 0)),
        actualInputTokens: Math.max(0, Math.round(Number(entry.actualInputTokens) || 0)),
        actualOutputTokens: Math.max(0, Math.round(Number(entry.actualOutputTokens) || 0)),
        reasoningTokens: Math.max(0, Math.round(Number(entry.reasoningTokens) || 0)),
        estimatedInputTokens: Math.max(0, Math.round(Number(entry.estimatedInputTokens) || 0)),
        estimatedOutputTokens: Math.max(0, Math.round(Number(entry.estimatedOutputTokens) || 0)),
        actualUsd: act,
        estimatedUsd: est,
        uncertainUsd: unc,
        totalCommittedUsd: totalCommitted,
        stageBreakdown: entry.stageBreakdown || null,
        costSource: entry.costSource || 'none',
        usageSource: entry.usageSource || 'demo_mock',
        estimatedCost: unc > 0
          ? `$${totalCommitted.toFixed(4)} + $${unc.toFixed(4)} tertahan (pending_reconciliation)`
          : (actNum > 0 && estNum > 0
              ? `$${totalCommitted.toFixed(4)} ($${actNum.toFixed(4)} aktual + $${estNum.toFixed(4)} est)`
              : (act !== null && act !== undefined && actNum > 0
                  ? `$${actNum.toFixed(4)} (${entry.costSource === 'provider_reported_actual' ? 'aktual provider' : 'terhitung server'})`
                  : (est !== null && est !== undefined ? `$${estNum.toFixed(4)} (est)` : '$0.00'))),
        note: redactAuditText(entry.note || '', 480)
      });
      if (ledger.length > 200) ledger.length = 200;
      return { ok: true };
    },
    async getUsageSummary({ dayKey, monthKey, experimentKey = DEFAULT_EXPERIMENT_KEY, nowMs = Date.now() } = {}) {
      const periods = getBudgetPeriodKeys(nowMs, experimentKey);
      const dk = dayKey || periods.dayKey;
      const mk = monthKey || periods.monthKey;
      const ek = experimentKey || periods.experimentKey;
      expireStaleReservations(nowMs);
      const d = sumPeriod('dayKey', dk, nowMs);
      const m = sumPeriod('monthKey', mk, nowMs);
      const e = sumPeriod('experimentKey', ek, nowMs);
      const g = sumPeriod(null, null, nowMs);
      const s = sumPeriod((r) => Boolean(r.isSmokeTest), null, nowMs);
      let actualIn = 0; let actualOut = 0; let reasoning = 0; let estIn = 0; let estOut = 0;
      for (const l of ledger) {
        if (l.experimentKey !== ek) continue;
        actualIn += l.actualInputTokens || 0;
        actualOut += l.actualOutputTokens || 0;
        reasoning += l.reasoningTokens || 0;
        estIn += l.estimatedInputTokens || 0;
        estOut += l.estimatedOutputTokens || 0;
      }
      return {
        dayKey: dk,
        monthKey: mk,
        experimentKey: ek,
        dailyReservedUsd: d.reserved,
        dailyActualSpendUsd: d.actual,
        dailyEstimatedSpendUsd: d.estimated,
        dailyPendingReconciliationUsd: d.pendingReconcileUsd,
        dailyPendingReconciliationCount: d.pendingReconcileCount,
        dailyDispatchedCount: d.dispatchedCount,
        dailyCommittedSpendUsd: d.committed,
        dailyCommittedPlusReservedUsd: d.total,
        monthlyReservedUsd: m.reserved,
        monthlyActualSpendUsd: m.actual,
        monthlyEstimatedSpendUsd: m.estimated,
        monthlyPendingReconciliationUsd: m.pendingReconcileUsd,
        monthlyCommittedSpendUsd: m.committed,
        monthlyCommittedPlusReservedUsd: m.total,
        experimentReservedUsd: e.reserved,
        experimentActualSpendUsd: e.actual,
        experimentEstimatedSpendUsd: e.estimated,
        experimentPendingReconciliationUsd: e.pendingReconcileUsd,
        experimentPendingReconciliationCount: e.pendingReconcileCount,
        experimentDispatchedCount: e.dispatchedCount,
        experimentCommittedSpendUsd: e.committed,
        experimentCommittedPlusReservedUsd: e.total,
        globalLifetimeReservedUsd: g.reserved,
        globalLifetimeActualSpendUsd: g.actual,
        globalLifetimeEstimatedSpendUsd: g.estimated,
        globalLifetimePendingReconciliationUsd: g.pendingReconcileUsd,
        globalLifetimePendingReconciliationCount: g.pendingReconcileCount,
        globalLifetimeDispatchedCount: g.dispatchedCount,
        globalLifetimeCommittedSpendUsd: g.committed,
        globalLifetimeCommittedPlusReservedUsd: g.total,
        smokeReservedUsd: s.reserved,
        smokeActualSpendUsd: s.actual,
        smokeEstimatedSpendUsd: s.estimated,
        smokePendingReconciliationUsd: s.pendingReconcileUsd,
        smokeCommittedSpendUsd: s.committed,
        smokeCommittedPlusReservedUsd: s.total,
        smokeCumulativeUsd: s.total,
        actualInputTokens: actualIn,
        actualOutputTokens: actualOut,
        reasoningTokens: reasoning,
        estimatedInputTokens: estIn,
        estimatedOutputTokens: estOut,
        storeKind: 'local_dev_memory',
        isDistributed: false
      };
    },
    async getHistory(limit = 60) {
      return ledger.slice(0, Math.max(1, Math.min(200, Number(limit) || 60)));
    },
    async claimIdempotencyAtomic({
      cacheKey,
      actorKey = 'local',
      payloadFingerprint,
      claimToken,
      processingTtlMs = 120 * 1000,
      nowMs = Date.now()
    }) {
      expireStaleReservations(nowMs);
      const cleanKey = String(cacheKey);
      const cleanFp = String(payloadFingerprint || '');
      const cleanToken = String(claimToken || '');
      const existing = idempotency.get(cleanKey);
      if (existing) {
        if (existing.expiresAt <= nowMs && ['completed', 'failed'].includes(existing.status)) {
          idempotency.delete(cleanKey);
        } else if (existing.expiresAt <= nowMs && existing.status === 'processing') {
          const res = existing.reservationId ? reservations.get(existing.reservationId) : null;
          if (res && ['dispatched', 'pending_reconciliation'].includes(res.status)) {
            existing.status = 'pending_reconciliation';
            existing.httpStatus = 409;
            existing.expiresAt = Math.max(existing.expiresAt, nowMs + PENDING_RECONCILIATION_IDEM_TTL_MS);
          } else {
            idempotency.delete(cleanKey);
          }
        }
      }
      const cur = idempotency.get(cleanKey);
      if (!cur) {
        idempotency.set(cleanKey, {
          cacheKey: cleanKey,
          actorKey,
          payloadFingerprint: cleanFp,
          status: 'processing',
          httpStatus: 202,
          reservationId: null,
          claimToken: cleanToken,
          response: { ok: false, code: 'IDEMPOTENCY_IN_PROGRESS', status: 'processing' },
          createdAt: nowMs,
          updatedAt: nowMs,
          expiresAt: nowMs + Math.max(1000, Number(processingTtlMs) || 120000)
        });
        return { claimed: true, status: 'processing', claimToken: cleanToken };
      }
      if (cur.payloadFingerprint && cleanFp && cur.payloadFingerprint !== cleanFp) {
        return {
          claimed: false,
          conflict: 'PAYLOAD_MISMATCH',
          status: cur.status,
          expectedFingerprint: cur.payloadFingerprint,
          receivedFingerprint: cleanFp
        };
      }
      return {
        claimed: false,
        status: cur.status,
        httpStatus: cur.httpStatus,
        reservationId: cur.reservationId || null,
        response: cur.response
      };
    },
    async attachIdempotencyReservation({ cacheKey, claimToken, reservationId, nowMs = Date.now() }) {
      const rec = idempotency.get(String(cacheKey));
      if (!rec || rec.claimToken !== String(claimToken)) return { ok: false };
      rec.reservationId = reservationId;
      rec.updatedAt = nowMs;
      return { ok: true };
    },
    async finalizeIdempotencyClaim({
      cacheKey,
      claimToken,
      status = 'completed',
      httpStatus = 200,
      reservationId = null,
      responseObj,
      ttlMs = 8000,
      nowMs = Date.now()
    }) {
      const rec = idempotency.get(String(cacheKey));
      if (!rec || rec.claimToken !== String(claimToken)) return { ok: false };
      const cleanStatus = IDEMPOTENCY_STATUSES.includes(status) ? status : 'completed';
      const effectiveTtl = cleanStatus === 'pending_reconciliation'
        ? Math.max(PENDING_RECONCILIATION_IDEM_TTL_MS, Number(ttlMs) || 8000)
        : Math.max(1000, Number(ttlMs) || 8000);
      rec.status = cleanStatus;
      rec.httpStatus = Number(httpStatus) || 200;
      if (reservationId) rec.reservationId = reservationId;
      rec.response = redactIdempotencyResponsePayload(responseObj || {});
      rec.updatedAt = nowMs;
      rec.expiresAt = nowMs + effectiveTtl;
      return { ok: true, status: cleanStatus };
    },
    async getIdempotency(cacheKey, nowMs = Date.now()) {
      const rec = idempotency.get(String(cacheKey));
      if (!rec) return null;
      if (rec.expiresAt <= nowMs && ['completed', 'failed'].includes(rec.status)) {
        idempotency.delete(String(cacheKey));
        return null;
      }
      return rec.response;
    },
    async setIdempotency(cacheKey, responseObj, ttlMs = 8000, nowMs = Date.now(), extra = {}) {
      idempotency.set(String(cacheKey), {
        cacheKey: String(cacheKey),
        actorKey: extra.actorKey || 'local',
        payloadFingerprint: extra.payloadFingerprint || '',
        status: extra.status || 'completed',
        httpStatus: extra.httpStatus || 200,
        reservationId: extra.reservationId || null,
        claimToken: extra.claimToken || 'legacy',
        response: redactIdempotencyResponsePayload(responseObj || {}),
        createdAt: nowMs,
        updatedAt: nowMs,
        expiresAt: nowMs + Math.max(1000, Number(ttlMs) || 8000)
      });
      return { ok: true };
    },
    async checkAndIncrementRateLimit({ actorKey, maxRequests = 20, windowMs = 60000, nowMs = Date.now() }) {
      const safeWindow = Math.max(1000, Number(windowMs) || 60000);
      const windowStart = Math.floor(nowMs / safeWindow) * safeWindow;
      const expiresAt = windowStart + safeWindow;
      const k = `${String(actorKey || 'local')}:${windowStart}`;
      const prev = rateLimits.get(k) || 0;
      const next = prev + 1;
      rateLimits.set(k, next);
      if (next > maxRequests) {
        return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil((expiresAt - nowMs) / 1000)) };
      }
      return { allowed: true, remaining: Math.max(0, maxRequests - next), retryAfterSec: 0 };
    },
    async upsertVerifiedPricing(rec) {
      if (!rec || !rec.providerId || !rec.modelId) return { ok: false };
      const now = rec.nowMs || Date.now();
      const parsedFetchedAt = rec.fetchedAt ? Date.parse(rec.fetchedAt) : NaN;
      const verifiedAtMs = Number.isFinite(parsedFetchedAt) ? parsedFetchedAt : now;
      const expMs = now + Math.max(60000, Number(rec.ttlMs) || 6 * 60 * 60 * 1000);
      const SAFETY_RETENTION_SLUGS = new Set(['google-vertex', 'vertex']);
      const cleanStrictList = Array.isArray(rec.strictZdrProviders)
        ? Array.from(new Set(rec.strictZdrProviders.map((s) => String(s || '').trim().toLowerCase()).filter((s) => s && !SAFETY_RETENTION_SLUGS.has(s))))
        : [];
      const rawSafetyList = Array.isArray(rec.safetyRetentionProviders)
        ? rec.safetyRetentionProviders.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
        : [];
      if (Array.isArray(rec.strictZdrProviders)) {
        for (const s of rec.strictZdrProviders) {
          const slug = String(s || '').trim().toLowerCase();
          if (SAFETY_RETENTION_SLUGS.has(slug)) rawSafetyList.push(slug);
        }
      }
      const cleanSafetyList = Array.from(new Set(rawSafetyList));
      const zdrCatalogVerified = rec.zdrCatalogVerified === true;
      const strictZdrSupported = rec.strictZdrSupported === true
        ? true
        : (rec.strictZdrSupported === false ? false : (cleanStrictList.length > 0 && zdrCatalogVerified));
      const safetyRetentionOnly = rec.safetyRetentionOnly === true
        ? true
        : (cleanSafetyList.length > 0 && cleanStrictList.length === 0);

      verifiedPricing.set(`${rec.providerId}:${rec.modelId}`, {
        providerId: rec.providerId,
        modelId: rec.modelId,
        input: Number(rec.inputUsdPerMillion),
        output: Number(rec.outputUsdPerMillion),
        reasoning: rec.reasoningUsdPerMillion ?? null,
        contextLength: rec.contextLength ?? null,
        zdrSupported: rec.zdrSupported ?? null,
        upstreamProviders: rec.upstreamProviders ?? null,
        zdrCatalogVerified,
        strictZdrSupported,
        safetyRetentionOnly,
        strictZdrProviders: cleanStrictList,
        safetyRetentionProviders: cleanSafetyList,
        isDynamicRouter: Boolean(rec.isDynamicRouter),
        isFreeTierVerified: Boolean(rec.isFreeTierVerified),
        source: rec.source || 'provider_discovery_api',
        fetchedAt: new Date(verifiedAtMs).toISOString(),
        verifiedAt: new Date(verifiedAtMs).toISOString(),
        expiresAt: new Date(expMs).toISOString(),
        expiresAtMs: expMs,
        verifiedByServer: true
      });
      return { ok: true };
    },
    async getVerifiedPricing(providerId, modelId, nowMs = Date.now()) {
      const rec = verifiedPricing.get(`${providerId}:${modelId}`);
      if (!rec) return null;
      const exp = rec.expiresAtMs ?? Date.parse(rec.expiresAt || '');
      if (Number.isFinite(exp) && exp <= nowMs) return null;
      return rec;
    }
  };
}
