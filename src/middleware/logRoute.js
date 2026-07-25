/**
 * Traceable per-route logging: logs the inbound request (with the
 * JWT-derived user, never a client-supplied id) and the outcome + duration.
 * Bodies are redacted of anything password-ish before printing.
 */
const REDACT = ["password", "currentPassword", "newPassword", "token"];

function safeBody(body) {
  if (!body || typeof body !== "object") return {};
  const copy = { ...body };
  for (const key of REDACT) if (key in copy) copy[key] = "***";
  return copy;
}

module.exports = function logRoute(label) {
  return (req, res, next) => {
    const started = Date.now();
    const who = req.user ? `user#${req.user.id}` : "anon";
    console.log(
      `[${label}] → ${req.method} ${req.originalUrl} ${who} body=${JSON.stringify(safeBody(req.body))}`
    );

    res.on("finish", () => {
      const ms = Date.now() - started;
      const status = res.statusCode;
      const marker = status >= 500 ? "✗" : status >= 400 ? "!" : "✔";
      console.log(`[${label}] ${marker} ${status} in ${ms}ms`);
    });

    next();
  };
};
