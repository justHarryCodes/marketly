import Link from "next/link";
import { promotedProducts } from "@/lib/ads";
import { findProducts, getCategories } from "@/lib/catalog";
import { recentlyViewed } from "@/lib/recent";
import { mediaUrl } from "@/lib/util";
import { AdBanner, PromotedRail } from "./ads";
import { ProductGrid, ProductRail, Section } from "./product";
import { SaleStrip } from "./sale-strip";

/** The shopping feed at the foot of most pages: categories, promotions, deals and popular items. */
export async function MoreToShop({ exclude = [], showSale = true }: { exclude?: string[]; showSale?: boolean }) {
  const skip = new Set(exclude);
  const [recent, popular, deals, categories, sponsored] = await Promise.all([
    recentlyViewed(),
    findProducts({ limit: 24 + skip.size }),
    findProducts({ deals: true, limit: 14 }),
    getCategories(),
    promotedProducts("in_grid", 3),
  ]);
  const viewed = recent.filter((p) => !skip.has(p.id));
  const feed = popular.items.filter((p) => !skip.has(p.id)).slice(0, 24);
  return (
    <div className="mt-2 grid grid-cols-1 gap-1">
      <nav aria-label="Browse categories" className="flex gap-1 overflow-x-auto bg-white p-1 [scrollbar-width:none]">
        {categories.filter((c) => !c.parentId).map((c) => (
          <Link key={c.id} href={`/c/${c.slug}`} className="grid w-20 shrink-0 content-start border border-line p-1 text-center text-[11px] leading-tight font-medium">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(c.imageKey)} alt="" loading="lazy" className="mb-1 aspect-square w-full object-cover" />
            {c.name}
          </Link>
        ))}
      </nav>
      {showSale && <SaleStrip />}
      <PromotedRail />
      {deals.items.length > 0 && <Section title="Deals you can grab" href="/deals" tone="brand"><ProductRail items={deals.items.filter((p) => !skip.has(p.id))} /></Section>}
      {viewed.length > 0 && <Section title="Recently viewed" href="/recently-viewed"><ProductRail items={viewed} /></Section>}
      <AdBanner slot="footer_wide" />
      <Section title="More to love" href="/search" tone="dark">
        <ProductGrid items={feed} sponsored={sponsored.filter((a) => !skip.has(a.id) && !feed.some((p) => p.id === a.id))} />
      </Section>
    </div>
  );
}
