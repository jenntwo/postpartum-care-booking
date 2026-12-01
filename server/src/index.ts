import { config } from "./config.js";
import { createPool } from "./db.js";
import { createApp } from "./app.js";
const pool = createPool(config.DATABASE_URL);
await pool.query("SELECT 1 FROM schema_migrations LIMIT 1");
const app = createApp(pool, {
  adminPassword: config.ADMIN_PASSWORD,
  origins: config.origins,
  production: config.NODE_ENV === "production",
  trustProxyHops: config.TRUST_PROXY_HOPS,
});
const server = app.listen(config.PORT, config.HOST, () =>
  console.log(`Server ready at http://${config.HOST}:${config.PORT}`),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    server.close(() => {
      void pool.end().then(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
