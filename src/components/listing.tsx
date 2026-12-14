import Link from "next/link";
import { promotedProducts } from "@/lib/ads";
import type { findProducts } from "@/lib/catalog";
import { formatIn, tidyAmount } from "@/lib/currency";
import { toCents } from "@/lib/money";
import { shopCurrency } from "@/lib/shop-money";
import { AdBanner } from "./ads";
import { ProductGrid } from "./product";
import { Empty, Pagination } from "./ui";

export type ListingParams = { q?: string; sort?: string; min?: string; max?: string; page?: string; deals?: string };

/** Price filters are typed in the currency on screen and searched in the store's. */
export async function listingQuery(p: ListingParams) {
  const { rate } = await shopCurrency();
  const price = (v?: string) => (v ? Math.round(toCents(String(v)) / rate) || undefined : undefined);
  return { q: typeof p.q === "string" ? p.q : undefined, sort: p.sort, min: price(p.min), max: price(p.max), page: Number(p.page) || 1 };
}

export async function Listing({ result, params, path }: { result: Awaited<ReturnType<typeof findProducts>>; params: ListingParams; path: string }) {
  const [sponsored, currency] = await Promise.all([promotedProducts("in_grid", 4), shopCurrency()]);
  const shown = new Set(result.items.map((p) => p.id));
  const shortcut = (extra: Record<string, string>) => {
    const query = new URLSearchParams(params.q ? { q: params.q, ...extra } : extra);
    return `${path}?${query}`;
  };
  return (
    <>
      <AdBanner slot="listing_top" />
      <nav aria-label="Quick filters" className="my-1 flex gap-1 overflow-x-auto px-1 text-xs font-semibold whitespace-nowrap [scrollbar-width:none]">
        {[25, 50, 100, 500].map((n) => tidyAmount(n, currency.rate)).map((n) => (
          <Link key={n} href={shortcut({ max: String(n) })} className="border border-line bg-white px-3 py-1.5">Under {formatIn(toCents(n), { code: currency.code, rate: 1 })}</Link>
        ))}
        <Link href={shortcut({ sort: "newest" })} className="border border-line bg-white px-3 py-1.5">New in</Link>
        <Link href={shortcut({ sort: "price_asc" })} className="border border-line bg-white px-3 py-1.5">Cheapest first</Link>
      </nav>
      <form className="mb-4 flex flex-wrap items-end gap-2" action={path}>
        {params.q && <input type="hidden" name="q" value={params.q} />}
        {params.deals && <input type="hidden" name="deals" value={params.deals} />}
        <span className="mr-auto text-sm text-muted">{result.total} item{result.total === 1 ? "" : "s"}</span>
        <input name="min" inputMode="decimal" defaultValue={params.min} placeholder="Min price" aria-label="Minimum price" className="input w-28" />
        <input name="max" inputMode="decimal" defaultValue={params.max} placeholder="Max price" aria-label="Maximum price" className="input w-28" />
        <select name="sort" defaultValue={params.sort ?? "popular"} aria-label="Sort by" className="input w-44">
          <option value="popular">Most popular</option>
          <option value="newest">Newest</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
        <button className="btn-dark">Apply</button>
      </form>
      {result.items.length ? <ProductGrid items={result.items} sponsored={sponsored.filter((a) => !shown.has(a.id))} /> : <Empty title="No products found">Try a different search or filter.</Empty>}
      <Pagination page={result.page} pages={result.pages} path={path} params={params} />
    </>
  );
}
