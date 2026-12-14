import { and, isNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { authTokens, leads, sessions } from "@/db/schema";
import { processCampaigns } from "@/lib/campaigns";
import { safeEqual } from "@/lib/crypto";
import { expireStaleOrders } from "@/lib/orders";

// Call every few minutes: frees held stock, sends waiting campaign emails and clears old data.
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const released = await expireStaleOrders();
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.delete(authTokens).where(lt(authTokens.expiresAt, new Date()));
  // Quiz answers from people who never confirmed their address are not kept.
  await db.delete(leads).where(and(isNull(leads.verifiedAt), lt(leads.createdAt, new Date(Date.now() - 30 * 86_400_000))));
  const emailed = await processCampaigns(10);
  return Response.json({ released, emailed });
}
