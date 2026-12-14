import { desc } from "drizzle-orm";
import { db } from "@/db";
import { leads, newsletter } from "@/db/schema";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { csvCell } from "@/lib/csv";
import { getSession } from "@/lib/session";
import { recentlyConfirmed } from "@/lib/step-up";

// A list of people's addresses leaving the system: admins only, with a recent 2FA code, recorded.
export async function GET() {
  const user = await currentUser();
  if (!user || user.role !== "admin") return new Response("Not found", { status: 404 });
  if (!recentlyConfirmed((await getSession())?.session.confirmedAt)) {
    return new Response(null, { status: 302, headers: { Location: "/two-factor?confirm=1&next=/admin/leads" } });
  }
  const [list, subs] = await Promise.all([
    db.select().from(leads).orderBy(desc(leads.createdAt)).limit(10_000),
    db.select().from(newsletter),
  ]);
  const may = new Set(subs.filter((s) => s.confirmedAt && !s.unsubscribedAt).map((s) => s.email));
  await audit(user, "leads.export", undefined, { rows: list.length });
  const rows = [
    ["email", "date", "confirmed", "may_email_offers", "wants", "interest", "status", "voucher", "answers"],
    ...list.map((l) => [l.email, l.createdAt.toISOString(), l.verifiedAt ? "yes" : "no", may.has(l.email) ? "yes" : "no", l.perk, l.interest ?? "", l.status, l.couponCode ?? "",
      l.answers.map((a) => `${a.question} ${a.answer}`).join("; ")]),
  ];
  return new Response(rows.map((r) => r.map(csvCell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="leads.csv"', "Cache-Control": "no-store" },
  });
}
