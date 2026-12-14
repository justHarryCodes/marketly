import Link from "next/link";
import { AdBanner } from "@/components/ads";
import { MoreToShop } from "@/components/more";
import { logout } from "@/actions/auth";
import { requireUser } from "@/lib/auth";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  const links = [["/account", "Overview"], ["/account/orders", "Orders"], ["/account/inbox", "Inbox"], ["/account/reviews", "Pending reviews"], ["/account/vouchers", "Vouchers"], ["/account/wishlist", "Wishlist"], ["/account/profile", "Profile"], ["/account/addresses", "Addresses"], ["/account/security", "Security"], ["/account/affiliate", "Affiliate"], ["/account/privacy", "Privacy and data"]];
  return (
    <>
    <AdBanner slot="account" />
    <div className="grid grid-cols-1 gap-5 md:grid-cols-[200px_1fr]">
      <nav aria-label="My account" className="flex h-fit gap-1 overflow-x-auto md:grid">
        {links.map(([href, label]) => <Link key={href} href={href} className="rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap hover:bg-white">{label}</Link>)}
        <form action={logout}><button className="cursor-pointer rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap text-red-700 hover:bg-white">Sign out</button></form>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
    <MoreToShop />
    </>
  );
}
