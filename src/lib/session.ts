import "server-only";
import { and, eq, gt, ne } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { db } from "../db";
import { sessions, users } from "../db/schema";
import { randomToken, sha256 } from "./crypto";
import { env } from "./env";
import { clientIp } from "./request";

export const secureCookies = () => env.appUrl.startsWith("https://");
const cookieName = () => (secureCookies() ? "__Host-mk_session" : "mk_session");
const DAY = 86_400_000;

export const cookieOptions = (maxAgeSeconds: number) => ({
  httpOnly: true, secure: secureCookies(), sameSite: "lax" as const, path: "/", maxAge: maxAgeSeconds,
});

/** Marks sessions made for the mobile app; only these are accepted as a bearer token. */
export const APP_AGENT = "marketly-app";

async function bearerToken() {
  return (await headers()).get("authorization")?.match(/^Bearer ([\w-]{40,60})$/)?.[1];
}

export async function createSession(userId: string, role: string, mfaVerified: boolean) {
  const token = randomToken();
  // Privileged accounts get short sessions.
  const ttl = role === "admin" || role === "staff" ? DAY / 2 : 14 * DAY;
  await destroySession();
  await db.insert(sessions).values({
    tokenHash: sha256(token),
    userId,
    mfaVerified,
    ip: await clientIp(),
    userAgent: (await headers()).get("user-agent")?.slice(0, 250),
    expiresAt: new Date(Date.now() + ttl),
  });
  (await cookies()).set(cookieName(), token, cookieOptions(ttl / 1000));
}

export const getSession = cache(async () => {
  const cookie = (await cookies()).get(cookieName())?.value;
  const token = cookie ?? (await bearerToken());
  if (!token) return null;
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row || row.user.status !== "active") return null;
  // A bearer token can never reach the admin: it must be an app session of a shopper or seller.
  if (!cookie && (row.session.userAgent !== APP_AGENT || !["customer", "vendor"].includes(row.user.role))) return null;
  return row;
});

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(cookieName())?.value ?? (await bearerToken());
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  jar.delete(cookieName());
}

/** Turns the session just created by a sign-in into an app token, and takes it out of the cookie jar. */
export async function takeAppToken() {
  const jar = await cookies();
  const token = jar.get(cookieName())?.value;
  if (!token) return null;
  await db.update(sessions).set({ userAgent: APP_AGENT, expiresAt: new Date(Date.now() + 30 * DAY) })
    .where(eq(sessions.tokenHash, sha256(token)));
  jar.delete(cookieName());
  return token;
}

export async function markSessionVerified(tokenHash: string) {
  await db.update(sessions).set({ mfaVerified: true, confirmedAt: new Date() }).where(eq(sessions.tokenHash, tokenHash));
}

export async function revokeSessions(userId: string, keepTokenHash?: string) {
  await db.delete(sessions).where(
    keepTokenHash ? and(eq(sessions.userId, userId), ne(sessions.tokenHash, keepTokenHash)) : eq(sessions.userId, userId),
  );
}
