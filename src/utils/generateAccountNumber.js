const { randomInt } = require("crypto");
const { query } = require("../config/db");

/**
 * 12-digit account number, retried until unique.
 * Prefix "40" mimics a branch code and avoids leading zeros.
 */
async function generateAccountNumber() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = "40" + String(randomInt(0, 1e10)).padStart(10, "0");
    const { rows } = await query(
      "select 1 from accounts where account_number = $1",
      [candidate]
    );
    if (rows.length === 0) return candidate;
  }
  throw new Error("Could not allocate a unique account number");
}

module.exports = generateAccountNumber;
