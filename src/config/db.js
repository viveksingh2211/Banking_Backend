// Direct Postgres connection pool to Supabase (uses DATABASE_URL).
// The server authenticates as the `postgres` role, which is not subject to
// RLS — so the backend has full access while the public anon/publishable key
// (bound by RLS) cannot read or write anything.
const { Pool } = require("pg");
const { databaseUrl } = require("./env");

const pool = new Pool({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false }, // Supabase requires TLS
  max: 10,
  idleTimeoutMillis: 30000,
});

pool.on("error", (err) => console.error("[db] idle client error:", err.message));

/** Run a parameterised query. Always use $1, $2 … — never string-interpolate. */
function query(text, params) {
  return pool.query(text, params);
}

/** Run fn inside a single BEGIN/COMMIT; ROLLBACK on any throw. */
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Boot check: reachable + schema applied? Reports clearly, never exits. */
async function checkConnection() {
  try {
    const { rows } = await pool.query("select to_regclass('public.users') as users");
    if (!rows[0].users) {
      console.error("[db] Connected, but tables are missing. Run `npm run db:push`.");
      return false;
    }
    console.log("[db] Connected to Supabase Postgres ✔");
    return true;
  } catch (err) {
    console.error("[db] Could not connect:", err.message);
    console.error("[db] Check DATABASE_URL in .env (password must be URL-encoded).");
    return false;
  }
}

module.exports = { pool, query, withTransaction, checkConnection };
