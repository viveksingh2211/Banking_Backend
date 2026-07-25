const app = require("./app");
const { checkConnection } = require("./config/db");
const { port } = require("./config/env");

(async () => {
  // Reports connection/schema status but does NOT exit — so a misconfigured
  // .env gives you a clear message instead of a crash loop.
  await checkConnection();
  app.listen(port, () => {
    console.log(`[server] Banking API listening on http://localhost:${port}`);
  });
})();
