/*
 * THE WORLD STUDIO — Phase 5A Hardening: Distributed AI Control Store (SEC-01 & SEC-02)
 * Menyediakan penyimpanan strongly consistent berbasis Cloudflare D1 (binding AI_CONTROL_DB)
 * untuk:
 *   - Reservasi anggaran atomik lintas instance (harian $1, eksperimen $5, bulanan)
 *   - Pencatatan biaya aktual & biaya sebagian saat workflow gagal di tengah jalan
 *   - Pembersihan otomatis reservasi kedaluwarsa (stale reservations)
 *   - Global Emergency Stop lintas instance
 *   - Rate limiting & idempotency/deduplikasi lintas instance
 *   - Cache tarif model terverifikasi sisi server (hasil discovery / server env)
 *
 * Fail-closed: Live inference WAJIB menolak permintaan (503 AI_CONTROL_STORE_UNAVAILABLE)
 * bila AI_CONTROL_DB tidak tersedia atau mengalami kegagalan penyimpanan.
 */

export const DEFAULT_EXPERIMENT_KEY = 'exp_phase5';
export const DEFAULT_RESERVATION_TTL_MS = 90 * 1000;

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

function makeControlStoreError(message, cause = null) {
  const err = new Error(message || 'Penyimpanan kontrol anggaran AI (AI_CONTROL_DB) tidak tersedia.');
  err.code = 'AI_CONTROL_STORE_UNAVAILABLE';
  if (cause) err.cause = cause;
  return err;
}

/* ---------- 1. Strongly Consistent Cloudflare D1 Store (Production & Multi-Instance) ---------- */

