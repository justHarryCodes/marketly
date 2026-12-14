import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { requestReturn, resumePayment } from "@/actions/shop";
import { ActionForm, SubmitButton } from "@/components/forms";
import { MoreToShop } from "@/components/more";
import { PageHead, Status, TextArea } from "@/components/ui";
import { db } from "@/db";
import { fulfillments, orderItems, orders, payments, returnRequests, vendors } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { money } from "@/lib/money";
import { warrantyText } from "@/lib/variants";
import { validOrderKey } from "@/lib/order-key";
import { fmtDate, mediaUrl } from "@/lib/util";

export const metadata = { title: "Your order", robots: { index: false } };
const STEPS = ["pending", "processing", "shipped", "delivered"];

export default async function OrderPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ key?: string }> }) {
  const { number } = await params;
  const [order] = await db.select().from(orders).where(eq(orders.number, number));
  if (!order) notFound();
  const user = await currentUser();
  const key = (await searchParams).key ?? (await cookies()).get(`mk_order_${order.number}`)?.value;
  const owner = !!user && order.userId === user.id;
  // Same 404 for "no such order" and "not yours".
  if (!owner && !validOrderKey(order.id, key)) notFound();

  const [parts, items, [payment], returns] = await Promise.all([
    db.select({ f: fulfillments, vendor: vendors.name }).from(fulfillments).innerJoin(vendors, eq(vendors.id, fulfillments.vendorId)).where(eq(fulfillments.orderId, order.id)),
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db.select().from(payments).where(eq(payments.orderId, order.id)),
    db.select({ r: returnRequests }).from(returnRequests).innerJoin(fulfillments, eq(fulfillments.id, returnRequests.fulfillmentId)).where(eq(fulfillments.orderId, order.id)),
  ]);

  return (
    <>
      <PageHead title={`Order ${order.number}`} sub={`Placed ${fmtDate(order.createdAt)}`}><Status value={order.status} /></PageHead>
      {order.status === "pending_payment" && payment && (
        <div className="card mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">We are waiting for your payment. Items are held for 30 minutes.</p>
          <form action={resumePayment}><input type="hidden" name="reference" value={payment.reference} /><SubmitButton>Pay now</SubmitButton></form>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-4">
          {parts.map(({ f, vendor }) => {
            const ret = returns.find((x) => x.r.fulfillmentId === f.id)?.r;
            return (
              <section key={f.id} className="card">
                <div className="flex items-center justify-between"><h3>From {vendor}</h3><Status value={f.status} /></div>
                {f.status !== "cancelled" && order.status !== "pending_payment" && (
                  <ol className="mt-3 grid grid-cols-4 gap-1 text-center text-[11px] text-muted">
                    {STEPS.map((s, i) => (
                      <li key={s}><div className={`mb-1 h-1.5 rounded-full ${i <= STEPS.indexOf(f.status) ? "bg-brand-bright" : "bg-line"}`} />{s === "pending" ? "ordered" : s}</li>
                    ))}
                  </ol>
                )}
                {f.tracking && <p className="mt-2 text-sm">Tracking: <b>{f.tracking}</b></p>}
                <ul className="mt-3 grid gap-3">
                  {items.filter((i) => i.fulfillmentId === f.id).map((i) => (
                    <li key={i.id} className="flex items-center gap-3 text-sm">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={mediaUrl(i.image)} alt="" className="size-14 object-contain" />
                      <span className="flex-1">{i.quantity} × {i.name}{i.warrantyMonths && <span className="block text-xs text-muted">{warrantyText(i.warrantyMonths)} from delivery</span>}</span>
                      <b>{money(i.priceCents * i.quantity, order.currency)}</b>
                    </li>
                  ))}
                </ul>
                {ret ? <p className="mt-3 text-sm">Return: <Status value={ret.status} /></p> : owner && f.status === "delivered" && (
                  <details className="mt-3">
                    <summary className="link cursor-pointer text-sm">Request a return</summary>
                    <ActionForm action={requestReturn} className="mt-2 grid gap-2">
                      <input type="hidden" name="fulfillmentId" value={f.id} />
                      <TextArea label="What went wrong?" name="reason" required minLength={10} maxLength={500} />
                      <SubmitButton className="btn-outline">Send request</SubmitButton>
                    </ActionForm>
                  </details>
                )}
              </section>
            );
          })}
        </div>
        <aside className="grid content-start gap-4 text-sm">
          <div className="card">
            <h3 className="mb-2">Payment</h3>
            <dl className="grid grid-cols-2 gap-1.5 [&_dd]:text-right">
              <dt>Subtotal</dt><dd>{money(order.subtotalCents, order.currency)}</dd>
              {order.discountCents > 0 && <><dt>Discount</dt><dd>-{money(order.discountCents, order.currency)}</dd></>}
              <dt>Delivery</dt><dd>{money(order.shippingCents, order.currency)}</dd>
              <dt className="font-bold">Total</dt><dd className="font-bold">{money(order.totalCents, order.currency)}</dd>
            </dl>
          </div>
          <div className="card">
            <h3 className="mb-2">Delivering to</h3>
            <address className="not-italic">{order.shipping.fullName}<br />{order.shipping.line1}<br />{order.shipping.city}, {order.shipping.region}<br />{order.shipping.country}<br />{order.shipping.phone}</address>
          </div>
        </aside>
      </div>
      <MoreToShop />
    </>
  );
}
