import Link from "next/link";
import type { customerOrders } from "@/lib/account";
import { money } from "@/lib/money";
import { fmtDate, mediaUrl } from "@/lib/util";
import { Status } from "./ui";

type Order = Awaited<ReturnType<typeof customerOrders>>[number];

export function OrderCard({ order }: { order: Order }) {
  const units = order.items.reduce((n, i) => n + i.quantity, 0);
  const waiting = order.status === "pending_payment";
  return (
    <article className="bg-white">
      <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="min-w-0">
          <b className="block truncate text-sm">{order.number}</b>
          <span className="text-xs text-muted">{fmtDate(order.createdAt)}</span>
        </div>
        <Status value={order.status} />
      </header>
      <ul>
        {order.items.slice(0, 3).map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-3 py-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(i.image)} alt="" className="size-14 shrink-0 object-cover" />
            <p className="min-w-0 flex-1 text-sm"><span className="line-clamp-2">{i.name}</span><span className="text-xs text-muted">Qty {i.quantity} · {money(i.priceCents, order.currency)}</span></p>
          </li>
        ))}
        {order.items.length > 3 && <li className="px-3 pb-2 text-xs text-muted">and {order.items.length - 3} more</li>}
      </ul>
      <footer className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
        <p className="text-sm">{units} item{units === 1 ? "" : "s"} · <b className="text-brand">{money(order.totalCents, order.currency)}</b></p>
        <Link href={`/order/${order.number}`} className={`${waiting ? "btn-primary" : "btn-outline"} btn-sm`}>{waiting ? "Pay now" : "View order"}</Link>
      </footer>
    </article>
  );
}
