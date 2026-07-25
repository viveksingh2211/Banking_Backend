// Centralised error handler — MUST be registered last in app.js.
// Every error funnels here and leaves as { success:false, message, data:null }.
module.exports = function errorHandler(err, _req, res, _next) {
  // Fallback for any Postgres unique-violation that wasn't mapped in a controller.
  if (err.code === "23505") {
    return res.status(409).json({
      success: false,
      message: "That value is already in use",
      data: null,
    });
  }

  const status = err.status || 500;
  const message = status === 500 ? "Something went wrong on our side" : err.message;

  if (status === 500) console.error("[error]", err); // log internals, never leak them

  res.status(status).json({ success: false, message, data: null });
};
