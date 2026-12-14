import "server-only";
import { and, count, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { campaigns, campaignSends, newsletter, products, vendors } from "../db/schema";
import { priceNow } from "./deal-sql";
import { renderEmail } from "./email-template";
import { env } from "./env";
import { deliver, type Mail } from "./mail";
import { money } from "./money";
import { getSettings } from "./settings";
import { mediaUrl } from "./util";

export const SEGMENTS: Record<string, string> = {
  all: "All subscribers", customers: "Subscribers who have bought", leads: "Subscribers from the savings quiz",
  affiliates: "Subscribers who are affiliates",
};

function audience(segment: string): SQL | undefined {
  const consented = and(isNotNull(newsletter.confirmedAt), isNull(newsletter.unsubscribedAt));
  if (segment === "customers") return and(consented, sql`exists (select 1 from orders o where o.email = ${newsletter.email} and o.paid_at is not null)`);
  if (segment === "leads") return and(consented, sql`exists (select 1 from leads l where l.email = ${newsletter.email} and l.verified_at is not null)`);
  if (segment === "affiliates") return and(consented, sql`exists (select 1 from affiliates a join users u on u.id = a.user_id where u.email = ${newsletter.email} and a.status = 'approved')`);
  if (segment.startsWith("interest:")) {
    return and(consented, sql`exists (select 1 from leads l where l.email = ${newsletter.email} and l.interest = ${segment.slice(9)})`);
  }
  return segment === "all" ? consented : sql`false`;
}

export async function audienceSize(segment: string) {
  const [row] = await db.select({ n: count() }).from(newsletter).where(audience(segment));
  return row.n;
}

type Campaign = typeof campaigns.$inferSelect;
const absolute = (path: string) => (path.startsWith("http") ? path : `${env.appUrl}${path}`);

/** Builds the message once, then fills in each recipient's own unsubscribe link. */
export async function composeCampaign(campaign: Campaign) {
  const config = await getSettings();
  const items = campaign.productIds.length
    ? await db.select({ id: products.id, name: products.name, slug: products.slug, images: products.images, price: priceNow, normal: products.priceCents })
        .from(products).innerJoin(vendors, eq(vendors.id, products.vendorId))
        .where(and(inArray(products.id, campaign.productIds), eq(products.status, "active"), eq(vendors.status, "active")))
    : [];
  const link = (to: string) => `${env.appUrl}/api/campaigns/${campaign.id}?to=${encodeURIComponent(to)}`;
  return (to: string, token: string): Mail => {
    const unsubscribeUrl = `${env.appUrl}/unsubscribe?t=${token}`;
    const body = renderEmail({
      store: config.storeName, heading: campaign.heading,
      paragraphs: [campaign.body, campaign.couponCode ? "Use this code at checkout:" : ""],
      code: campaign.couponCode ?? undefined,
      products: items.map((p) => ({
        name: p.name, price: money(p.price), was: p.price < p.normal ? money(p.normal) : undefined,
        image: absolute(mediaUrl(p.images[0])), url: link(`/p/${p.slug}`),
      })),
      button: { label: "Shop now", url: link("/deals") },
      footer: `You get this because you subscribed at ${config.storeName}.${config.legalAddress ? ` ${config.legalAddress}` : ""}`,
      unsubscribeUrl,
    });
    return {
      to, subject: campaign.subject, ...body,
      headers: { "List-Unsubscribe": `<${env.appUrl}/api/unsubscribe?t=${token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    };
  };
}

/** Freezes the recipient list. Only a draft can be queued, so a double click cannot send twice. */
export async function queueCampaign(id: string) {
  return db.transaction(async (tx) => {
    const [campaign] = await tx.update(campaigns).set({ status: "sending" })
      .where(and(eq(campaigns.id, id), eq(campaigns.status, "draft"))).returning();
    if (!campaign) return null;
    const people = await tx.select({ email: newsletter.email }).from(newsletter).where(audience(campaign.segment));
    for (let i = 0; i < people.length; i += 1000) {
      await tx.insert(campaignSends).values(people.slice(i, i + 1000).map((p) => ({ campaignId: id, email: p.email }))).onConflictDoNothing();
    }
    return people.length;
  });
}

/** Sends waiting messages, 100 at a time. Safe to run from several places at once. */
export async function processCampaigns(maxBatches = 5) {
  const active = await db.select().from(campaigns).where(eq(campaigns.status, "sending"));
  let sent = 0;
  for (const campaign of active) {
    const compose = await composeCampaign(campaign);
    while (maxBatches > 0) {
      const claimed = (await db.execute(sql`
        update campaign_sends set status = 'sending' where campaign_id = ${campaign.id} and email in (
          select email from campaign_sends where campaign_id = ${campaign.id} and status = 'pending' limit 100 for update skip locked
        ) returning email`)) as unknown as { email: string }[];
      if (claimed.length === 0) break;
      maxBatches--;
      const emails = claimed.map((r) => r.email);
      // Anyone who unsubscribed since the campaign was queued is left out.
      const still = await db.select({ email: newsletter.email, token: newsletter.token }).from(newsletter)
        .where(and(inArray(newsletter.email, emails), isNull(newsletter.unsubscribedAt)));
      const ok = await deliver(still.map((r) => compose(r.email, r.token)));
      const mine = (list: string[]) => and(eq(campaignSends.campaignId, campaign.id), inArray(campaignSends.email, list));
      await db.update(campaignSends).set({ status: "skipped" }).where(mine(emails));
      if (still.length) await db.update(campaignSends).set({ status: ok ? "sent" : "failed" }).where(mine(still.map((r) => r.email)));
      if (ok) sent += still.length;
    }
    const [left] = await db.select({ n: count() }).from(campaignSends)
      .where(and(eq(campaignSends.campaignId, campaign.id), inArray(campaignSends.status, ["pending", "sending"])));
    if (left.n === 0) await db.update(campaigns).set({ status: "sent", sentAt: new Date() }).where(eq(campaigns.id, campaign.id));
  }
  return sent;
}
