"use server";
// Public side of the savings quiz, email codes, unsubscribe, affiliates and data deletion.
import { and, asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { affiliates, categories, deletionRequests, leadQuestions, newsletter, users } from "@/db/schema";
import { requestAffiliatePayout } from "@/lib/affiliates";
import { requireUser } from "@/lib/auth";
import { checkCode, sendCode } from "@/lib/codes";
import { encrypt } from "@/lib/crypto";
import { renderEmail } from "@/lib/email-template";
import { env } from "@/lib/env";
import { email, optional, parseStrict, run, text, UserError, type FormState } from "@/lib/forms";
import { rewardLead, saveLead, shortCode } from "@/lib/leads";
import { sendMail } from "@/lib/mail";
import { verifyPassword } from "@/lib/password";
import { erasePerson } from "@/lib/privacy";
import { limitByIp, rateLimit } from "@/lib/request";
import { destroySession } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { setSubscription, subscribeConfirmed } from "@/lib/subscribers";

const code = z.string().trim().regex(/^\d{6}$/, "must be the 6-digit code");
const token = z.string().regex(/^[a-f0-9]{32}$/, "is invalid");

// ---------- Email verification ----------
export async function resendVerification(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/privacy");
    parseStrict({}, form);
    if (user.emailVerifiedAt) return { ok: "Your email is already confirmed." };
    await sendCode("verify", user.email);
    return { ok: `A new code is on its way to ${user.email}.` };
  });
}

export async function verifyEmail(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/privacy");
    const data = parseStrict({ code }, form);
    await checkCode("verify", user.email, data.code);
    await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, user.id));
    const [wanted] = await db.select().from(newsletter).where(eq(newsletter.email, user.email));
    if (wanted && !wanted.unsubscribedAt) await subscribeConfirmed(user.email, wanted.source);
    revalidatePath("/", "layout");
    return { ok: "Email confirmed." };
  });
}

// ---------- Savings quiz (lead capture) ----------
export async function startQuiz(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("quiz", 10, 3600);
    const questions = await db.select().from(leadQuestions).where(eq(leadQuestions.active, true)).orderBy(asc(leadQuestions.sortOrder));
    const answerShape = Object.fromEntries(questions.map((q) => [`q_${q.id}`, z.enum(q.options as [string, ...string[]]).optional()]));
    const data = parseStrict({ email, perk: z.enum(["delivery", "discount"]), interest: optional(80), ...answerShape }, form) as unknown as
      { email: string; perk: "delivery" | "discount"; interest?: string } & Record<string, string | undefined>;
    const [category] = data.interest
      ? await db.select({ slug: categories.slug }).from(categories).where(and(eq(categories.slug, data.interest), eq(categories.active, true)))
      : [];
    await saveLead({
      email: data.email, perk: data.perk, interest: category?.slug,
      answers: questions.flatMap((q) => (data[`q_${q.id}`] ? [{ question: q.prompt, answer: data[`q_${q.id}`]! }] : [])),
    });
    await sendCode("lead", data.email);
    return { ok: "We emailed you a 6-digit code." };
  });
}

export async function finishQuiz(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("quiz-code", 20, 3600);
    const data = parseStrict({ email, code, consent: optional(5) }, form);
    await checkCode("lead", data.email, data.code);
    const voucher = await rewardLead(data.email);
    if (!voucher) throw new UserError("Please start the questions again.");
    if (data.consent === "on") await subscribeConfirmed(data.email, "quiz");
    const mail = renderEmail({
      store: (await getSettings()).storeName, heading: "Your voucher is ready", code: voucher.code,
      paragraphs: [`${voucher.summary}. Use this email address at checkout. One use only.`],
      button: { label: "Start shopping", url: env.appUrl },
    });
    await sendMail(data.email, "Your voucher is ready", mail.text, mail.html);
    return { ok: voucher.summary, link: voucher.code };
  });
}

// ---------- Email preferences ----------
export async function setPreference(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("preference", 30, 3600);
    const data = parseStrict({ token, on: z.enum(["yes", "no"]) }, form);
    if (!(await setSubscription(data.token, data.on === "yes"))) throw new UserError("This link is no longer valid.");
    return { ok: data.on === "yes" ? "You are subscribed." : "You are unsubscribed. No more promotional emails." };
  });
}

