import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { completeTestPayment } from "@/actions/shop";
import { SubmitButton } from "@/components/forms";
import { db } from "@/db";
import { orders, payments } from "@/db/schema";
import { env } from "@/lib/env";
import { money } from "@/lib/money";

export const metadata = { title: "Test payment", robots: { index: false } };

export default async function TestPayment({ params }: { params: Promise<{ reference: string }> }) {
  if (env.paymentProvider !== "test") notFound();
  const { reference } = await params;
  const [row] = await db.select({ p: payments, o: orders }).from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(payments.reference, reference));
  if (!row || row.o.status !== "pending_payment") notFound();
  return (
    <div className="card mx-auto max-w-md text-center">
      <p className="rounded-xl bg-amber-100 p-2 text-sm font-semibold text-amber-900">Test mode — no real money moves.</p>
      <h1 className="mt-4">{money(row.p.amountCents, row.p.currency)}</h1>
      <p className="text-sm text-muted">Order {row.o.number}</p>
      <form action={completeTestPayment} className="mt-5 grid gap-2">
        <input type="hidden" name="reference" value={reference} />
        <SubmitButton name="outcome" value="success">Simulate successful payment</SubmitButton>
        <SubmitButton name="outcome" value="fail" className="btn-outline">Simulate failure</SubmitButton>
      </form>
    </div>
  );
}
