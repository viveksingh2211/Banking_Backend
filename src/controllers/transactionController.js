const { query } = require("../config/db");
const { ok, created, ApiError } = require("../utils/ApiResponse");
const generateReferenceNo = require("../utils/generateReferenceNo");
const { toTransaction } = require("../utils/serializers");

// Maps the RAISE EXCEPTION codes from transfer_funds() → HTTP status + message.
const ERROR_MAP = {
  INVALID_AMOUNT: [400, "Amount must be greater than 0"],
  BENEFICIARY_NOT_FOUND: [404, "Beneficiary not found"],
  SENDER_NOT_FOUND: [404, "Your account was not found"],
  RECIPIENT_NOT_FOUND: [
    400,
    "The recipient's account number doesn't match any account on this platform",
  ],
  SELF_TRANSFER: [400, "You cannot transfer to your own account"],
  SENDER_INACTIVE: [403, "Your account is not active"],
  RECIPIENT_INACTIVE: [400, "The recipient account cannot receive funds"],
  INSUFFICIENT_FUNDS: [400, "Insufficient funds"],
};

/**
 * POST /api/transactions/transfer
 * Body: { beneficiaryId, amount, description? }
 *
 * The debit/credit/ledger write happens atomically inside the Postgres
 * function transfer_funds() (SELECT ... FOR UPDATE row locking, single
 * transaction). We call it via `select * from transfer_funds(...)`.
 */
exports.transfer = async (req, res, next) => {
  try {
    const { beneficiaryId, amount, description } = req.body;
    const amt = Number(amount);
    const referenceNo = generateReferenceNo();

    // Ownership check (also gives us ids for a FAILED audit row).
    const benRes = await query(
      "select * from beneficiaries where id = $1 and user_id = $2",
      [beneficiaryId, req.user.id]
    );
    const beneficiary = benRes.rows[0];
    if (!beneficiary) return next(new ApiError(404, "Beneficiary not found"));

    const sndRes = await query("select id from accounts where user_id = $1", [req.user.id]);
    const sender = sndRes.rows[0];
    if (!sender) return next(new ApiError(404, "Your account was not found"));

    const rcpRes = await query("select id from accounts where account_number = $1", [
      beneficiary.account_number,
    ]);
    const recipient = rcpRes.rows[0] || null;

    try {
      // Atomic, row-locked transfer inside Postgres.
      const { rows } = await query(
        "select * from transfer_funds($1, $2, $3, $4, $5)",
        [req.user.id, beneficiaryId, amt, description || null, referenceNo]
      );
      return created(res, { transaction: toTransaction(rows[0]) }, "Transfer successful");
    } catch (rpcErr) {
      const reason = (rpcErr.message || "").trim();
      const [status, message] = ERROR_MAP[reason] || [400, "Transfer could not be completed"];
      console.error(`[transfer] rejected for user#${req.user.id}: ${reason}`);

      // Best-effort FAILED ledger row (the function rolled back, nothing else
      // exists). Store the readable message, not the raw exception code, since
      // this row is rendered in the user's transaction history.
      try {
        await query(
          `insert into transactions
             (from_account_id, to_account_id, beneficiary_id, type, amount, status, reference_no, description)
           values ($1, $2, $3, 'TRANSFER', $4, 'FAILED', $5, $6)`,
          [
            sender.id,
            recipient ? recipient.id : null,
            beneficiary.id,
            amt,
            referenceNo,
            `Failed: ${message}`.slice(0, 255),
          ]
        );
      } catch (auditErr) {
        console.error("[transfer] could not record FAILED row:", auditErr.message);
      }

      return next(new ApiError(status, message));
    }
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/transactions?page=1&limit=10&type=TRANSFER&status=SUCCESS&from=2026-07-01&to=2026-07-31
 * Paginated history for the caller's own account (sent OR received).
 */
exports.list = async (req, res, next) => {
  try {
    const acc = await query("select id from accounts where user_id = $1", [req.user.id]);
    const account = acc.rows[0];
    if (!account) throw new ApiError(404, "Your account was not found");

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const offset = (page - 1) * limit;
    const { type, status, from, to } = req.query;

    const conds = ["(t.from_account_id = $1 or t.to_account_id = $1)"];
    const vals = [account.id];
    let i = 2;
    if (type) {
      conds.push(`t.type = $${i++}`);
      vals.push(type);
    }
    if (status) {
      conds.push(`t.status = $${i++}`);
      vals.push(status);
    }
    if (from) {
      conds.push(`t.created_at >= $${i++}`);
      vals.push(from);
    }
    if (to) {
      conds.push(`t.created_at <= $${i++}`);
      vals.push(`${to}T23:59:59`);
    }

    const limitPos = i++;
    const offsetPos = i++;
    vals.push(limit, offset);

    const { rows } = await query(
      `select t.*,
              b.id as ben_id, b.name as ben_name, b.nickname as ben_nickname,
              count(*) over() as total_count
         from transactions t
         left join beneficiaries b on b.id = t.beneficiary_id
        where ${conds.join(" and ")}
        order by t.created_at desc
        limit $${limitPos} offset $${offsetPos}`,
      vals
    );

    const total = rows.length ? Number(rows[0].total_count) : 0;
    const transactions = rows.map((r) => ({
      ...toTransaction(r),
      direction: r.from_account_id === account.id ? "DEBIT" : "CREDIT",
      beneficiary: r.ben_id ? { id: r.ben_id, name: r.ben_name, nickname: r.ben_nickname } : null,
    }));

    return ok(res, {
      transactions,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};
