import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "../db";
import { vendors } from "../db/schema";
import { getSession } from "./session";
import { recentlyConfirmed } from "./step-up";
import { safeNext } from "./util";

export const isStaffRole = (role: string) => role === "admin" || role === "staff";

/** The signed-in user, only once any required second factor has been passed. */
export const currentUser = cache(async () => {
  const s = await getSession();
  if (!s) return null;
  if ((s.user.totpEnabled || isStaffRole(s.user.role)) && !s.session.mfaVerified) return null;
  return s.user;
});

export async function requireUser(next = "/account") {
  const user = await currentUser();
  if (user) return user;
  if (await getSession()) redirect("/two-factor");
  redirect(`/login?next=${encodeURIComponent(next)}`);
}

/** Staff and admins. 2FA is mandatory. */
export async function requireStaff() {
  const user = await requireUser("/admin");
  if (!isStaffRole(user.role)) redirect("/");
  return user;
}

export async function requireAdmin() {
  const user = await requireStaff();
  if (user.role !== "admin") redirect("/admin?denied=1");
  return user;
}

/** Sends the person to re-enter a 2FA code, then back to the page they were on. */
async function requireRecentCode() {
  const s = await getSession();
  if (recentlyConfirmed(s?.session.confirmedAt)) return;
  let from = "/admin";
  try {
    const referer = new URL((await headers()).get("referer") ?? "");
    from = safeNext(referer.pathname, "/admin");
  } catch { /* no referer */ }
  redirect(`/two-factor?confirm=1&next=${encodeURIComponent(from)}`);
}

/** For anything that CHANGES data in the admin: role check plus a recent 2FA code. */
export async function requireStaffChange() {
  const user = await requireStaff();
  await requireRecentCode();
  return user;
}

export async function requireAdminChange() {
  const user = await requireAdmin();
  await requireRecentCode();
  return user;
}

/** Tenant guard: every vendor query must be scoped by the vendor id returned here. */
export async function requireVendor() {
  const user = await requireUser("/vendor");
  if (user.role !== "vendor") redirect("/sell");
  const [vendor] = await db.select().from(vendors).where(eq(vendors.ownerId, user.id)).limit(1);
  if (!vendor) redirect("/sell");
  return { user, vendor };
}
