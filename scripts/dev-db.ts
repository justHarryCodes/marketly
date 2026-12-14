// A real PostgreSQL server for local development without Docker. Keep this running.
import { existsSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const pg = new EmbeddedPostgres({
  databaseDir: ".data/pg", user: "marketly", password: "marketly", port: 5433, persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
});
const fresh = !existsSync(".data/pg/PG_VERSION");
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase("marketly");
console.log("PostgreSQL ready on 127.0.0.1:5433 (database: marketly). Ctrl+C to stop.");

const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 60_000);
