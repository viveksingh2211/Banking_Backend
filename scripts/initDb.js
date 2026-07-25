// Verifies the schema is applied to your Supabase Postgres.
// (To apply/refresh the schema, run: npm run db:push)
// Usage: npm run db:check
require("dotenv").config();
const { pool } = require("../src/config/db");

(async () => {
  try {
    const tables = ["users", "accounts", "beneficiaries", "transactions"];
    for (const table of tables) {
      const { rows } = await pool.query("select to_regclass($1) as t", [`public.${table}`]);
      if (!rows[0].t) {
        console.error(`[db:check] Table "${table}" is missing. Run: npm run db:push`);
        process.exitCode = 1;
        return;
      }
    }

    const fn = await pool.query("select 1 from pg_proc where proname = 'transfer_funds'");
    if (fn.rowCount === 0) {
      console.error("[db:check] transfer_funds() is missing. Run: npm run db:push");
      process.exitCode = 1;
      return;
    }

    console.log("[db:check] Schema and transfer_funds() are present ✔  You can run `npm run seed`.");
  } catch (err) {
    console.error("[db:check] Failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
