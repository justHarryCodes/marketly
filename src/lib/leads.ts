import "server-only";
import { randomInt } from "node:crypto";
import { eq, isNull } from "drizzle-orm";
import { db } from "../db";
import { coupons, leads } from "../db/schema";
import { money } from "./money";
import { getSettings } from "./settings";

export const PERKS = {
  delivery: { label: "Pay less for delivery", reward: "free delivery" },
  discount: { label: "Pay less for the product", reward: "money off your order" },
} as const;
export type Perk = keyof typeof PERKS;

// No 0/O or 1/I, so a code can be read aloud.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const shortCode = (length: number) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export async function saveLead(input: { email: string; perk: Perk; interest?: string; answers: { question: string; answer: string }[] }) {
  const { email, ...rest } = input;
  // Once an address is confirmed, someone merely typing it cannot rewrite its answers.
  await db.insert(leads).values(input).onConflictDoUpdate({ target: leads.email, set: rest, setWhere: isNull(leads.verifiedAt) });
}

/** One voucher per email address, ever. Call only after the address has been proved. */
export async function rewardLead(email: string) {
  const config = await getSettings();
  return db.transaction(async (tx) => {
    const [lead] = await tx.select().from(leads).where(eq(leads.email, email)).for("update");
    if (!lead) return null;
    let coupon = lead.couponCode
      ? (await tx.select().from(coupons).where(eq(coupons.code, lead.couponCode)))[0]
      : undefined;
    if (!coupon) {
      const delivery = lead.perk === "delivery";
      [coupon] = await tx.insert(coupons).values({
        code: `SAVE-${shortCode(7)}`,
        kind: delivery ? "shipping" : "percent",
        value: delivery ? 0 : config.leadPercent,
        minSpendCents: config.leadMinSpendCents,
        maxUses: 1,
        email,
        expiresAt: new Date(Date.now() + config.leadVoucherDays * 86_400_000),
      }).returning();
    }
    await tx.update(leads).set({ couponCode: coupon.code, verifiedAt: lead.verifiedAt ?? new Date() }).where(eq(leads.id, lead.id));
    const what = coupon.kind === "shipping" ? "Free delivery" : `${coupon.value}% off`;
    return {
      code: coupon.code,
      summary: `${what}${coupon.minSpendCents ? ` on orders from ${money(coupon.minSpendCents)}` : ""}`,
      expiresAt: coupon.expiresAt,
    };
  });
}