export async function requestUnsubscribeLink(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("unsub-link", 5, 3600);
    const data = parseStrict({ email }, form);
    await rateLimit("unsub-link-email", data.email, 3, 3600);
    const [row] = await db.select().from(newsletter).where(eq(newsletter.email, data.email));
    if (row) {
      void sendMail(data.email, "Manage your email preferences", `Unsubscribe here:\n${env.appUrl}/unsubscribe?t=${row.token}`);
    }
    return { ok: "If that address is on our list, we have emailed it an unsubscribe link." };
  });
}

// ---------- Affiliates ----------
export async function applyAffiliate(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/affiliate");
    await limitByIp("affiliate-apply", 5, 86_400);
    const data = parseStrict({ channel: text(3, 200), about: text(20, 1000), agree: z.literal("on", { error: "must be accepted" }) }, form);
    if (user.role !== "customer") throw new UserError("Only customer accounts can join the affiliate programme.");
    if (!user.emailVerifiedAt) throw new UserError("Confirm your email address first.");
    await db.insert(affiliates).values({ userId: user.id, code: shortCode(8), channel: data.channel, about: data.about })
      // A rejected application can be sent again; any other status is left alone.
      .onConflictDoUpdate({ target: affiliates.userId, set: { channel: data.channel, about: data.about, status: "pending" }, setWhere: eq(affiliates.status, "rejected") });
    revalidatePath("/account/affiliate");
    return { ok: "Application sent. We will email you." };
  });
}

async function myAffiliate(userId: string) {
  const [row] = await db.select().from(affiliates).where(and(eq(affiliates.userId, userId), eq(affiliates.status, "approved")));
  if (!row) throw new UserError("Your affiliate account is not active.");
  return row;
}

export async function saveAffiliateBank(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/affiliate");
    await rateLimit("password-check", user.id, 8, 900);
    // Changing where money goes needs the password, so a borrowed session cannot redirect it.
    const data = parseStrict({ details: text(10, 300), current: z.string().min(1).max(128) }, form);
    if (!(await verifyPassword(user.passwordHash, data.current))) throw new UserError("Password is not correct.");
    const mine = await myAffiliate(user.id);
    await db.update(affiliates).set({ payoutDetails: encrypt(data.details) }).where(eq(affiliates.id, mine.id));
    revalidatePath("/account/affiliate");
    return { ok: "Bank details saved." };
  });
}

export async function requestPayout(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/affiliate");
    parseStrict({}, form);
    const mine = await myAffiliate(user.id);
    await requestAffiliatePayout(mine.id, (await getSettings()).affiliateMinPayoutCents);
    revalidatePath("/account/affiliate");
    return { ok: "Payout requested." };
  });
}

// ---------- Data deletion ----------
export async function deletionCode(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("deletion", 5, 3600);
    const data = parseStrict({ email }, form);
    await sendCode("deletion", data.email);
    return { ok: "We emailed you a 6-digit code. Enter it below." };
  });
}

export async function confirmDeletion(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("deletion-confirm", 10, 3600);
    const data = parseStrict({ email, code, details: optional(1000) }, form);
    await checkCode("deletion", data.email, data.code);
    const [open] = await db.select({ id: deletionRequests.id }).from(deletionRequests)
      .where(and(eq(deletionRequests.email, data.email), eq(deletionRequests.status, "pending")));
    if (!open) await db.insert(deletionRequests).values({ email: data.email, details: data.details });
    await sendMail(data.email, "We received your data deletion request", "We will delete your data within 30 days and let you know. Records the law requires us to keep, such as payments, are stripped of your personal details.");
    return { ok: "Request received. We will complete it within 30 days." };
  });
}

export async function deleteMyAccount(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/privacy");
    await rateLimit("password-check", user.id, 8, 900);
    const data = parseStrict({ current: z.string().min(1).max(128), confirm: z.literal("DELETE", { error: "type DELETE in capitals" }) }, form);
    if (!(await verifyPassword(user.passwordHash, data.current))) throw new UserError("Password is not correct.");
    const address = user.email;
    await erasePerson(address, !!user.emailVerifiedAt);
    await destroySession();
    void sendMail(address, "Your account has been deleted", "Your account and personal data have been deleted.");
    redirect("/data-deletion?done=1");
  });
}
