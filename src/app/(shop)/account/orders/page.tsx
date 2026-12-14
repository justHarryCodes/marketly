import Link from "next/link";
import { OrderCard } from "@/components/order-card";
import { Empty, PageHead } from "@/components/ui";
import { customerOrders } from "@/lib/account";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "My orders" };

const TABS = {
  all: ["All", undefined],
  unpaid: ["To pay", ["pending_payment"]],
  open: ["In progress", ["paid", "processing"]],
  done: ["Completed", ["completed"]],
  closed: ["Cancelled", ["cancelled", "refunded"]],
} as const;

export default async function MyOrders({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser("/account/orders");
  const wanted = (await searchParams).tab ?? "";
  const tab = Object.hasOwn(TABS, wanted) ? (wanted as keyof typeof TABS) : "all";
  const statuses = TABS[tab][1];
  const list = await customerOrders(user.id, statuses && [...statuses]);
  return (
    <>
      <PageHead title="Orders" />
      <nav aria-label="Filter orders" className="mb-1 flex overflow-x-auto bg-white text-sm font-semibold whitespace-nowrap [scrollbar-width:none]">
        {Object.entries(TABS).map(([key, [label]]) => (
          <Link key={key} href={key === "all" ? "/account/orders" : `?tab=${key}`} aria-current={key === tab ? "page" : undefined}
            className={`border-b-2 px-3 py-2.5 ${key === tab ? "border-brand text-brand" : "border-transparent"}`}>{label}</Link>
        ))}
      </nav>
      <div className="grid grid-cols-1 gap-1">{list.map((o) => <OrderCard key={o.id} order={o} />)}</div>
      {!list.length && (
        <Empty title={tab === "all" ? "No orders yet" : "Nothing here"}><Link href="/deals" className="link">Shop today&apos;s deals</Link></Empty>
      )}
    </>
  );
}
