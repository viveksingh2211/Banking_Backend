const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { query, withTransaction } = require("../config/db");
const { jwt: jwtCfg } = require("../config/env");
const { ok, created, ApiError } = require("../utils/ApiResponse");
const generateAccountNumber = require("../utils/generateAccountNumber");
const { toUser, toAccount, USER_PUBLIC_COLUMNS } = require("../utils/serializers");

const STARTING_BALANCE = 10000.0; // demo credit so new users can try transfers

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, jwtCfg.secret, {
    expiresIn: jwtCfg.expiresIn,
  });
}

// POST /api/auth/register
exports.register = async (req, res, next) => {
  try {
    const { name, email, password, phone } = req.body;

    const passwordHash = await bcrypt.hash(password, 10);
    const accountNumber = await generateAccountNumber();

    // User + account are created atomically in one transaction — we never
    // leave a user without an account.
    const result = await withTransaction(async (client) => {
      const u = await client.query(
        `insert into users (name, email, password_hash, phone, role)
         values ($1, $2, $3, $4, 'CUSTOMER')
         returning ${USER_PUBLIC_COLUMNS}`,
        [name, email, passwordHash, phone || null]
      );
      const user = u.rows[0];

      const a = await client.query(
        `insert into accounts (user_id, account_number, balance)
         values ($1, $2, $3) returning *`,
        [user.id, accountNumber, STARTING_BALANCE]
      );
      return { user, account: a.rows[0] };
    });

    return created(
      res,
      {
        token: signToken(result.user),
        user: toUser(result.user),
        account: toAccount(result.account),
      },
      "Account created"
    );
  } catch (err) {
    if (err.code === "23505") return next(new ApiError(409, "That email is already in use"));
    next(err);
  }
};

// POST /api/auth/login
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const { rows } = await query("select * from users where email = $1", [email]);
    const user = rows[0];

    const match = user && (await bcrypt.compare(password, user.password_hash));
    if (!match) throw new ApiError(401, "Invalid email or password");
    if (!user.is_active) throw new ApiError(403, "This account has been deactivated");

    return ok(res, { token: signToken(user), user: toUser(user) }, "Logged in");
  } catch (err) {
    next(err);
  }
};

// GET /api/auth/me  (auth middleware already loaded req.user)
exports.me = async (req, res, next) => {
  try {
    const { rows } = await query("select * from accounts where user_id = $1", [req.user.id]);
    return ok(res, { user: req.user, account: toAccount(rows[0]) });
  } catch (err) {
    next(err);
  }
};
