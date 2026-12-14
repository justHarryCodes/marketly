"use server";
// Admin side of leads, campaigns, affiliates, privacy requests and legal details.
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { affiliates, campaigns, coupons, deletionRequests, leadQuestions, leads, products, settings, users } from "@/db/schema";
import { resolveAffiliatePayout } from "@/lib/affiliates";
import { audit } from "@/lib/audit";
import { requireAdminChange, requireStaffChange } from "@/lib/auth";
import { bustCache } from "@/lib/cache";
import { composeCampaign, processCampaigns, queueCampaign, SEGMENTS } from "@/lib/campaigns";
import { env } from "@/lib/env";
import { checkbox, optional, parse, run, text, UserError, uuid, type FormState } from "@/lib/forms";
import { deliver, sendMail } from "@/lib/mail";
import { toCents } from "@/lib/money";
import { erasePerson } from "@/lib/privacy";
import type { SettingKey } from "@/lib/settings";

const refresh = () => { revalidatePath("/", "layout"); void bustCache(); };
const cents = z.string().transform((v) => toCents(v || "0")).pipe(z.number("is not a number").int().min(0).max(100_000_000));

async function saveValues(values: Partial<Record<SettingKey, string>>) {
  for (const [key, value] of Object.entries(values)) {
    await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  }
}

// ---------- Leads ----------
export async function saveQuizSettings(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({
      popup: checkbox, percent: z.coerce.number().int().min(1).max(50), minSpend: cents, days: z.coerce.number().int().min(1).max(90),
    }), form);
    const values = {
      lead_popup: String(data.popup), lead_percent: String(data.percent),
      lead_min_spend_cents: String(data.minSpend), lead_voucher_days: String(data.days),
    };
    await saveValues(values);
    await audit(admin, "leads.settings", undefined, values);
    refresh();
    return { ok: "Saved." };
  });
}

export async function saveQuestion(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const staff = await requireStaffChange();
    const data = parse(z.object({
      id: optional().pipe(uuid.optional()), prompt: text(5, 140), options: text(3, 400),
      sortOrder: z.coerce.number().int().min(0).max(999), active: checkbox,
    }), form);
    const options = [...new Set(data.options.split(",").map((o) => o.trim()).filter(Boolean))];
    if (options.length < 2 || options.length > 6) throw new UserError("Give between 2 and 6 answers, separated by commas.");
    const values = { prompt: data.prompt, options, sortOrder: data.sortOrder, active: data.active };
    if (data.id) await db.update(leadQuestions).set(values).where(eq(leadQuestions.id, data.id));
    else await db.insert(leadQuestions).values(values);
    await audit(staff, "leads.question", data.id, values);
    refresh();
    return { ok: "Question saved." };
  });
}

export async function deleteQuestion(form: FormData) {
  const staff = await requireStaffChange();
  const { id } = parse(z.object({ id: uuid }), form);
  await db.delete(leadQuestions).where(eq(leadQuestions.id, id));
  await audit(staff, "leads.question.delete", id);
  refresh();
}

export async function updateLead(form: FormData) {
  const staff = await requireStaffChange();
  const data = parse(z.object({ id: uuid, status: z.enum(["new", "contacted", "converted", "closed"]), note: optional(500) }), form);
  await db.update(leads).set({ status: data.status, note: data.note ?? null }).where(eq(leads.id, data.id));
  await audit(staff, "leads.update", data.id, { status: data.status });
  refresh();
}

// ---------- Campaigns ----------
export async function saveCampaign(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const staff = await requireStaffChange();
    const data = parse(z.object({
      id: optional().pipe(uuid.optional()), name: text(2, 80), subject: text(3, 120), heading: text(3, 120),
      body: text(10, 3000), segment: text(2, 90), couponCode: optional(40),
    }), form);
    if (!(data.segment in SEGMENTS) && !/^interest:[a-z0-9-]+$/.test(data.segment)) throw new UserError("Choose an audience.");
    const picked = z.array(uuid).max(8, "pick at most 8 products").parse(form.getAll("productIds"));
    const productIds = picked.length
      ? (await db.select({ id: products.id }).from(products).where(and(inArray(products.id, picked), eq(products.status, "active")))).map((p) => p.id)
      : [];
    let couponCode: string | null = null;
    if (data.couponCode) {
      const [coupon] = await db.select().from(coupons).where(eq(coupons.code, data.couponCode.toUpperCase()));
      if (!coupon?.active || coupon.email) throw new UserError("That coupon cannot be used in a campaign.");
      couponCode = coupon.code;
    }
    const values = { name: data.name, subject: data.subject, heading: data.heading, body: data.body, segment: data.segment, couponCode, productIds };
    if (data.id) {
      const changed = await db.update(campaigns).set(values).where(and(eq(campaigns.id, data.id), eq(campaigns.status, "draft"))).returning();
      if (!changed.length) throw new UserError("A campaign that has been sent cannot be edited.");
    } else {
      await db.insert(campaigns).values(values);
    }
    await audit(staff, "campaign.save", data.id, { name: data.name });
    refresh();
    return { ok: "Draft saved." };
  });
}

