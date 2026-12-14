import { asc, eq } from "drizzle-orm";
import { ArrowRight, Clock, Grid2x2, Headphones, RotateCcw, ShieldCheck, Store, Tag, Truck } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { AdBanner, AdTiles, PromotedRail } from "@/components/ads";
import { Countdown } from "@/components/forms";
import { SaleStrip } from "@/components/sale-strip";
import { ProductGrid, ProductRail, Section } from "@/components/product";
import { db } from "@/db";
import { banners, vendors } from "@/db/schema";
import { promotedProducts } from "@/lib/ads";
import { cachedProducts as findProducts, categoryTree, getCategories } from "@/lib/catalog";
import { formatIn, tidyAmount } from "@/lib/currency";
import { toCents } from "@/lib/money";
import { shopCurrency } from "@/lib/shop-money";
import { recentlyViewed } from "@/lib/recent";
import { getSettings } from "@/lib/settings";
import { mediaUrl } from "@/lib/util";

export default async function Home() {
  const [slides, categories, trending, deals, fresh, budget, featured, more, recent, settings] = await Promise.all([
    db.select().from(banners).where(eq(banners.active, true)).orderBy(asc(banners.sortOrder)),
    getCategories(),
    findProducts({ sort: "popular", limit: 12 }),
    findProducts({ deals: true, limit: 18 }),
    findProducts({ sort: "newest", limit: 12 }),
    findProducts({ max: toCents(50), sort: "price_asc", limit: 18 }),
    findProducts({ featured: true, limit: 18 }),
    findProducts({ sort: "price_desc", limit: 60 }),
    recentlyViewed(),
    getSettings(),
  ]);
  const top = categories.filter((c) => !c.parentId);
  const currency = await shopCurrency();
  const money = (cents: number) => formatIn(cents, currency);
  const [sponsored, stores] = await Promise.all([
    promotedProducts("in_grid", 6),
    db.select({ id: vendors.id, name: vendors.name, slug: vendors.slug }).from(vendors).where(eq(vendors.status, "active")).limit(12),
  ]);
  const departments = (await Promise.all(
    top.map(async (c) => ({ category: c, items: (await findProducts({ categoryIds: categoryTree(categories, c.id), limit: 6 })).items })),
  )).filter((d) => d.items.length > 0);
  const hero = slides.filter((b) => b.placement === "hero");
  const promo = slides.filter((b) => b.placement === "promo");
  const endOfDay = new Date();
  endOfDay.setUTCHours(23, 59, 59, 0);
  const promoCard = (b: (typeof slides)[number]) => (
    <Link key={b.id} href={b.href} className="grid grid-cols-[1.3fr_1fr] items-center gap-2 bg-deep p-3 text-white sm:p-5">
      <span className="min-w-0">
        <span className="text-[11px] font-bold tracking-widest text-red-200 uppercase">{b.eyebrow}</span>
        <span className="mt-1 block text-base leading-tight font-extrabold sm:text-xl">{b.title}</span>
        <span className="btn-primary btn-sm mt-2 rounded-none">{b.ctaLabel}</span>
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={mediaUrl(b.imageKey)} alt="" className="max-h-32 w-full object-contain" />
    </Link>
  );

  return (
    <div className="grid grid-cols-1 gap-1">
      {hero.length > 0 && (
        <section aria-label="Featured" className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]">
          {hero.map((b) => (
            <div key={b.id} className="grid min-w-full snap-start grid-cols-[1.3fr_1fr] items-center gap-2 bg-gradient-to-br from-deep to-brand p-4 text-white sm:p-8">
              <div>
                <p className="text-[11px] font-bold tracking-widest text-red-200 uppercase">{b.eyebrow}</p>
                <p className="mt-1 text-xl leading-tight font-black sm:text-4xl">{b.title}</p>
                <p className="mt-2 max-w-md text-xs text-neutral-300 sm:text-base">{b.subtitle}</p>
                <Link href={b.href} className="btn-primary btn-sm mt-3 rounded-none">{b.ctaLabel} <ArrowRight className="size-4" aria-hidden /></Link>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(b.imageKey)} alt="" className="mx-auto max-h-60 w-full object-contain" />
            </div>
          ))}
        </section>
      )}

      <nav aria-label="Quick links" className="grid grid-cols-5 gap-0.5 text-center text-[11px] font-semibold">
        {([["/deals", "Deals", Tag], ["/search?sort=newest", "New in", Clock], ["/categories", "Categories", Grid2x2], ["/recently-viewed", "Viewed", RotateCcw], ["/sell", "Sell", Store]] as const).map(([href, label, Icon]) => (
          <Link key={href} href={href} className="grid justify-items-center gap-1 bg-white py-2"><Icon className="size-5 text-brand" aria-hidden />{label}</Link>
        ))}
      </nav>

      <AdTiles slot="home_tiles" />

      <section aria-label="Shop by category" className="grid grid-cols-4 gap-1 bg-white p-1 sm:grid-cols-6 lg:grid-cols-10">
        {top.map((c) => (
          <Link key={c.id} href={`/c/${c.slug}`} className="grid content-start justify-items-center border border-line p-1 text-center text-[11px] leading-tight font-medium">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(c.imageKey)} alt="" className="mb-1 aspect-square w-full object-cover" />
            {c.name}
          </Link>
        ))}
      </section>

      <ul aria-label="Why shop here" className="flex gap-4 overflow-x-auto bg-brand-soft px-3 py-2 text-xs font-semibold whitespace-nowrap [scrollbar-width:none] sm:justify-around">
        {([[Truck, settings.freeShippingCents > 0 ? `Free delivery over ${money(settings.freeShippingCents)}` : "Nationwide delivery"], [ShieldCheck, "Secure payments"], [RotateCcw, "15-day returns"], [Headphones, "Real support"]] as const).map(([Icon, label]) => (
          <li key={label} className="flex items-center gap-1.5"><Icon className="size-4 text-brand" aria-hidden />{label}</li>
        ))}
      </ul>

      <SaleStrip />

      {deals.items.length > 0 && (
        <section className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-brand p-2 text-white">
            <div><h2>Today&apos;s deals</h2><p className="text-xs text-red-100">Marked down across every category</p></div>
            <Countdown until={endOfDay.getTime()} />
            <Link href="/deals" className="btn-dark btn-sm rounded-none">Shop all</Link>
          </div>
          <div className="mt-0.5"><ProductRail items={deals.items} /></div>
        </section>
      )}

      <PromotedRail />

      {recent.length > 0 && <Section title="Recently viewed" href="/recently-viewed"><ProductRail items={recent} /></Section>}

      <Section title="Trending now" href="/search"><ProductGrid items={trending.items} sponsored={sponsored.slice(0, 2)} /></Section>

      <AdBanner slot="home_wide" />

      <nav aria-label="Shop by budget" className="grid grid-cols-4 gap-0.5 text-center">
        {[25, 50, 100, 500].map((n) => tidyAmount(n, currency.rate)).map((n) => (
          <Link key={n} href={`/search?max=${n}`} className="bg-brand-soft py-3 text-brand">
            <span className="block text-[11px] font-semibold">Under</span><b className="text-sm">{formatIn(toCents(n), { code: currency.code, rate: 1 }).replace(/\.00$/, "")}</b>
          </Link>
        ))}
      </nav>

      {promo.length > 0 && <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">{promo.map(promoCard)}</div>}

      {budget.items.length > 0 && <Section title={`Under ${money(toCents(50))}`} sub="Small prices" href={`/search?max=${tidyAmount(50, currency.rate)}&sort=price_asc`} tone="dark"><ProductRail items={budget.items} /></Section>}
      {featured.items.length > 0 && <Section title="Featured picks" href="/search"><ProductRail items={featured.items} /></Section>}

      <Section title="New this week" href="/search?sort=newest"><ProductGrid items={fresh.items} /></Section>

      {stores.length > 0 && (
        <Section title="Shop by store">
          <div className="grid grid-cols-2 gap-0.5 sm:grid-cols-4">
            {stores.map((v) => (
              <Link key={v.id} href={`/store/${v.slug}`} className="flex items-center gap-2 bg-white p-2 text-xs font-semibold">
                <Store className="size-6 shrink-0 text-brand" aria-hidden /><span className="line-clamp-2">{v.name}</span>
              </Link>
            ))}
          </div>
        </Section>
      )}

      {departments.map(({ category, items }, i) => (
        <Fragment key={category.id}>
          <Section title={category.name} href={`/c/${category.slug}`} tone={i % 3 === 0 ? "dark" : "light"}>
            <ProductGrid items={items} />
          </Section>
          {i === 2 && <AdBanner slot="home_feed" />}
        </Fragment>
      ))}

      <AdBanner slot="footer_wide" />
      <Section title="More to love" href="/search" tone="brand"><ProductGrid items={more.items} sponsored={sponsored.slice(2)} /></Section>
    </div>
  );
}
