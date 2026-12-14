import { sql } from "drizzle-orm";
import { db } from "@/db";
import { kv } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    await kv().ping();
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
