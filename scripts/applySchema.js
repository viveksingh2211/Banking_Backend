// Applies schema.sql directly to Postgres (Supabase) over a pooled/direct
// connection. Uses DATABASE_URL (Supabase → Project Settings → Database →
// Connection string). Handy when you'd rather not paste into the SQL Editor.
// Usage: npm run db:push
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

(async () => {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("[db:push] DATABASE_URL is not set (see .env / .env.example).");
    process.exit(1);
  }

  const sql = fs.readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8");
  const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });

  try {
    await client.connect();
    await client.query(sql);

    const tables = await client.query(
      "select table_name from information_schema.tables where table_schema='public' order by table_name"
    );
    const fn = await client.query("select 1 from pg_proc where proname='transfer_funds'");
    console.log("[db:push] Applied ✔  tables:", tables.rows.map((r) => r.table_name).join(", "));
    console.log("[db:push] transfer_funds() present:", fn.rowCount > 0);
  } catch (err) {
    console.error("[db:push] Failed:", err.message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
})();
