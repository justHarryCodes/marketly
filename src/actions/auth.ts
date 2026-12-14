"use server";
import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { authTokens, newsletter, users, vendorApplications, vendors } from "@/db/schema";
import { isStaffRole, requireUser } from "@/lib/auth";
import { sendCode } from "@/lib/codes";
import { decrypt, randomToken, sha256, verifyTotp } from "@/lib/crypto";
import { env } from "@/lib/env";
import { email, optional, parseStrict, password, run, text, UserError, type FormState } from "@/lib/forms";
import { sendMail } from "@/lib/mail";
import { dummyVerify, hashPassword, verifyPassword } from "@/lib/password";
import { limitByIp, rateLimit } from "@/lib/request";
import { createSession, destroySession, getSession, markSessionVerified, revokeSessions } from "@/lib/session";
import { safeNext, slugify } from "@/lib/util";

const homeFor = (role: string) => (isStaffRole(role) ? "/admin" : role === "vendor" ? "/vendor" : "/account");

export async function register(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("register", 5, 3600);
    const data = parseStrict({ name: text(2, 80), email, password, next: optional(), newsletter: optional(5) }, form);
    const [user] = await db.insert(users)
      .values({ name: data.name, email: data.email, passwordHash: await hashPassword(data.password) })
      .onConflictDoNothing()
      .returning();
    if (!user) throw new UserError("We could not create an account with those details. Try signing in or resetting your password.");
    await createSession(user.id, user.role, false);
    // Recorded now, but nothing promotional is sent until the email code has been entered.
    if (data.newsletter === "on") await db.insert(newsletter).values({ email: data.email, source: "signup" }).onConflictDoNothing();
    await sendCode("verify", user.email).catch((e) => console.error("[register] code not sent:", (e as Error).message));
    // Someone sent here from checkout goes back there; everyone else gets the short welcome.
    redirect(data.next ? safeNext(data.next, "/welcome") : "/welcome");
  });
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("login", 20, 900);
    const data = parseStrict({ email, password: z.string().min(1).max(128), next: optional() }, form);
    await rateLimit("login-email", data.email, 8, 900);
    const [user] = await db.select().from(users).where(eq(users.email, data.email)).limit(1);
    if (!user) await dummyVerify(data.password);
    if (!user || !(await verifyPassword(user.passwordHash, data.password)) || user.status !== "active") {
      throw new UserError("Incorrect email or password.");
    }
    await createSession(user.id, user.role, false);
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    const next = safeNext(data.next, homeFor(user.role));
    if (user.totpEnabled || isStaffRole(user.role)) redirect(`/two-factor?next=${encodeURIComponent(next)}`);
    redirect(next);
  });
}

export async function verifySecondFactor(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await getSession();
    if (!s) redirect("/login");
    await rateLimit("totp", s.user.id, 6, 300);
    const data = parseStrict({ code: z.string().regex(/^\d{6}$/, "must be the 6-digit code"), next: optional() }, form);
    // An account that already has 2FA must prove it before anything can change.
    if (!s.user.totpSecret) throw new UserError("Start two-factor setup again.");
    const step = verifyTotp(decrypt(s.user.totpSecret), data.code);
    if (step === null) throw new UserError("That code is not correct.");
    const fresh = await db.update(users)
      .set({ totpEnabled: true, totpLastStep: step })
      .where(and(eq(users.id, s.user.id), or(isNull(users.totpLastStep), lt(users.totpLastStep, step))))
      .returning();
    if (fresh.length === 0) throw new UserError("That code was already used. Wait for the next one.");
    await markSessionVerified(s.session.tokenHash);
    if (!s.user.totpEnabled) await revokeSessions(s.user.id, s.session.tokenHash);
    redirect(safeNext(data.next, homeFor(s.user.role)));
  });
}

export async function disableSecondFactor(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser();
    if (isStaffRole(user.role)) throw new UserError("Staff accounts must keep two-factor authentication on.");
    await rateLimit("password-check", user.id, 8, 900);
    const { current } = parseStrict({ current: z.string().min(1).max(128) }, form);
    if (!(await verifyPassword(user.passwordHash, current))) throw new UserError("Password is not correct.");
    await db.update(users).set({ totpEnabled: false, totpSecret: null, totpLastStep: null }).where(eq(users.id, user.id));
    redirect("/account/security");
  });
}

