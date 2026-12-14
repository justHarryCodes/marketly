import { Grid2x2, Heart, Home, Search, ShoppingBag, ShoppingCart, Tag, User } from "lucide-react";
import Link from "next/link";
import { inboxWaiting, pendingReviews } from "@/lib/account";
import { bannerAds } from "@/lib/ads";
import { mediaUrl } from "@/lib/util";
import { liveSale } from "@/lib/sales";
import { currentUser, isStaffRole } from "@/lib/auth";
import { cartCount } from "@/lib/cart";
import { getCategories } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";
import { CURRENCY } from "@/lib/money";
import { shopCurrency } from "@/lib/shop-money";
import { CurrencySelect } from "./currency-select";
import { MobileMenu } from "./mobile-menu";
import { StickyHeader } from "./sticky-header";

export const Logo = ({ name }: { name: string }) => (
  <span className="flex items-center gap-2 text-xl font-black tracking-tight">
    <span className="grid size-9 place-items-center rounded-xl bg-white text-brand"><ShoppingBag className="size-5" aria-hidden /></span>
    {name}
  </span>
);

const Badge = ({ n }: { n: number }) =>
  n > 0 ? <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full border border-brand bg-white px-1 text-[11px] font-bold text-brand">{n}</span> : null;

export async function Header() {
  const [user, count, categories, settings] = await Promise.all([currentUser(), cartCount(), getCategories(), getSettings()]);
  const top = categories.filter((c) => !c.parentId);
  const dashboard = user && (isStaffRole(user.role) ? ["/admin", "Admin"] : user.role === "vendor" ? ["/vendor", "My store"] : null);
  const [inbox, toReview] = user ? await Promise.all([inboxWaiting(user.id), pendingReviews(user.id)]) : [0, []];
  const [[promo], sale, currency] = await Promise.all([bannerAds("menu"), liveSale(), shopCurrency()]);
  // Only the fields the menu needs are sent to the browser.
  const tree = (parentId: string | null, depth = 0): React.ComponentProps<typeof MobileMenu>["categories"] =>
    categories.filter((c) => c.parentId === parentId)
      .map((c) => ({ id: c.id, name: c.name, slug: c.slug, children: depth < 2 ? tree(c.id, depth + 1) : [] }));
  return (
    <StickyHeader>
    <header className="bg-brand text-white">
      <div className="wrap flex flex-wrap items-center gap-x-2 gap-y-2 px-3 py-2 md:gap-x-5">
        <MobileMenu sale={sale?.label} name={user?.name.split(" ")[0]} categories={tree(null)} inbox={inbox} reviews={toReview.length}
          ad={promo && { id: promo.id, title: promo.title, cta: promo.ctaLabel, image: promo.imageKey ? mediaUrl(promo.imageKey) : null }} />
        <Link href="/" aria-label={`${settings.storeName} home`}><Logo name={settings.storeName} /></Link>
        <form action="/search" role="search" className="order-last flex w-full items-center rounded-full bg-white p-1 sm:order-none sm:w-auto sm:min-w-0 sm:flex-1 sm:basis-40">
          <input name="q" placeholder="Search phones, sofas, generators…" aria-label="Search products" maxLength={100} className="min-w-0 flex-1 rounded-full px-4 text-sm text-ink outline-none" />
          <button className="grid size-9 cursor-pointer place-items-center rounded-full bg-brand text-white" aria-label="Search"><Search className="size-4" aria-hidden /></button>
        </form>
        <nav aria-label="Account" className="ml-auto flex items-center gap-4 text-sm font-medium">
          {settings.currencies.length > 0 && <CurrencySelect current={currency.code} codes={[CURRENCY, ...settings.currencies.map((c) => c.code)]} />}
          <Link href="/sell" className="hidden hover:text-red-100 md:block">Sell with us</Link>
          <Link href="/track" className="hidden hover:text-red-100 md:block">Track order</Link>
          <Link href="/recently-viewed" className="hidden hover:text-red-100 xl:block">Recently viewed</Link>
          {dashboard && <Link href={dashboard[0]} className="rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20">{dashboard[1]}</Link>}
          <Link href={user ? "/account" : "/login"} className="hidden items-center gap-1.5 hover:text-red-100 sm:flex">
            <User className="size-5" aria-hidden /> {user ? user.name.split(" ")[0] : "Sign in"}
          </Link>
          <Link href="/account/wishlist" aria-label="Wishlist" className="hidden hover:text-red-100 sm:block"><Heart className="size-5" aria-hidden /></Link>
          <Link href="/cart" aria-label={`Cart, ${count} items`} className="relative p-1 hover:text-red-100">
            <ShoppingCart className="size-6" aria-hidden /><Badge n={count} />
          </Link>
        </nav>
      </div>
      <nav aria-label="Categories" className="border-t border-white/20">
        <div className="wrap flex gap-5 overflow-x-auto px-3 py-2 text-sm whitespace-nowrap [scrollbar-width:none]">
          {sale && <Link href="/black-friday" className="shrink-0 bg-black px-2 font-black text-amber-300 uppercase">{sale.label}</Link>}
          <Link href="/deals" className="font-bold">Deals</Link>
          {top.map((c) => <Link key={c.id} href={`/c/${c.slug}`} className="text-red-100 hover:text-white">{c.name}</Link>)}
        </div>
      </nav>
    </header>
    </StickyHeader>
  );
}

export async function MobileNav() {
  const count = await cartCount();
  const item = "flex flex-col items-center gap-0.5 text-[11px] font-medium";
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-end border-t border-line bg-white px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:hidden">
      <Link href="/" className={item}><Home className="size-5" aria-hidden />Home</Link>
      <Link href="/categories" className={item}><Grid2x2 className="size-5" aria-hidden />Categories</Link>
      <Link href="/cart" className="relative -mt-7 mx-auto grid size-16 place-items-center rounded-full border-4 border-white bg-brand text-white" aria-label={`Cart, ${count} items`}>
        <ShoppingCart className="size-6" aria-hidden /><Badge n={count} />
      </Link>
      <Link href="/deals" className={item}><Tag className="size-5" aria-hidden />Deals</Link>
      <Link href="/account" className={item}><User className="size-5" aria-hidden />Account</Link>
    </nav>
  );
}
