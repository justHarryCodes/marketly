import type { Sql } from "postgres";

/**
 * The web app signs in as a role that can read and write rows but cannot create, alter, drop or
 * truncate anything, so even a flaw in the app cannot remove the protections in the schema.
 * Run with the owner connection after migrations.
 */
export async function grantAppRole(owner: Sql, role: string, password: string) {
  if (!/^[a-z_][a-z0-9_]{2,30}$/.test(role)) throw new Error("Invalid role name");
  if (!/^[A-Za-z0-9]{16,}$/.test(password)) throw new Error("APP_DB_PASSWORD needs 16 or more letters and numbers");
  const [found] = await owner`select 1 from pg_roles where rolname = ${role}`;
  // Role statements cannot take parameters; both values were validated above.
  await owner.unsafe(`${found ? "alter" : "create"} role ${role} with login nosuperuser nocreatedb nocreaterole password '${password}'`);
  await owner.unsafe(`
    revoke create on schema public from public;
    grant usage on schema public to ${role};
    grant select, insert, update, delete on all tables in schema public to ${role};
    grant usage, select on all sequences in schema public to ${role};
    revoke update, delete on audit_logs, ledger_entries, affiliate_ledger from ${role};
    grant update (actor_id) on audit_logs to ${role};
    alter default privileges in schema public grant select, insert, update, delete on tables to ${role};
    alter default privileges in schema public grant usage, select on sequences to ${role};
  `);
}
