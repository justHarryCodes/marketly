import Link from "next/link";
import { AdBanner, PromotedRail } from "@/components/ads";
import { ProductGrid, Section } from "@/components/product";
import { ClearHistory } from "@/components/recent";
import { Empty } from "@/components/ui";
import { findProducts } from "@/lib/catalog";
import { recentlyViewed } from "@/lib/recent";
import { RECENT_MAX } from "@/lib/recent-shared";

export const metadata = { title: "Recently viewed", robots: { index: false } };

export default async function RecentlyViewed() {
  const [items, popular] = await Promise.all([recentlyViewed(undefined, RECENT_MAX), findProducts({ limit: 30 })]);
  const seen = new Set(items.map((p) => p.id));
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex items-center justify-between gap-2 px-2 py-2">
        <h1>Recently viewed</h1>
        {items.length > 0 && <ClearHistory />}
      </div>
      {items.length > 0 ? <ProductGrid items={items} /> : (
        <Empty title="Nothing viewed yet"><Link href="/deals" className="link">Browse today&apos;s deals</Link></Empty>
      )}
      <PromotedRail />
      <AdBanner slot="footer_wide" />
      <Section title="Popular right now" href="/search"><ProductGrid items={popular.items.filter((p) => !seen.has(p.id)).slice(0, 24)} /></Section>
    </div>
  );
}
