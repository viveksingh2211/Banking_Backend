// Seeds 1 admin + 2 customers (with accounts, balances, beneficiaries, and one
// sample transfer) via a direct Postgres connection. Idempotent: truncates
// first and restarts identity so ids are deterministic (1, 2, 3 …).
// Usage: npm run seed   (run AFTER npm run db:push)
require("dotenv").config();
const bcrypt = require("bcryptjs");
const { pool } = require("../src/config/db");
const generateReferenceNo = require("../src/utils/generateReferenceNo");

const PASSWORD = "Passw0rd123"; // shared demo password for all seed users

(async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "truncate transactions, beneficiaries, accounts, users restart identity cascade"
    );

    const passwordHash = await bcrypt.hash(PASSWORD, 10);

    const insUser = (name, email, role, phone) =>
      client.query(
        `insert into users (name, email, password_hash, role, phone)
         values ($1, $2, $3, $4, $5) returning id`,
        [name, email, passwordHash, role, phone]
      );
    const insAccount = (userId, number, balance) =>
      client.query(
        `insert into accounts (user_id, account_number, balance)
         values ($1, $2, $3) returning id, account_number`,
        [userId, number, balance]
      );

    await insUser("Vault Admin", "admin@vault.local", "ADMIN", "+919000000001");

    const alice = (await insUser("Alice Kumar", "alice@vault.local", "CUSTOMER", "+919000000002")).rows[0];
    const aliceAcc = (await insAccount(alice.id, "400000000001", 48500.0)).rows[0];

    const bob = (await insUser("Bob Verma", "bob@vault.local", "CUSTOMER", "+919000000003")).rows[0];
    const bobAcc = (await insAccount(bob.id, "400000000002", 26500.0)).rows[0];

    const benBob = (
      await client.query(
        `insert into beneficiaries (user_id, name, account_number, bank_name, nickname)
         values ($1, 'Bob Verma', $2, 'Vault Bank', 'Bob') returning id`,
        [alice.id, bobAcc.account_number]
      )
    ).rows[0];
    await client.query(
      `insert into beneficiaries (user_id, name, account_number, bank_name, ifsc, nickname)
       values ($1, 'Landlord Properties', '99887766554433', 'External National Bank', 'EXTB0001234', 'Rent')`,
      [alice.id]
    );
    await client.query(
      `insert into beneficiaries (user_id, name, account_number, bank_name, nickname)
       values ($1, 'Alice Kumar', $2, 'Vault Bank', 'Alice')`,
      [bob.id, aliceAcc.account_number]
    );

    // One completed sample transfer: Alice → Bob, 1500.00 (balances already reflect it).
    await client.query(
      `insert into transactions
         (from_account_id, to_account_id, beneficiary_id, type, amount, status, reference_no, description, balance_after)
       values ($1, $2, $3, 'TRANSFER', 1500.00, 'SUCCESS', $4, 'Seed: dinner split', 48500.00)`,
      [aliceAcc.id, bobAcc.id, benBob.id, generateReferenceNo()]
    );

    await client.query("COMMIT");
    console.log("[seed] Done ✔  Demo password for every user:", PASSWORD);
    console.log("  ADMIN     admin@vault.local");
    console.log("  CUSTOMER  alice@vault.local  (acct 400000000001, 48,500.00)");
    console.log("  CUSTOMER  bob@vault.local    (acct 400000000002, 26,500.00)");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[seed] Failed:", err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
