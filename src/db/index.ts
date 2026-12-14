import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../lib/env";
import * as schema from "./schema";

type DB = PostgresJsDatabase<typeof schema>;
const globalForDb = globalThis as unknown as { db?: DB };

function create(): DB {
  // Runaway or stuck queries are cut off so they cannot tie up the database.
  const client = postgres(env.databaseUrl, {
    max: 10, idle_timeout: 20, connect_timeout: 10,
    connection: { statement_timeout: 15_000, idle_in_transaction_session_timeout: 15_000 },
  });
  return drizzle(client, { schema });
}

// Lazy so that `next build` never needs a database.
export const db = new Proxy({} as DB, {
  get(_target, prop) {
    globalForDb.db ??= create();
    const value = Reflect.get(globalForDb.db, prop);
    return typeof value === "function" ? value.bind(globalForDb.db) : value;
  },
});

export { schema };
