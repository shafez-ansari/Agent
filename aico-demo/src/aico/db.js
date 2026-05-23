import Database from 'better-sqlite3';

// Read-only AgentDB connection. The path is fixed at container start; if the
// file is missing we return an empty-state DB-shim so the API still responds.
const DB_PATH = process.env.AICO_DB_PATH || '/aico-state/memory.db';

let db = null;
let openErr = null;

function open() {
  if (db || openErr) return;
  try {
    db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
  } catch (e) {
    openErr = e;
  }
}

export function listNamespaces() {
  open();
  if (!db) return [];
  return db.prepare(
    `SELECT namespace, COUNT(*) AS count, MAX(updated_at) AS last_update
       FROM memory_entries
      WHERE status = 'active' AND namespace LIKE 'aico:%'
      GROUP BY namespace
      ORDER BY namespace`
  ).all();
}

export function listKeys(namespace, prefix = '') {
  open();
  if (!db) return [];
  const stmt = prefix
    ? db.prepare(`SELECT key, updated_at, length(content) AS bytes
                    FROM memory_entries
                   WHERE namespace = ? AND key LIKE ? AND status = 'active'
                   ORDER BY updated_at DESC LIMIT 200`)
    : db.prepare(`SELECT key, updated_at, length(content) AS bytes
                    FROM memory_entries
                   WHERE namespace = ? AND status = 'active'
                   ORDER BY updated_at DESC LIMIT 200`);
  return prefix ? stmt.all(namespace, prefix + '%') : stmt.all(namespace);
}

export function readEntry(namespace, key) {
  open();
  if (!db) return null;
  const row = db.prepare(
    `SELECT content, type, tags, metadata, created_at, updated_at, access_count
       FROM memory_entries WHERE namespace = ? AND key = ? AND status = 'active'`
  ).get(namespace, key);
  if (!row) return null;
  let parsed = row.content;
  try { parsed = JSON.parse(row.content); } catch {} // raw text if not JSON
  return {
    namespace,
    key,
    value: parsed,
    type: row.type,
    tags: tryJSON(row.tags, []),
    metadata: tryJSON(row.metadata, {}),
    created_at: row.created_at,
    updated_at: row.updated_at,
    access_count: row.access_count,
  };
}

export function recentEntries(limit = 50, sinceMs = 0) {
  open();
  if (!db) return [];
  const stmt = db.prepare(
    `SELECT namespace, key, type, updated_at, length(content) AS bytes
       FROM memory_entries
      WHERE namespace LIKE 'aico:%' AND status = 'active' AND updated_at > ?
      ORDER BY updated_at DESC
      LIMIT ?`
  );
  return stmt.all(sinceMs, limit);
}

export function stats() {
  open();
  if (!db) return { total: 0, namespaces: 0, error: openErr?.message || 'db not open' };
  const totals = db.prepare(
    `SELECT COUNT(*) AS total,
            COUNT(DISTINCT namespace) AS namespaces,
            SUM(length(content)) AS bytes
       FROM memory_entries WHERE status = 'active' AND namespace LIKE 'aico:%'`
  ).get();
  return { ...totals, db_path: DB_PATH };
}

function tryJSON(s, fallback) { try { return JSON.parse(s); } catch { return fallback; } }
