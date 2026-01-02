const Firebird = require("node-firebird");
const ISOLATION = Firebird.ISOLATION_READ_COMMITTED;

function attach(cfg) {
  return new Promise((resolve, reject) => {
    Firebird.attach(
      {
        host: cfg.host ?? "127.0.0.1",
        port: cfg.port ?? 3050,
        database: cfg.database,
        user: cfg.user ?? "SYSDBA",
        password: cfg.password ?? "masterkey",
        role: cfg.role ?? null,
        lowercase_keys: false
      },
      (err, db) => (err ? reject(err) : resolve(db))
    );
  });
}

function query(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, result) => (err ? reject(err) : resolve(result)));
  });
}

function startTransaction(db) {
  return new Promise((resolve, reject) => {
    db.transaction(ISOLATION, (err, tr) => (err ? reject(err) : resolve(tr)));
  });
}

function trQuery(tr, sql, params = []) {
  return new Promise((resolve, reject) => {
    tr.query(sql, params, (err, result) => (err ? reject(err) : resolve(result)));
  });
}

function commit(tr) {
  return new Promise((resolve, reject) => tr.commit((err) => (err ? reject(err) : resolve(true))));
}

function rollback(tr) {
  return new Promise((resolve) => tr.rollback(() => resolve(true)));
}

async function testConnection(cfg) {
  try {
    const db = await attach(cfg);
    const r = await query(db, "SELECT 1 AS OK FROM RDB$DATABASE");
    db.detach();
    return { ok: true, sample: r?.[0]?.OK ?? 1 };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e) };
  }
}

module.exports = { attach, query, startTransaction, trQuery, commit, rollback, testConnection };
