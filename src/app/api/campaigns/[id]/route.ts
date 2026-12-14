import { eq, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { campaigns } from "@/db/schema";
import { ATTRIBUTION_SECONDS, CAMPAIGN_COOKIE } from "@/lib/attribution";
import { env } from "@/lib/env";
import { limitByIp } from "@/lib/request";
import { cookieOptions } from "@/lib/session";
import { safeNext } from "@/lib/util";

/** Link used inside campaign emails: counts the click, then forwards within this site only. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const response = NextResponse.redirect(`${env.appUrl}${safeNext(request.nextUrl.searchParams.get("to"), "/")}`);
  if (!z.uuid().safeParse(id).success) return response;
  try {
    await limitByIp("campaign-click", 60, 600);
    const [found] = await db.update(campaigns).set({ clicks: sql`${campaigns.clicks} + 1` })
      .where(eq(campaigns.id, id)).returning({ id: campaigns.id });
    if (found) response.cookies.set(CAMPAIGN_COOKIE, id, cookieOptions(ATTRIBUTION_SECONDS));
  } catch { /* still forward the visitor */ }
  return response;
}
