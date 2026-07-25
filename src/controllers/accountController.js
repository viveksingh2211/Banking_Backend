const { query } = require("../config/db");
const { ok, ApiError } = require("../utils/ApiResponse");
const { toAccount } = require("../utils/serializers");

// GET /api/accounts — the caller's own accounts only
exports.list = async (req, res, next) => {
  try {
    const { rows } = await query(
      "select * from accounts where user_id = $1 order by id",
      [req.user.id]
    );
    return ok(res, { accounts: rows.map(toAccount) });
  } catch (err) {
    next(err);
  }
};

// GET /api/accounts/:id/balance
// Ownership enforced in the WHERE clause: guessing another user's id 404s.
exports.balance = async (req, res, next) => {
  try {
    const { rows } = await query(
      "select * from accounts where id = $1 and user_id = $2",
      [req.params.id, req.user.id]
    );
    if (rows.length === 0) throw new ApiError(404, "Account not found");

    const a = toAccount(rows[0]);
    return ok(res, {
      account: {
        id: a.id,
        accountNumber: a.accountNumber,
        balance: a.balance,
        currency: a.currency,
        status: a.status,
      },
    });
  } catch (err) {
    next(err);
  }
};
