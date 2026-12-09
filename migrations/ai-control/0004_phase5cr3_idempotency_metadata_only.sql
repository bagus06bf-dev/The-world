-- Clear legacy response content while preserving every claim, hold and ledger row.
UPDATE ai_idempotency_cache SET response_json = '{"fullResultAvailable":false}';
