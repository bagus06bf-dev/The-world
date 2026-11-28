// All statements use the D1 primary. Never fall back to eventually consistent KV.
export function authStore(env) {
  if (!env.AUTH_DB) throw new Error('Missing AUTH_DB binding');
  const db = env.AUTH_DB;
  return {
    async create(key, value, expiresAt) {
      await db.batch([
        db.prepare(
          'DELETE FROM auth_records WHERE key IN (SELECT key FROM auth_records WHERE expires_at <= unixepoch() ORDER BY expires_at LIMIT 16)',
        ),
        db
          .prepare('INSERT INTO auth_records(key, value, expires_at) VALUES (?, ?, ?)')
          .bind(key, JSON.stringify(value), expiresAt),
      ]);
    },
    async read(key) {
      const row = await db
        .prepare('SELECT value FROM auth_records WHERE key = ? AND expires_at > unixepoch()')
        .bind(key)
        .first();
      return row ? JSON.parse(row.value) : null;
    },
    async inspect(key) {
      const row = await db
        .prepare('SELECT value, expires_at <= unixepoch() AS expired FROM auth_records WHERE key = ?')
        .bind(key)
        .first();
      return row ? { record: JSON.parse(row.value), expired: Boolean(row.expired) } : null;
    },
    async consume(key) {
      const result = await db
        .prepare('DELETE FROM auth_records WHERE key = ? AND expires_at > unixepoch()')
        .bind(key)
        .run();
      return result.meta.changes === 1;
    },
    async replace(key, nextKey, nextValue, expiresAt) {
      const result = await db
        .prepare(
          `UPDATE auth_records SET key = ?, value = ?, expires_at = ?
        WHERE key = ? AND expires_at > unixepoch()`,
        )
        .bind(nextKey, JSON.stringify(nextValue), expiresAt, key)
        .run();
      return result.meta.changes === 1;
    },
    async rotate(key, expectedId, nextId, expiresAt) {
      // A previously issued refresh token with a stale id revokes the entire family.
      const row = await db
        .prepare(
          `UPDATE auth_records SET
        value = CASE WHEN value = ? THEN ? ELSE 'null' END, expires_at = ?
        WHERE key = ? AND value != 'null' AND expires_at > unixepoch() RETURNING value`,
        )
        .bind(JSON.stringify(expectedId), JSON.stringify(nextId), expiresAt, key)
        .first();
      return row != null && JSON.parse(row.value) === nextId;
    },
  };
}
