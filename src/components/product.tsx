import { ChevronRight, Images, ShoppingCart, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { addToCart } from "@/actions/shop";
import type { PromotedProduct } from "@/lib/ads";
import type { ProductCardData } from "@/lib/catalog";
import { shopMoney } from "@/lib/shop-money";
import { getSettings } from "@/lib/settings";
import { mediaUrl } from "@/lib/util";
import { DealTag } from "./deal-tag";
import { Stars } from "./ui";

export const discountPct = (p: { priceCents: number; compareAtCents: number | null }) =>
  p.compareAtCents && p.compareAtCents > p.priceCents ? Math.round((1 - p.priceCents / p.compareAtCents) * 100) : 0;

/** Square-edged, edge-to-edge card. Every badge reflects real data. */
export async function ProductCard({ p, adId }: { p: ProductCardData; adId?: string }) {
  // Promoted cards go through the click counter with a plain anchor, so nothing is prefetched.
  const Anchor = adId ? "a" : Link;
  const href = adId ? `/api/ads/${adId}` : `/p/${p.slug}`;
  const { freeShippingCents } = await getSettings();
  const money = await shopMoney();
  const off = discountPct(p);
  const freeDelivery = freeShippingCents > 0 && p.priceCents >= freeShippingCents;
  return (
    <article className={`group flex min-w-0 flex-col bg-white ${p.dealLabel ? "outline-2 -outline-offset-2 outline-black" : ""}`}>
      <Anchor href={href} className="relative block overflow-hidden">
        {adId && <span className="absolute top-0 right-0 z-10 bg-black/60 px-1 text-[9px] font-bold text-white uppercase">Ad</span>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mediaUrl(p.images[0])} alt={p.name} loading="lazy" className="aspect-square w-full object-cover transition-transform group-hover:scale-105" />
        {p.images.length > 1 && <span className="absolute right-0 bottom-0 flex items-center gap-0.5 bg-black/60 px-1 py-0.5 text-[10px] font-semibold text-white"><Images className="size-3" aria-hidden />{p.images.length}</span>}
        {off > 0 && <span className="absolute top-0 left-0 bg-brand px-1.5 py-0.5 text-[11px] font-bold text-white">-{off}%</span>}
        {p.stock > 0 && p.stock <= 5 && <span className="absolute bottom-0 left-0 bg-ink/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">Only {p.stock} left</span>}
      </Anchor>
      {p.dealLabel && <DealTag label={p.dealLabel} className="justify-center py-1" />}
      <div className="flex flex-1 flex-col gap-0.5 p-1.5">
        <Anchor href={href} className="line-clamp-2 min-h-8 text-xs leading-4 sm:text-[13px]">{p.name}</Anchor>
        <div className="flex flex-wrap items-center gap-x-1.5">
          <Stars sum={p.ratingSum} count={p.ratingCount} />
          {p.soldCount > 0 && <span className="text-xs text-muted">{p.soldCount} sold</span>}
        </div>
        {freeDelivery && <span className="text-[11px] font-semibold text-green-700">Free delivery</span>}
        {p.optionNames.length > 0 && <span className="text-[11px] text-muted">{p.optionNames.join(" · ")} options</span>}
        <div className="mt-auto flex items-end justify-between gap-1">
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-1 leading-tight">
            <b className="text-[15px] text-brand">{money(p.priceCents)}</b>
            {off > 0 && <s className="text-[11px] text-muted">{money(p.compareAtCents!)}</s>}
          </p>
          {p.stock > 0 && p.optionNames.length > 0 ? (
            <Anchor href={href} className="grid size-8 shrink-0 place-items-center border border-brand text-brand hover:bg-brand hover:text-white" aria-label={`Choose options for ${p.name}`}>
              <SlidersHorizontal className="size-4" aria-hidden />
            </Anchor>
          ) : p.stock > 0 ? (
            <form action={addToCart}>
              <input type="hidden" name="productId" value={p.id} />
              <button className="grid size-8 shrink-0 cursor-pointer place-items-center border border-brand text-brand hover:bg-brand hover:text-white" aria-label={`Add ${p.name} to cart`}>
                <ShoppingCart className="size-4" aria-hidden />
              </button>
            </form>
          ) : (
            <span className="text-xs font-semibold text-red-700">Sold out</span>
          )}
        </div>
      </div>
    </article>
  );
}

/** `sponsored` cards are mixed in near the top and then every eight places. */
export function ProductGrid({ items, sponsored = [] }: { items: ProductCardData[]; sponsored?: PromotedProduct[] }) {
  const cards: (ProductCardData & { adId?: string })[] = [...items];
  sponsored.slice(0, Math.ceil(items.length / 8)).forEach((ad, i) => cards.splice(Math.min(2 + i * 9, cards.length), 0, ad));
  return (
    <div className="grid grid-cols-2 gap-0.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      {cards.map((p) => <ProductCard key={p.adId ?? p.id} p={p} adId={p.adId} />)}
    </div>
  );
}

/** Horizontal, swipeable strip. */
export const ProductRail = ({ items }: { items: (ProductCardData & { adId?: string })[] }) => (
  <div className="flex snap-x gap-0.5 overflow-x-auto [scrollbar-width:none]">
    {items.map((p) => (
      <div key={p.adId ?? p.id} className="grid w-[31%] shrink-0 snap-start sm:w-44"><ProductCard p={p} adId={p.adId} /></div>
    ))}
  </div>
);

export function Section({ title, sub, href, tone = "light", children }: {
  title: string; sub?: string; href?: string; tone?: "light" | "dark" | "brand"; children: React.ReactNode;
}) {
  const tones = { light: "bg-white text-ink", dark: "bg-deep text-white", brand: "bg-brand text-white" };
  return (
    <section className="min-w-0">
      <div className={`flex items-center justify-between gap-2 px-2 py-2 ${tones[tone]}`}>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h2 className="text-base sm:text-lg">{title}</h2>
          {sub && <span className="text-xs opacity-75">{sub}</span>}
        </div>
        {href && <Link href={href} className="flex shrink-0 items-center text-xs font-bold">See all<ChevronRight className="size-4" aria-hidden /></Link>}
      </div>
      <div className="mt-0.5">{children}</div>
    </section>
  );
}
