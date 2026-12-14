import { unsubscribeEmail } from "@/lib/subscribers";
import { validSvixSignature } from "@/lib/webhook-signature";

/** Resend tells us about bounces and spam complaints; we stop sending promotions to those addresses. */
export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return new Response("Not configured", { status: 404 });
  const body = await request.text();
  const h = (name: string) => request.headers.get(name) ?? "";
  if (body.length > 100_000 || !validSvixSignature(secret, h("svix-id"), h("svix-timestamp"), body, h("svix-signature"))) {
    return new Response("Bad signature", { status: 401 });
  }
  const event = JSON.parse(body) as { type?: string; data?: { to?: string[] | string } };
  if (event.type === "email.bounced" || event.type === "email.complained") {
    for (const to of [event.data?.to ?? []].flat()) await unsubscribeEmail(to.toLowerCase());
  }
  return new Response("ok");
}
