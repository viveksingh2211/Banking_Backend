const { validationResult } = require("express-validator");

/** Runs after express-validator chains; 422s with the first error per field. */
module.exports = function validate(req, res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return next();

  const details = {};
  for (const err of errors.array({ onlyFirstError: true })) {
    details[err.path] = err.msg;
  }
  return res.status(422).json({
    success: false,
    message: "Validation failed",
    data: { errors: details },
  });
};
