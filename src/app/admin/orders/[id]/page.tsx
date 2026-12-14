import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { adminFulfill, adminOrderAction } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PageHead, Status, TextArea } from "@/components/ui";
import { db } from "@/db";
import { fulfillments, orderItems, orders, payments, vendors } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { money } from "@/lib/money";
import { fmtDate } from "@/lib/util";

export default async function AdminOrder({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [order] = await db.select().from(orders).where(eq(orders.id, id));
  if (!order) notFound();
  const [parts, items, pays] = await Promise.all([
    db.select({ f: fulfillments, vendor: vendors.name }).from(fulfillments).innerJoin(vendors, eq(vendors.id, fulfillments.vendorId)).where(eq(fulfillments.orderId, id)),
    db.select().from(orderItems).where(eq(orderItems.orderId, id)),
    db.select().from(payments).where(eq(payments.orderId, id)),
  ]);
  const shippable = order.status === "paid" || order.status === "processing";
  return (
    <>
      <PageHead title={`Order ${order.number}`} sub={`${fmtDate(order.createdAt)} · ${order.email}`}><Status value={order.status} /></PageHead>
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div className="grid content-start gap-3">
          {parts.map(({ f, vendor }) => (
            <section key={f.id} className="card text-sm">
              <div className="flex justify-between"><h3>{vendor}</h3><Status value={f.status} /></div>
              <ul className="mt-2">{items.filter((i) => i.fulfillmentId === f.id).map((i) => <li key={i.id}>{i.quantity} × {i.name} — {money(i.priceCents * i.quantity, order.currency)}</li>)}</ul>
              <p className="mt-2 text-muted">Commission {money(f.commissionCents, order.currency)} · Seller receives {money(f.netCents, order.currency)}{f.tracking && ` · Tracking ${f.tracking}`}</p>
              {shippable && f.status !== "delivered" && f.status !== "cancelled" && (
                <ActionForm action={adminFulfill} className="mt-3 flex flex-wrap gap-2">
                  <input type="hidden" name="fulfillmentId" value={f.id} />
                  <input name="tracking" placeholder="Tracking number" aria-label="Tracking number" className="input max-w-60" />
                  {f.status === "pending" && <SubmitButton name="status" value="processing" className="btn-outline">Processing</SubmitButton>}
                  {f.status !== "shipped" && <SubmitButton name="status" value="shipped" className="btn-dark">Shipped</SubmitButton>}
                  {f.status === "shipped" && <SubmitButton name="status" value="delivered" confirm="Confirm delivery? This releases the seller's earnings.">Delivered</SubmitButton>}
                </ActionForm>
              )}
            </section>
          ))}
        </div>
        <aside className="grid content-start gap-3 text-sm">
          <div className="card">
            <h3>Customer</h3>
            <p>{order.shipping.fullName} · {order.shipping.phone}<br />{order.shipping.line1}, {order.shipping.city}, {order.shipping.region}, {order.shipping.country}</p>
            {order.userId ? <Link href={`/admin/customers/${order.userId}`} className="link">Open customer record</Link> : <p className="text-muted">Guest checkout</p>}
          </div>
          <div className="card">
            <h3>Money</h3>
            <p>Subtotal {money(order.subtotalCents, order.currency)}<br />Discount {money(order.discountCents, order.currency)} {order.couponCode}<br />Delivery {money(order.shippingCents, order.currency)}<br /><b>Total {money(order.totalCents, order.currency)}</b></p>
            {pays.map((p) => <p key={p.id} className="mt-2 break-all">{p.provider} · {p.reference} <Status value={p.status} /></p>)}
          </div>
          <ActionForm action={adminOrderAction} className="card grid gap-2">
            <input type="hidden" name="id" value={order.id} />
            <TextArea label="Internal note" name="note" defaultValue={order.adminNote ?? ""} rows={3} />
            <SubmitButton name="intent" value="note" className="btn-outline">Save note</SubmitButton>
            {order.status === "pending_payment" && <SubmitButton name="intent" value="cancel" className="btn-danger" confirm="Cancel this unpaid order?">Cancel unpaid order</SubmitButton>}
            {staff.role === "admin" && pays.some((p) => p.status === "succeeded") && (
              <SubmitButton name="intent" value="refund" className="btn-danger" confirm="Refund this order to the customer? This sends money back and cannot be undone.">Refund order</SubmitButton>
            )}
          </ActionForm>
        </aside>
      </div>
    </>
  );
}
