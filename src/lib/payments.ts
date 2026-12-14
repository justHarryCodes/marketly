import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";
import { env } from "./env";

// Every payment in the marketplace goes through this module and the platform's own
// account. Vendors never receive customer money directly; they are paid from the ledger.
export type Verification = { status: "succeeded" | "failed" | "pending"; amountCents: number; currency: string };

const secret = () => {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not set");
  return key;
};

async function paystack<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.paystack.co${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as { status: boolean; message: string; data: T };
  if (!res.ok || !json.status) throw new Error(`Payment provider error: ${json.message}`);
  return json.data;
}

/** Returns the URL the shopper should be sent to. */
export async function initializePayment(input: { reference: string; amountCents: number; currency: string; email: string }) {
  if (env.paymentProvider === "test") return `/pay/test/${input.reference}`;
  const data = await paystack<{ authorization_url: string }>("/transaction/initialize", {
    email: input.email, amount: input.amountCents, currency: input.currency, reference: input.reference,
    callback_url: `${env.appUrl}/api/payments/callback`,
  });
  return data.authorization_url;
}

export async function verifyPayment(reference: string): Promise<Verification | null> {
  if (env.paymentProvider !== "paystack") return null;
  const d = await paystack<{ status: string; amount: number; currency: string }>(`/transaction/verify/${encodeURIComponent(reference)}`);
  const status = d.status === "success" ? "succeeded" : ["failed", "reversed"].includes(d.status) ? "failed" : "pending";
  return { status, amountCents: d.amount, currency: d.currency };
}

export async function refundPayment(provider: string, reference: string, amountCents: number) {
  if (provider === "paystack") await paystack("/refund", { transaction: reference, amount: amountCents });
}

export function validWebhookSignature(rawBody: string, signature: string | null, key = secret()) {
  if (!signature) return false;
  return safeEqual(createHmac("sha512", key).update(rawBody).digest("hex"), signature);
}
