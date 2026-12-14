import "./load-env";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { env } from "../src/lib/env";
import { grantAppRole } from "./db-roles";

const client = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
await migrate(drizzle(client), { migrationsFolder: "drizzle" });
if (process.env.APP_DB_PASSWORD) {
  await grantAppRole(client, "marketly_app", process.env.APP_DB_PASSWORD);
  console.log("Restricted database role marketly_app is ready.");
}
await client.end();
console.log("Database is up to date.");