export function createD1AiControlStore(db) {
  if (!db || typeof db.prepare !== 'function') {
    throw makeControlStoreError('Binding D1 AI_CONTROL_DB tidak valid atau belum dikonfigurasi.');
  }

  async function expireStaleReservations(nowMs = Date.now()) {
    try {
      const res = await db
        .prepare(
          "UPDATE ai_budget_reservations SET status = 'expired', settled_at = ? WHERE status = 'reserved' AND expires_at <= ?"
        )
        .bind(nowMs, nowMs)
        .run();
      return Number((res && res.meta && res.meta.changes) || 0);
    } catch (err) {
      throw makeControlStoreError('Gagal membersihkan reservasi anggaran kedaluwarsa pada AI_CONTROL_DB.', err);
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
      let parsed = {};
      try { parsed = JSON.parse(row.value_json || '{}'); } catch { parsed = {}; }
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

  async function readPeriodSpendSnapshot({ dayKey, monthKey, experimentKey, nowMs = Date.now() }) {
    try {
      const [dayRow, monthRow, expRow] = await db.batch([
        db
          .prepare(
            `SELECT
               COALESCE(SUM(CASE WHEN status = 'reserved' AND expires_at > ? THEN reserved_usd ELSE 0 END), 0) AS reserved_usd,
               COALESCE(SUM(CASE WHEN status IN ('settled', 'partial_failed') AND actual_usd IS NOT NULL THEN actual_usd ELSE 0 END), 0) AS actual_usd,
               COALESCE(SUM(CASE WHEN status IN ('settled', 'partial_failed') AND actual_usd IS NULL THEN COALESCE(estimated_usd, 0) ELSE 0 END), 0) AS estimated_usd
             FROM ai_budget_reservations
             WHERE day_key = ?`
          )
          .bind(nowMs, dayKey),
        db
          .prepare(
            `SELECT
               COALESCE(SUM(CASE WHEN status = 'reserved' AND expires_at > ? THEN reserved_usd ELSE 0 END), 0) AS reserved_usd,
               COALESCE(SUM(CASE WHEN status IN ('settled', 'partial_failed') AND actual_usd IS NOT NULL THEN actual_usd ELSE 0 END), 0) AS actual_usd,
               COALESCE(SUM(CASE WHEN status IN ('settled', 'partial_failed') AND actual_usd IS NULL THEN COALESCE(estimated_usd, 0) ELSE 0 END), 0) AS estimated_usd
             FROM ai_budget_reservations
             WHERE month_key = ?`
          )
          .bind(nowMs, monthKey),
        db
          .prepare(
            `SELECT
               COALESCE(SUM(CASE WHEN status = 'reserved' AND expires_at > ? THEN reserved_usd ELSE 0 END), 0) AS reserved_usd,
               COALESCE(SUM(CASE WHEN status IN ('settled', 'partial_failed') AND actual_usd IS NOT NULL THEN actual_usd ELSE 0 END), 0) AS actual_usd,
               COALESCE(SUM(CASE WHEN status IN ('settled', 'partial_failed') AND actual_usd IS NULL THEN COALESCE(estimated_usd, 0) ELSE 0 END), 0) AS estimated_usd
             FROM ai_budget_reservations
             WHERE experiment_key = ?`
          )
          .bind(nowMs, experimentKey)
      ]);
      const d = (dayRow && dayRow.results && dayRow.results[0]) || {};
      const m = (monthRow && monthRow.results && monthRow.results[0]) || {};
      const e = (expRow && expRow.results && expRow.results[0]) || {};
      return {
        dayKey,
        monthKey,
        experimentKey,
        dailyReservedUsd: roundUsd(d.reserved_usd),
        dailyActualSpendUsd: roundUsd(d.actual_usd),
        dailyEstimatedSpendUsd: roundUsd(d.estimated_usd),
        dailyCommittedPlusReservedUsd: roundUsd(Number(d.reserved_usd || 0) + Number(d.actual_usd || 0) + Number(d.estimated_usd || 0)),
        monthlyReservedUsd: roundUsd(m.reserved_usd),
        monthlyActualSpendUsd: roundUsd(m.actual_usd),
        monthlyEstimatedSpendUsd: roundUsd(m.estimated_usd),
        monthlyCommittedPlusReservedUsd: roundUsd(Number(m.reserved_usd || 0) + Number(m.actual_usd || 0) + Number(m.estimated_usd || 0)),
        experimentReservedUsd: roundUsd(e.reserved_usd),
        experimentActualSpendUsd: roundUsd(e.actual_usd),
        experimentEstimatedSpendUsd: roundUsd(e.estimated_usd),
        experimentCommittedPlusReservedUsd: roundUsd(Number(e.reserved_usd || 0) + Number(e.actual_usd || 0) + Number(e.estimated_usd || 0))
      };
    } catch (err) {
      throw makeControlStoreError('Gagal membaca ringkasan anggaran dari AI_CONTROL_DB.', err);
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
    dailyLimitUsd,
    monthlyLimitUsd,
    experimentLimitUsd,
    ttlMs = DEFAULT_RESERVATION_TTL_MS,
    nowMs = Date.now()
  }) {
    const cleanReserved = roundUsd(reservedUsd);
    const cleanDaily = roundUsd(dailyLimitUsd);
    const cleanMonthly = roundUsd(monthlyLimitUsd);
    const cleanExp = roundUsd(experimentLimitUsd);
    const expiresAt = nowMs + Math.max(5000, Number(ttlMs) || DEFAULT_RESERVATION_TTL_MS);

    await expireStaleReservations(nowMs);

    try {
      // Satu pernyataan INSERT...SELECT...WHERE atomik pada SQLite/D1.
      // SQLite menserialisasikan penulisan pada level DB sehingga dua instance paralel
      // tidak dapat menembus batas harian ($1), eksperimen ($5), bulanan, maupun Emergency Stop.
      const insertRes = await db
        .prepare(
          `INSERT INTO ai_budget_reservations (
             id, actor_key, workflow_id, provider_id, day_key, month_key, experiment_key,
             reserved_usd, actual_usd, estimated_usd, status, stages_completed, created_at, expires_at, settled_at
           )
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'reserved', 0, ?, ?, NULL
           WHERE NOT EXISTS (
             SELECT 1 FROM ai_control_state
             WHERE key = 'emergency_stop'
               AND (json_extract(value_json, '$.active') = 1 OR value_json LIKE '%"active":true%')
           )
           AND (
             COALESCE((
               SELECT SUM(
                 CASE
                   WHEN status = 'reserved' AND expires_at > ? THEN reserved_usd
                   WHEN status IN ('settled', 'partial_failed') THEN COALESCE(actual_usd, estimated_usd, 0)
                   ELSE 0
                 END
               )
               FROM ai_budget_reservations
               WHERE day_key = ?
             ), 0) + ? <= ? + 1e-9
           )
           AND (
             COALESCE((
               SELECT SUM(
                 CASE
                   WHEN status = 'reserved' AND expires_at > ? THEN reserved_usd
                   WHEN status IN ('settled', 'partial_failed') THEN COALESCE(actual_usd, estimated_usd, 0)
                   ELSE 0
                 END
               )
               FROM ai_budget_reservations
               WHERE experiment_key = ?
             ), 0) + ? <= ? + 1e-9
           )
           AND (
             COALESCE((
               SELECT SUM(
                 CASE
                   WHEN status = 'reserved' AND expires_at > ? THEN reserved_usd
                   WHEN status IN ('settled', 'partial_failed') THEN COALESCE(actual_usd, estimated_usd, 0)
                   ELSE 0
                 END
               )
               FROM ai_budget_reservations
               WHERE month_key = ?
             ), 0) + ? <= ? + 1e-9
           )`
        )
        .bind(
          reservationId,
          String(actorKey || 'local').slice(0, 128),
          String(workflowId || 'unspecified').slice(0, 64),
          String(providerId || 'openrouter').slice(0, 32),
          dayKey,
          monthKey,
          experimentKey,
          cleanReserved,
          nowMs,
          expiresAt,
          nowMs,
          dayKey,
          cleanReserved,
          cleanDaily,
          nowMs,
          experimentKey,
          cleanReserved,
          cleanExp,
          nowMs,
          monthKey,
          cleanReserved,
          cleanMonthly
        )
        .run();

      const changes = Number((insertRes && insertRes.meta && insertRes.meta.changes) || 0);
      if (changes === 1) {
        return {
          ok: true,
          reservationId,
          reservedUsd: cleanReserved,
          expiresAt,
          dayKey,
          monthKey,
          experimentKey
        };
      }

      // Diagnosis penyebab penolakan secara akurat setelah penolakan atomik
      const [estop, snap] = await Promise.all([
        getEmergencyStop(),
        readPeriodSpendSnapshot({ dayKey, monthKey, experimentKey, nowMs })
      ]);

      if (estop.active) {
        return { ok: false, reason: 'EMERGENCY_STOP_ACTIVE', snapshot: snap, emergencyStop: true };
      }
      if (snap.dailyCommittedPlusReservedUsd + cleanReserved > cleanDaily + 1e-9) {
        return { ok: false, reason: 'DAILY_LIMIT_EXCEEDED', snapshot: snap };
      }
      if (snap.experimentCommittedPlusReservedUsd + cleanReserved > cleanExp + 1e-9) {
        return { ok: false, reason: 'EXPERIMENT_LIMIT_EXCEEDED', snapshot: snap };
      }
      return { ok: false, reason: 'MONTHLY_LIMIT_EXCEEDED', snapshot: snap };
    } catch (err) {
      if (err && err.code === 'AI_CONTROL_STORE_UNAVAILABLE') throw err;
      throw makeControlStoreError('Gagal melakukan reservasi anggaran atomik pada AI_CONTROL_DB.', err);
    }
  }

  async function settleReservation({
    reservationId,
    status = 'settled',
    actualUsd = null,
    estimatedUsd = null,
    stagesCompleted = 0,
    nowMs = Date.now()
  }) {
    if (!reservationId) return { ok: true, settled: false };
    const safeStatus = ['settled', 'partial_failed', 'released', 'expired'].includes(status) ? status : 'settled';
    const act = actualUsd === null || actualUsd === undefined ? null : roundUsd(actualUsd);
    const est = estimatedUsd === null || estimatedUsd === undefined ? null : roundUsd(estimatedUsd);
    try {
      const res = await db
        .prepare(
          `UPDATE ai_budget_reservations
           SET status = ?,
               actual_usd = ?,
               estimated_usd = ?,
               stages_completed = ?,
               settled_at = ?
           WHERE id = ? AND status = 'reserved'`
        )
        .bind(safeStatus, act, est, Math.max(0, Number(stagesCompleted) || 0), nowMs, reservationId)
        .run();
      return { ok: true, settled: Number((res && res.meta && res.meta.changes) || 0) === 1, status: safeStatus };
    } catch (err) {
      throw makeControlStoreError('Gagal merekonsiliasi reservasi anggaran pada AI_CONTROL_DB.', err);
    }
  }

  async function recordLedgerEntry(entry) {
    const nowMs = Number.isFinite(entry.createdAtMs) ? entry.createdAtMs : Date.now();
    const periods = getBudgetPeriodKeys(nowMs, entry.experimentKey || DEFAULT_EXPERIMENT_KEY);
    try {
      await db
        .prepare(
          `INSERT INTO ai_ledger_entries (
             id, reservation_id, actor_key, chapter_id, workflow_id, provider_id, model_id,
             day_key, month_key, experiment_key, status,
             actual_input_tokens, actual_output_tokens, reasoning_tokens,
             estimated_input_tokens, estimated_output_tokens,
             actual_usd, estimated_usd, cost_source, usage_source, note, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
          String(entry.costSource || 'none').slice(0, 48),
          String(entry.usageSource || 'demo_mock').slice(0, 48),
          String(entry.note || '').slice(0, 500),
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
                  actual_usd, estimated_usd, cost_source, usage_source, note, created_at
           FROM ai_ledger_entries
           ORDER BY created_at DESC
           LIMIT ?`
        )
        .bind(safeLimit)
        .all();
      const rows = (res && res.results) || [];
      return rows.map((r) => ({
        id: r.id,
        reservationId: r.reservation_id,
        timestamp: new Date(Number(r.created_at)).toISOString(),
        chapterId: r.chapter_id,
        workflow: r.workflow_id,
        provider: r.provider_id,
        modelId: r.model_id,
        status: r.status,
        tokens: (Number(r.actual_input_tokens || 0) + Number(r.actual_output_tokens || 0)) ||
          (Number(r.estimated_input_tokens || 0) + Number(r.estimated_output_tokens || 0)),
        actualInputTokens: Number(r.actual_input_tokens || 0),
        actualOutputTokens: Number(r.actual_output_tokens || 0),
        reasoningTokens: Number(r.reasoning_tokens || 0),
        estimatedInputTokens: Number(r.estimated_input_tokens || 0),
        estimatedOutputTokens: Number(r.estimated_output_tokens || 0),
        actualUsd: r.actual_usd,
        estimatedUsd: r.estimated_usd,
        costSource: r.cost_source,
        usageSource: r.usage_source,
        estimatedCost: r.actual_usd !== null && r.actual_usd !== undefined
          ? `$${Number(r.actual_usd).toFixed(4)} (${r.cost_source === 'provider_reported_actual' ? 'aktual provider' : 'terhitung server'})`
          : (r.estimated_usd !== null && r.estimated_usd !== undefined ? `$${Number(r.estimated_usd).toFixed(4)} (est)` : '$0.00'),
        note: r.note || ''
      }));
    } catch (err) {
      throw makeControlStoreError('Gagal membaca riwayat aktivitas AI dari AI_CONTROL_DB.', err);
    }
  }

  async function getIdempotency(cacheKey, nowMs = Date.now()) {
    try {
      const row = await db
        .prepare('SELECT response_json, expires_at FROM ai_idempotency_cache WHERE cache_key = ?')
        .bind(String(cacheKey))
        .first();
      if (!row) return null;
      if (Number(row.expires_at) <= nowMs) {
        await db.prepare('DELETE FROM ai_idempotency_cache WHERE cache_key = ?').bind(String(cacheKey)).run();
        return null;
      }
      return JSON.parse(row.response_json);
    } catch (err) {
      throw makeControlStoreError('Gagal membaca cache idempotency dari AI_CONTROL_DB.', err);
    }
  }

  async function setIdempotency(cacheKey, responseObj, ttlMs = 8000, nowMs = Date.now()) {
    const expiresAt = nowMs + Math.max(1000, Number(ttlMs) || 8000);
    try {
      await db.batch([
        db.prepare('DELETE FROM ai_idempotency_cache WHERE expires_at <= ?').bind(nowMs),
        db
          .prepare(
            `INSERT INTO ai_idempotency_cache (cache_key, response_json, expires_at)
             VALUES (?, ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               response_json = excluded.response_json,
               expires_at = excluded.expires_at`
          )
          .bind(String(cacheKey), JSON.stringify(responseObj), expiresAt)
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
    source = 'provider_discovery_api',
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
    const expiresAt = nowMs + Math.max(60000, Number(ttlMs) || 6 * 60 * 60 * 1000);
    try {
      await db
        .prepare(
          `INSERT INTO ai_verified_pricing (
             provider_id, model_id, input_usd_per_million, output_usd_per_million,
             reasoning_usd_per_million, context_length, zdr_supported, upstream_providers_json,
             source, verified_at, expires_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(provider_id, model_id) DO UPDATE SET
             input_usd_per_million = excluded.input_usd_per_million,
             output_usd_per_million = excluded.output_usd_per_million,
             reasoning_usd_per_million = excluded.reasoning_usd_per_million,
             context_length = excluded.context_length,
             zdr_supported = excluded.zdr_supported,
             upstream_providers_json = excluded.upstream_providers_json,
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
          String(source || 'provider_discovery_api').slice(0, 64),
          nowMs,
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
                  upstream_providers_json, source, verified_at, expires_at
           FROM ai_verified_pricing
           WHERE provider_id = ? AND model_id = ? AND expires_at > ?`
        )
        .bind(String(providerId), String(modelId), nowMs)
        .first();
      if (!row) return null;
      let upstreamProviders = null;
      if (row.upstream_providers_json) {
        try { upstreamProviders = JSON.parse(row.upstream_providers_json); } catch { upstreamProviders = null; }
      }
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
        source: row.source,
        verifiedAt: new Date(Number(row.verified_at)).toISOString(),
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
    settleReservation,
    recordLedgerEntry,
    getUsageSummary,
    getHistory,
    getIdempotency,
    setIdempotency,
    checkAndIncrementRateLimit,
    upsertVerifiedPricing,
    getVerifiedPricing
  };
}

/* ---------- 2. Local Preview JSON Store (Dev/Demo Mode ONLY — NOT Distributed Production) ---------- */

export function createLocalMemoryControlStore() {
  let emergencyStop = { active: false, updatedAt: null, updatedBy: null };
  const reservations = new Map();
  const ledger = [];
  const idempotency = new Map();
  const rateLimits = new Map();
  const verifiedPricing = new Map();

  function expireStaleReservations(nowMs = Date.now()) {
    let count = 0;
    for (const r of reservations.values()) {
      if (r.status === 'reserved' && r.expiresAt <= nowMs) {
        r.status = 'expired';
        r.settledAt = nowMs;
        count++;
      }
    }
    return count;
  }

  function sumPeriod(field, key, nowMs) {
    let reserved = 0;
    let actual = 0;
    let estimated = 0;
    for (const r of reservations.values()) {
      if (r[field] !== key) continue;
      if (r.status === 'reserved' && r.expiresAt > nowMs) reserved += r.reservedUsd;
      else if (r.status === 'settled' || r.status === 'partial_failed') {
        if (r.actualUsd !== null && r.actualUsd !== undefined) actual += r.actualUsd;
        else if (r.estimatedUsd !== null && r.estimatedUsd !== undefined) estimated += r.estimatedUsd;
      }
    }
    return {
      reserved: roundUsd(reserved),
      actual: roundUsd(actual),
      estimated: roundUsd(estimated),
      total: roundUsd(reserved + actual + estimated)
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
      dailyLimitUsd,
      monthlyLimitUsd,
      experimentLimitUsd,
      ttlMs = DEFAULT_RESERVATION_TTL_MS,
      nowMs = Date.now()
    }) {
      expireStaleReservations(nowMs);
      const cleanReserved = roundUsd(reservedUsd);
      const d = sumPeriod('dayKey', dayKey, nowMs);
      const m = sumPeriod('monthKey', monthKey, nowMs);
      const e = sumPeriod('experimentKey', experimentKey, nowMs);
      const snap = {
        dayKey,
        monthKey,
        experimentKey,
        dailyReservedUsd: d.reserved,
        dailyActualSpendUsd: d.actual,
        dailyEstimatedSpendUsd: d.estimated,
        dailyCommittedPlusReservedUsd: d.total,
        monthlyReservedUsd: m.reserved,
        monthlyActualSpendUsd: m.actual,
        monthlyEstimatedSpendUsd: m.estimated,
        monthlyCommittedPlusReservedUsd: m.total,
        experimentReservedUsd: e.reserved,
        experimentActualSpendUsd: e.actual,
        experimentEstimatedSpendUsd: e.estimated,
        experimentCommittedPlusReservedUsd: e.total
      };
      if (emergencyStop.active) return { ok: false, reason: 'EMERGENCY_STOP_ACTIVE', snapshot: snap, emergencyStop: true };
      if (d.total + cleanReserved > roundUsd(dailyLimitUsd) + 1e-9) return { ok: false, reason: 'DAILY_LIMIT_EXCEEDED', snapshot: snap };
      if (e.total + cleanReserved > roundUsd(experimentLimitUsd) + 1e-9) return { ok: false, reason: 'EXPERIMENT_LIMIT_EXCEEDED', snapshot: snap };
      if (m.total + cleanReserved > roundUsd(monthlyLimitUsd) + 1e-9) return { ok: false, reason: 'MONTHLY_LIMIT_EXCEEDED', snapshot: snap };

      const expiresAt = nowMs + Math.max(5000, Number(ttlMs) || DEFAULT_RESERVATION_TTL_MS);
      reservations.set(reservationId, {
        id: reservationId,
        actorKey,
        workflowId,
        providerId,
        dayKey,
        monthKey,
        experimentKey,
        reservedUsd: cleanReserved,
        actualUsd: null,
        estimatedUsd: null,
        status: 'reserved',
        stagesCompleted: 0,
        createdAt: nowMs,
        expiresAt,
        settledAt: null
      });
      return { ok: true, reservationId, reservedUsd: cleanReserved, expiresAt, dayKey, monthKey, experimentKey };
    },
    async settleReservation({ reservationId, status = 'settled', actualUsd = null, estimatedUsd = null, stagesCompleted = 0, nowMs = Date.now() }) {
      const rec = reservations.get(reservationId);
      if (!rec || rec.status !== 'reserved') return { ok: true, settled: false };
      rec.status = status;
      rec.actualUsd = actualUsd === null || actualUsd === undefined ? null : roundUsd(actualUsd);
      rec.estimatedUsd = estimatedUsd === null || estimatedUsd === undefined ? null : roundUsd(estimatedUsd);
      rec.stagesCompleted = Math.max(0, Number(stagesCompleted) || 0);
      rec.settledAt = nowMs;
      return { ok: true, settled: true, status };
    },
    async recordLedgerEntry(entry) {
      const nowMs = Number.isFinite(entry.createdAtMs) ? entry.createdAtMs : Date.now();
      const periods = getBudgetPeriodKeys(nowMs, entry.experimentKey || DEFAULT_EXPERIMENT_KEY);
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
        tokens: (Number(entry.actualInputTokens || 0) + Number(entry.actualOutputTokens || 0)) ||
          (Number(entry.estimatedInputTokens || 0) + Number(entry.estimatedOutputTokens || 0)),
        actualInputTokens: Math.max(0, Math.round(Number(entry.actualInputTokens) || 0)),
        actualOutputTokens: Math.max(0, Math.round(Number(entry.actualOutputTokens) || 0)),
        reasoningTokens: Math.max(0, Math.round(Number(entry.reasoningTokens) || 0)),
        estimatedInputTokens: Math.max(0, Math.round(Number(entry.estimatedInputTokens) || 0)),
        estimatedOutputTokens: Math.max(0, Math.round(Number(entry.estimatedOutputTokens) || 0)),
        actualUsd: entry.actualUsd ?? null,
        estimatedUsd: entry.estimatedUsd ?? null,
        costSource: entry.costSource || 'none',
        usageSource: entry.usageSource || 'demo_mock',
        estimatedCost: entry.actualUsd !== null && entry.actualUsd !== undefined
          ? `$${Number(entry.actualUsd).toFixed(4)} (${entry.costSource === 'provider_reported_actual' ? 'aktual provider' : 'terhitung server'})`
          : (entry.estimatedUsd !== null && entry.estimatedUsd !== undefined ? `$${Number(entry.estimatedUsd).toFixed(4)} (est)` : '$0.00'),
        note: entry.note || ''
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
        dailyCommittedPlusReservedUsd: d.total,
        monthlyReservedUsd: m.reserved,
        monthlyActualSpendUsd: m.actual,
        monthlyEstimatedSpendUsd: m.estimated,
        monthlyCommittedPlusReservedUsd: m.total,
        experimentReservedUsd: e.reserved,
        experimentActualSpendUsd: e.actual,
        experimentEstimatedSpendUsd: e.estimated,
        experimentCommittedPlusReservedUsd: e.total,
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
    async getIdempotency(cacheKey, nowMs = Date.now()) {
      const rec = idempotency.get(String(cacheKey));
      if (!rec) return null;
      if (rec.expiresAt <= nowMs) {
        idempotency.delete(String(cacheKey));
        return null;
      }
      return rec.response;
    },
    async setIdempotency(cacheKey, responseObj, ttlMs = 8000, nowMs = Date.now()) {
      idempotency.set(String(cacheKey), { response: responseObj, expiresAt: nowMs + Math.max(1000, Number(ttlMs) || 8000) });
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
      verifiedPricing.set(`${rec.providerId}:${rec.modelId}`, {
        providerId: rec.providerId,
        modelId: rec.modelId,
        input: Number(rec.inputUsdPerMillion),
        output: Number(rec.outputUsdPerMillion),
        reasoning: rec.reasoningUsdPerMillion ?? null,
        contextLength: rec.contextLength ?? null,
        zdrSupported: rec.zdrSupported ?? null,
        upstreamProviders: rec.upstreamProviders ?? null,
        source: rec.source || 'provider_discovery_api',
        verifiedAt: new Date(rec.nowMs || Date.now()).toISOString(),
        expiresAt: (rec.nowMs || Date.now()) + (rec.ttlMs || 6 * 60 * 60 * 1000),
        verifiedByServer: true
      });
      return { ok: true };
    },
    async getVerifiedPricing(providerId, modelId, nowMs = Date.now()) {
      const rec = verifiedPricing.get(`${providerId}:${modelId}`);
      if (!rec || rec.expiresAt <= nowMs) return null;
      return rec;
    }
  };
}
