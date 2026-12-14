import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { vendorFulfill } from "@/actions/vendor";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Empty, PageHead, Status } from "@/components/ui";
import { db } from "@/db";
import { fulfillments, orderItems, orders } from "@/db/schema";
import { requireVendor } from "@/lib/auth";
import { money } from "@/lib/money";
import { fmtDate } from "@/lib/util";

export default async function VendorOrders() {
  const { vendor } = await requireVendor();
  const list = await db.select({ f: fulfillments, o: orders }).from(fulfillments)
    .innerJoin(orders, eq(orders.id, fulfillments.orderId))
    .where(and(eq(fulfillments.vendorId, vendor.id), ne(orders.status, "pending_payment"), ne(orders.status, "cancelled")))
    .orderBy(desc(orders.createdAt)).limit(100);
  const items = list.length ? await db.select().from(orderItems).where(inArray(orderItems.fulfillmentId, list.map((r) => r.f.id))) : [];
  return (
    <>
      <PageHead title="Orders" sub="Only paid orders for your products appear here." />
      {!list.length && <Empty title="No orders yet" />}
      <div className="grid gap-3">
        {list.map(({ f, o }) => (
          <section key={f.id} className="card text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3>{o.number} · {fmtDate(o.createdAt)}</h3><Status value={f.status} /></div>
            <ul className="mt-2">{items.filter((i) => i.fulfillmentId === f.id).map((i) => <li key={i.id}>{i.quantity} × {i.name}</li>)}</ul>
            <p className="mt-2">Goods {money(f.subtotalCents, o.currency)} · Commission {money(f.commissionCents, o.currency)} · <b>You earn {money(f.netCents, o.currency)}</b></p>
            {(f.status === "pending" || f.status === "processing") && (
              <>
                <p className="mt-2 text-muted">Ship to {o.shipping.fullName}, {o.shipping.line1}, {o.shipping.city}, {o.shipping.region}, {o.shipping.country} · {o.shipping.phone}</p>
                <ActionForm action={vendorFulfill} className="mt-3 flex flex-wrap gap-2">
                  <input type="hidden" name="fulfillmentId" value={f.id} />
                  <input name="tracking" placeholder="Tracking number (optional)" aria-label="Tracking number" className="input max-w-60" />
                  {f.status === "pending" && <SubmitButton name="status" value="processing" className="btn-outline">Start processing</SubmitButton>}
                  <SubmitButton name="status" value="shipped">Mark shipped</SubmitButton>
                </ActionForm>
              </>
            )}
            {f.tracking && <p className="mt-2">Tracking: {f.tracking}</p>}
          </section>
        ))}
      </div>
    </>
  );
}
