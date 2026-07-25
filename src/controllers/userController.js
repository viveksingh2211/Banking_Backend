const bcrypt = require("bcryptjs");
const { query } = require("../config/db");
const { ok, ApiError } = require("../utils/ApiResponse");
const { toUser, toAccount, USER_PUBLIC_COLUMNS } = require("../utils/serializers");

// GET /api/users/profile
exports.getProfile = async (req, res, next) => {
  try {
    const { rows } = await query("select * from accounts where user_id = $1", [req.user.id]);
    return ok(res, { user: req.user, account: toAccount(rows[0]) });
  } catch (err) {
    next(err);
  }
};

// PUT /api/users/profile — only name/phone are user-editable
exports.updateProfile = async (req, res, next) => {
  try {
    const sets = [];
    const vals = [];
    let i = 1;
    if (req.body.name !== undefined) {
      sets.push(`name = $${i++}`);
      vals.push(req.body.name);
    }
    if (req.body.phone !== undefined) {
      sets.push(`phone = $${i++}`);
      vals.push(req.body.phone);
    }
    if (sets.length === 0) return ok(res, { user: req.user }, "Nothing to update");

    vals.push(req.user.id);
    const { rows } = await query(
      `update users set ${sets.join(", ")} where id = $${i} returning ${USER_PUBLIC_COLUMNS}`,
      vals
    );
    return ok(res, { user: toUser(rows[0]) }, "Profile updated");
  } catch (err) {
    next(err);
  }
};

// PUT /api/users/change-password
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    const { rows } = await query("select password_hash from users where id = $1", [req.user.id]);
    const match = rows[0] && (await bcrypt.compare(currentPassword, rows[0].password_hash));
    if (!match) throw new ApiError(401, "Current password is incorrect");

    const newHash = await bcrypt.hash(newPassword, 10);
    await query("update users set password_hash = $1 where id = $2", [newHash, req.user.id]);

    return ok(res, null, "Password changed");
  } catch (err) {
    next(err);
  }
};
