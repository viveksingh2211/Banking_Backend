const jwt = require("jsonwebtoken");
const { jwt: jwtCfg } = require("../config/env");
const { query } = require("../config/db");
const { ApiError } = require("../utils/ApiResponse");
const { toUser, USER_PUBLIC_COLUMNS } = require("../utils/serializers");

/**
 * Verifies `Authorization: Bearer <token>` and attaches the CURRENT user
 * (fetched fresh from Postgres) to req.user — so a deactivated user is cut
 * off on their next request, not when their token happens to expire.
 * req.user is the camelCase public shape (never includes password_hash).
 */
module.exports = async function auth(req, _res, next) {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      throw new ApiError(401, "Authentication required");
    }

    let payload;
    try {
      payload = jwt.verify(token, jwtCfg.secret); // { id, role }
    } catch {
      throw new ApiError(401, "Invalid or expired token");
    }

    const { rows } = await query(
      `select ${USER_PUBLIC_COLUMNS} from users where id = $1`,
      [payload.id]
    );
    const user = rows[0];
    if (!user || !user.is_active) {
      throw new ApiError(401, "Account is inactive or no longer exists");
    }

    req.user = toUser(user);
    next();
  } catch (err) {
    next(err);
  }
};