export async function campaignAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const data = parse(z.object({ id: uuid, intent: z.enum(["test", "send", "continue", "delete"]) }), form);
    // Emailing customers is for admins; staff can draft and test.
    const actor = data.intent === "send" || data.intent === "continue" ? await requireAdminChange() : await requireStaffChange();
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.id, data.id));
    if (!campaign) throw new UserError("Campaign not found.");
    await audit(actor, `campaign.${data.intent}`, campaign.id, { name: campaign.name });

    if (data.intent === "test") {
      const compose = await composeCampaign(campaign);
      const ok = await deliver([compose(actor.email, "0".repeat(32))]);
      if (!ok) throw new UserError("The email provider refused the message. Check the settings and try again.");
      return { ok: `Test sent to ${actor.email}.` };
    }
    if (data.intent === "delete") {
      if (campaign.status !== "draft") throw new UserError("Only drafts can be deleted.");
      await db.delete(campaigns).where(eq(campaigns.id, campaign.id));
      refresh();
      return { ok: "Deleted." };
    }
    if (data.intent === "send") {
      const total = await queueCampaign(campaign.id);
      if (total === null) throw new UserError("This campaign was already sent.");
    }
    const sent = await processCampaigns(5);
    refresh();
    return { ok: `${sent} email(s) sent. Any still waiting go out automatically every few minutes.` };
  });
}

// ---------- Affiliates ----------
export async function reviewAffiliate(form: FormData) {
  const staff = await requireStaffChange();
  const data = parse(z.object({ id: uuid, status: z.enum(["approved", "rejected", "suspended"]) }), form);
  const [row] = await db.update(affiliates).set({ status: data.status }).where(eq(affiliates.id, data.id)).returning();
  if (!row) return;
  await audit(staff, `affiliate.${data.status}`, row.id);
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, row.userId));
  if (data.status === "approved") {
    await sendMail(user.email, "You are now an affiliate", `Your application is approved. Get your share links here:\n${env.appUrl}/account/affiliate`);
  } else if (data.status === "rejected") {
    await sendMail(user.email, "Your affiliate application", "We are unable to approve your application at this time.");
  }
  refresh();
}

export async function saveAffiliateRate(form: FormData) {
  const admin = await requireAdminChange();
  const data = parse(z.object({ id: uuid, rate: optional(6) }), form);
  const bps = data.rate === undefined ? null : Math.round(z.coerce.number().min(0).max(30).parse(data.rate) * 100);
  await db.update(affiliates).set({ commissionBps: bps }).where(eq(affiliates.id, data.id));
  await audit(admin, "affiliate.rate", data.id, { bps });
  refresh();
}

export async function saveAffiliateSettings(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({ rate: z.coerce.number().min(0).max(30), minPayout: cents }), form);
    const values = { affiliate_bps: String(Math.round(data.rate * 100)), affiliate_min_payout_cents: String(data.minPayout) };
    await saveValues(values);
    await audit(admin, "affiliate.settings", undefined, values);
    refresh();
    return { ok: "Saved." };
  });
}

export async function resolvePayoutRequest(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({ id: uuid, decision: z.enum(["paid", "rejected"]), reference: optional(100) }), form);
    if (data.decision === "paid" && !data.reference) throw new UserError("Enter the bank transfer reference.");
    await resolveAffiliatePayout(data.id, data.decision, data.reference);
    await audit(admin, `affiliate.payout.${data.decision}`, data.id, { reference: data.reference });
    refresh();
    return { ok: data.decision === "paid" ? "Recorded as paid." : "Rejected; the balance is back." };
  });
}

// ---------- Privacy ----------
export async function handleDeletion(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({ id: uuid, decision: z.enum(["erase", "reject"]) }), form);
    const [request] = await db.select().from(deletionRequests)
      .where(and(eq(deletionRequests.id, data.id), eq(deletionRequests.status, "pending")));
    if (!request) throw new UserError("This request was already handled.");
    if (data.decision === "erase") {
      await erasePerson(request.email);
      await sendMail(request.email, "Your data has been deleted", "We have completed your data deletion request.");
    } else {
      await db.update(deletionRequests).set({ status: "rejected", resolvedAt: new Date() }).where(eq(deletionRequests.id, request.id));
    }
    // The audit trail records that it happened, never who it was about.
    await audit(admin, `privacy.${data.decision}`, request.id);
    refresh();
    return { ok: data.decision === "erase" ? "Data deleted." : "Request closed." };
  });
}

export async function saveLegal(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({ company: optional(120), address: optional(250), country: optional(80) }), form);
    const values = { legal_company: data.company ?? "", legal_address: data.address ?? "", legal_country: data.country ?? "" };
    await saveValues(values);
    await audit(admin, "privacy.legal", undefined, values);
    refresh();
    return { ok: "Saved. The Terms and Privacy pages use these details." };
  });
}
