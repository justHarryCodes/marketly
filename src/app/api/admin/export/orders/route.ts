import { desc } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { audit } from "@/lib/audit";
import { currentUser, isStaffRole } from "@/lib/auth";
import { csvCell } from "@/lib/csv";

export async function GET() {
  const user = await currentUser();
  if (!user || !isStaffRole(user.role)) return new Response("Not found", { status: 404 });
  const list = await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(5000);
  await audit(user, "orders.export", undefined, { rows: list.length });
  const rows = [
    ["number", "date", "status", "email", "name", "currency", "total"],
    ...list.map((o) => [o.number, o.createdAt.toISOString(), o.status, o.email, o.shipping.fullName, o.currency, (o.totalCents / 100).toFixed(2)]),
  ];
  return new Response(rows.map((r) => r.map(csvCell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="orders.csv"', "Cache-Control": "no-store" },
  });
}
