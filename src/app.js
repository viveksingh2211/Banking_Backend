const express = require("express");
const cors = require("cors");
const { corsOrigin } = require("./config/env");
const routes = require("./routes");
const errorHandler = require("./middleware/errorHandler");
const { query } = require("./config/db");

const app = express();

app.use(cors({ origin: corsOrigin, credentials: true })); // Vite dev server
app.use(express.json());

app.get("/api/health", (_req, res) =>
  res.json({ success: true, message: "Banking API is up", data: { uptime: process.uptime() } })
);

// Unauthenticated check that the API is actually reaching Supabase Postgres.
app.get("/api/health/db", async (_req, res) => {
  try {
    const { rows } = await query("select status from public.health order by created_at desc limit 1");
    res.json({ success: true, message: "Connected to Supabase", data: rows[0] ?? null });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message, data: null });
  }
});

app.use("/api", routes);

// Unknown route → consistent 404 envelope
app.use((_req, res) =>
  res.status(404).json({ success: false, message: "Route not found", data: null })
);

// Centralised error handler — must be last.
app.use(errorHandler);

module.exports = app;
