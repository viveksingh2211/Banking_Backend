const { ApiError } = require("../utils/ApiResponse");

/** Role guard — use after auth: router.get(..., auth, requireRole("ADMIN"), ...) */
module.exports = function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new ApiError(403, "You do not have permission to perform this action"));
    }
    next();
  };
};
