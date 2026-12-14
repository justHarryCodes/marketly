import { count, eq } from "drizzle-orm";
import { Heart, Inbox, MapPin, Package, ShieldCheck, Star, Ticket, User } from "lucide-react";
import Link from "next/link";
import { OrderCard } from "@/components/order-card";
import { Section } from "@/components/product";
import { PageHead } from "@/components/ui";
import { db } from "@/db";
import { addresses, orders, wishlist } from "@/db/schema";
import { customerOrders, inboxWaiting, pendingReviews, publicVouchers } from "@/lib/account";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser();
  const [[o], [w], [a], inbox, reviews, vouchers, recent] = await Promise.all([
    db.select({ n: count() }).from(orders).where(eq(orders.userId, user.id)),
    db.select({ n: count() }).from(wishlist).where(eq(wishlist.userId, user.id)),
    db.select({ n: count() }).from(addresses).where(eq(addresses.userId, user.id)),
    inboxWaiting(user.id),
    pendingReviews(user.id),
    publicVouchers(user.emailVerifiedAt ? user.email : undefined),
    customerOrders(user.id, undefined, 3),
  ]);
  const tiles = [
    ["/account/orders", "Orders", Package, o.n],
    ["/account/inbox", "New replies", Inbox, inbox],
    ["/account/reviews", "To review", Star, reviews.length],
    ["/account/vouchers", "Vouchers", Ticket, vouchers.length],
    ["/account/wishlist", "Wishlist", Heart, w.n],
    ["/account/addresses", "Addresses", MapPin, a.n],
    ["/account/profile", "Profile", User, null],
    ["/account/security", "Security", ShieldCheck, null],
  ] as const;
  return (
    <>
      <PageHead title={`Hello, ${user.name.split(" ")[0]}`} sub={user.email} />
      <ul className="mb-2 grid grid-cols-4 gap-0.5">
        {tiles.map(([href, label, Icon, n]) => (
          <li key={href} className="grid">
            <Link href={href} className="grid justify-items-center gap-1 bg-white px-1 py-3 text-center text-[11px] font-semibold">
              <Icon className="size-6 text-brand" aria-hidden />
              {label}
              <span className="text-sm font-black">{n ?? " "}</span>
            </Link>
          </li>
        ))}
      </ul>
      {recent.length > 0 && (
        <Section title="Latest orders" href="/account/orders">
          <div className="grid grid-cols-1 gap-1">{recent.map((order) => <OrderCard key={order.id} order={order} />)}</div>
        </Section>
      )}
    </>
  );
}
