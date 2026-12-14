import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { affiliates } from "@/db/schema";
import { AFFILIATE_CODE } from "@/lib/affiliates";
import { ATTRIBUTION_SECONDS, REF_COOKIE } from "@/lib/attribution";
import { env } from "@/lib/env";
import { limitByIp } from "@/lib/request";
import { cookieOptions } from "@/lib/session";
import { safeNext } from "@/lib/util";
import { NextResponse, type NextRequest } from "next/server";

/** Affiliate share link: /r/CODE?to=/p/some-product */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  const response = NextResponse.redirect(`${env.appUrl}${safeNext(request.nextUrl.searchParams.get("to"), "/")}`);
  if (!AFFILIATE_CODE.test(code)) return response;
  try {
    await limitByIp("ref", 60, 600);
    const [found] = await db.update(affiliates).set({ clicks: sql`${affiliates.clicks} + 1` })
      .where(and(eq(affiliates.code, code), eq(affiliates.status, "approved"))).returning({ id: affiliates.id });
    if (found) response.cookies.set(REF_COOKIE, code, cookieOptions(ATTRIBUTION_SECONDS));
  } catch { /* too many clicks: still take the visitor to the product */ }
  return response;
}
