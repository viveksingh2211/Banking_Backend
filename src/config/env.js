// Loads .env once and exposes typed config.
// Warns (non-fatal) on missing keys so the server can still boot and report a
// clear status instead of crash-looping while you fix your .env.
require("dotenv").config();

const missing = [];
if (!process.env.DATABASE_URL) missing.push("DATABASE_URL");
if (!process.env.JWT_SECRET) missing.push("JWT_SECRET");
if (missing.length) {
  console.warn(`[env] Warning: missing ${missing.join(", ")} — see .env.example`);
}

module.exports = {
  databaseUrl: process.env.DATABASE_URL,
  // Kept for reference / optional client-side use; the server talks to Postgres directly.
  supabaseUrl: process.env.SUPABASE_URL,
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || "1d",
  },
  port: Number(process.env.PORT || 5000),
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173",
};
