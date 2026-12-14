import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { resolveReturn } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Empty, PageHead, Status } from "@/components/ui";
import { db } from "@/db";
import { fulfillments, orders, returnRequests, vendors } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { money } from "@/lib/money";
import { returnValue } from "@/lib/orders";
import { fmtDate } from "@/lib/util";

export default async function Returns() {
  const staff = await requireStaff();
  const list = await db.select({ r: returnRequests, f: fulfillments, o: orders, vendor: vendors.name }).from(returnRequests)
    .innerJoin(fulfillments, eq(fulfillments.id, returnRequests.fulfillmentId))
    .innerJoin(orders, eq(orders.id, fulfillments.orderId)).innerJoin(vendors, eq(vendors.id, fulfillments.vendorId))
    .orderBy(desc(returnRequests.createdAt)).limit(100);
  return (
    <>
      <PageHead title="Returns and refunds" />
      {!list.length && <Empty title="No return requests" />}
      <div className="grid gap-3">
        {list.map(({ r, f, o, vendor }) => (
          <article key={r.id} className="card text-sm">
            <div className="flex justify-between gap-2"><h3><Link href={`/admin/orders/${o.id}`} className="link">{o.number}</Link> · {vendor} · {money(returnValue(f.subtotalCents, o), o.currency)}</h3><Status value={r.status} /></div>
            <p className="mt-1">{r.reason}</p><p className="text-xs text-muted">{fmtDate(r.createdAt)}</p>
            {(r.status === "requested" || (r.status === "approved" && staff.role === "admin")) && o.status !== "refunded" && (
              <ActionForm action={resolveReturn} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="id" value={r.id} />
                {r.status === "requested" ? (
                  <>
                    <input name="note" placeholder="Note" aria-label="Note" className="input max-w-60" />
                    <SubmitButton name="decision" value="approve">Approve</SubmitButton>
                    <SubmitButton name="decision" value="reject" className="btn-danger">Reject</SubmitButton>
                  </>
                ) : <SubmitButton name="decision" value="refund" confirm="Item received back? This refunds the customer and cannot be undone.">Refund customer</SubmitButton>}
              </ActionForm>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
