const { query } = require("../config/db");
const { ok, created, ApiError } = require("../utils/ApiResponse");
const { toBeneficiary } = require("../utils/serializers");

// Every query is scoped by req.user.id — a customer can never touch another
// customer's beneficiaries, even with a valid ID.

// GET /api/beneficiaries
exports.list = async (req, res, next) => {
  try {
    const { rows } = await query(
      "select * from beneficiaries where user_id = $1 order by created_at desc",
      [req.user.id]
    );
    return ok(res, { beneficiaries: rows.map(toBeneficiary) });
  } catch (err) {
    next(err);
  }
};

// POST /api/beneficiaries
exports.create = async (req, res, next) => {
  try {
    const { name, accountNumber, bankName, ifsc, nickname } = req.body;
    const { rows } = await query(
      `insert into beneficiaries (user_id, name, account_number, bank_name, ifsc, nickname)
       values ($1, $2, $3, $4, $5, $6) returning *`,
      [req.user.id, name, accountNumber, bankName, ifsc || null, nickname || null]
    );
    return created(res, { beneficiary: toBeneficiary(rows[0]) }, "Beneficiary added");
  } catch (err) {
    if (err.code === "23505") return next(new ApiError(409, "This beneficiary is already saved"));
    next(err);
  }
};

// PUT /api/beneficiaries/:id
exports.update = async (req, res, next) => {
  try {
    const map = {
      name: "name",
      accountNumber: "account_number",
      bankName: "bank_name",
      ifsc: "ifsc",
      nickname: "nickname",
    };
    const sets = [];
    const vals = [];
    let i = 1;
    for (const [key, col] of Object.entries(map)) {
      if (req.body[key] !== undefined) {
        sets.push(`${col} = $${i++}`);
        vals.push(req.body[key]);
      }
    }
    if (sets.length === 0) throw new ApiError(400, "Nothing to update");

    // Ownership enforced in the WHERE clause: a non-owned id updates 0 rows.
    vals.push(req.params.id, req.user.id);
    const { rows } = await query(
      `update beneficiaries set ${sets.join(", ")}
       where id = $${i++} and user_id = $${i} returning *`,
      vals
    );
    if (rows.length === 0) throw new ApiError(404, "Beneficiary not found");

    return ok(res, { beneficiary: toBeneficiary(rows[0]) }, "Beneficiary updated");
  } catch (err) {
    if (err.code === "23505") return next(new ApiError(409, "This beneficiary is already saved"));
    next(err);
  }
};

// DELETE /api/beneficiaries/:id
exports.remove = async (req, res, next) => {
  try {
    const { rows } = await query(
      "delete from beneficiaries where id = $1 and user_id = $2 returning id",
      [req.params.id, req.user.id]
    );
    if (rows.length === 0) throw new ApiError(404, "Beneficiary not found");
    return ok(res, null, "Beneficiary removed");
  } catch (err) {
    next(err);
  }
};
