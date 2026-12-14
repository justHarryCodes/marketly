import { env } from "@/lib/env";
import { markPaid } from "@/lib/orders";
import { validWebhookSignature, verifyPayment } from "@/lib/payments";

// The one server-to-server payment entry point for the whole marketplace.
export async function POST(request: Request) {
  if (env.paymentProvider !== "paystack") return new Response("Not found", { status: 404 });
  const raw = await request.text();
  if (raw.length > 100_000 || !validWebhookSignature(raw, request.headers.get("x-paystack-signature"))) {
    return new Response("Invalid signature", { status: 401 });
  }
  const event = JSON.parse(raw) as { event?: string; data?: { reference?: string } };
  if (event.event === "charge.success" && event.data?.reference) {
    // Confirm with the provider rather than trusting the payload. Errors return 500 so it is retried.
    const result = await verifyPayment(event.data.reference);
    if (result?.status === "succeeded") await markPaid(event.data.reference, result);
  }
  return new Response("ok");
}
