// Consistent JSON envelope: { success, message, data }
exports.ok = (res, data = null, message = "OK", status = 200) =>
  res.status(status).json({ success: true, message, data });

exports.created = (res, data = null, message = "Created") =>
  exports.ok(res, data, message, 201);

/** Operational error with an HTTP status the errorHandler understands. */
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
exports.ApiError = ApiError;
