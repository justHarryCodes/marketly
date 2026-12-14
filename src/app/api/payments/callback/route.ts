import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders, payments } from "@/db/schema";
import { writeCart } from "@/lib/cart";
import { env } from "@/lib/env";
import { markPaid } from "@/lib/orders";
import { verifyPayment } from "@/lib/payments";

// Where the shopper lands after paying. The URL proves nothing; we ask the provider.
export async function GET(request: Request) {
  const reference = new URL(request.url).searchParams.get("reference")?.slice(0, 60);
  const [row] = reference
    ? await db.select({ number: orders.number }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(payments.reference, reference))
    : [];
  if (!row) return Response.redirect(`${env.appUrl}/`, 303);
  try {
    const result = await verifyPayment(reference!);
    if (result?.status === "succeeded") {
      await markPaid(reference!, result);
      await writeCart({});
    }
  } catch (e) {
    console.error("[payments] callback verification failed", (e as Error).message);
  }
  return Response.redirect(`${env.appUrl}/order/${row.number}`, 303);
}