export async function logout() {
  await destroySession();
  redirect("/");
}

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("forgot", 5, 3600);
    const data = parseStrict({ email }, form);
    const [user] = await db.select().from(users).where(eq(users.email, data.email)).limit(1);
    if (user && user.status === "active") {
      const token = randomToken();
      await db.insert(authTokens).values({
        tokenHash: sha256(token), purpose: "password_reset", userId: user.id, expiresAt: new Date(Date.now() + 3600_000),
      });
      // Not awaited, so response time does not reveal whether the account exists.
      void sendMail(user.email, "Reset your password", `Use this link within one hour:\n${env.appUrl}/reset-password?token=${token}`);
    }
    return { ok: "If that email has an account, a reset link is on its way." };
  });
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("reset", 10, 3600);
    const data = parseStrict({ token: text(20, 100), password }, form);
    const hash = await hashPassword(data.password);
    const [used] = await db.update(authTokens).set({ usedAt: new Date() })
      .where(and(
        eq(authTokens.tokenHash, sha256(data.token)), eq(authTokens.purpose, "password_reset"),
        isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date()),
      ))
      .returning();
    if (!used?.userId) throw new UserError("This reset link is invalid or has expired.");
    await db.update(users).set({ passwordHash: hash }).where(eq(users.id, used.userId));
    await revokeSessions(used.userId);
    redirect("/login?reset=1");
  });
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser();
    await rateLimit("password-check", user.id, 8, 900);
    const data = parseStrict({ current: z.string().min(1).max(128), password }, form);
    if (!(await verifyPassword(user.passwordHash, data.current))) throw new UserError("Current password is not correct.");
    await db.update(users).set({ passwordHash: await hashPassword(data.password) }).where(eq(users.id, user.id));
    const s = await getSession();
    await revokeSessions(user.id, s?.session.tokenHash);
    return { ok: "Password updated. Other devices have been signed out." };
  });
}

/** The only way to become a vendor: a single-use invite issued when an admin approves an application. */
export async function acceptInvite(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("invite", 10, 3600);
    const data = parseStrict({ token: text(20, 100), name: text(2, 80), password: z.string().min(1).max(128) }, form);
    const [invite] = await db
      .select({ token: authTokens, application: vendorApplications })
      .from(authTokens)
      .innerJoin(vendorApplications, eq(vendorApplications.id, authTokens.applicationId))
      .where(and(
        eq(authTokens.tokenHash, sha256(data.token)), eq(authTokens.purpose, "vendor_invite"),
        isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date()), eq(vendorApplications.status, "approved"),
      ));
    if (!invite) throw new UserError("This invitation is invalid or has expired.");
    const app = invite.application;

    const [existing] = await db.select().from(users).where(eq(users.email, app.email)).limit(1);
    if (existing) {
      if (existing.role !== "customer" || existing.status !== "active") throw new UserError("This email cannot be used for a seller account.");
      if (!(await verifyPassword(existing.passwordHash, data.password))) {
        throw new UserError("You already have an account with this email. Enter its current password.");
      }
    } else {
      password.parse(data.password);
    }
    const hash = existing ? existing.passwordHash : await hashPassword(data.password);

    const userId = await db.transaction(async (tx) => {
      const claimed = await tx.update(authTokens).set({ usedAt: new Date() })
        .where(and(eq(authTokens.tokenHash, invite.token.tokenHash), isNull(authTokens.usedAt))).returning();
      if (claimed.length === 0) throw new UserError("This invitation has already been used.");
      let uid = existing?.id;
      if (uid) await tx.update(users).set({ role: "vendor" }).where(eq(users.id, uid));
      else {
        const [u] = await tx.insert(users)
          .values({ name: data.name, email: app.email, phone: app.phone, passwordHash: hash, role: "vendor" })
          .returning();
        uid = u.id;
      }
      let slug = slugify(app.businessName);
      const [taken] = await tx.select({ id: vendors.id }).from(vendors).where(eq(vendors.slug, slug));
      if (taken) slug = `${slug}-${randomToken(4).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
      await tx.insert(vendors).values({
        ownerId: uid, applicationId: app.id, name: app.businessName, slug, description: app.description,
        kycStatus: app.requiresKyc ? "required" : "not_required",
      });
      return uid;
    });

    await revokeSessions(userId);
    await createSession(userId, "vendor", false);
    // An existing account with 2FA still has to pass it.
    redirect(existing?.totpEnabled ? "/two-factor?next=/vendor" : "/vendor");
  });
}
