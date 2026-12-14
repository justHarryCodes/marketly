import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdBanner, PromotedRail } from "@/components/ads";
import { ProductGrid, ProductRail, Section } from "@/components/product";
import { db } from "@/db";
import { products } from "@/db/schema";
import { alsoLiked } from "@/lib/catalog";
import { priceNow } from "@/lib/deal-sql";
import { shopMoney } from "@/lib/shop-money";
import { recentlyViewed } from "@/lib/recent";
import { mediaUrl } from "@/lib/util";

export const metadata = { title: "Customers also liked" };

export default async function AlsoLiked({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product] = await db.select({ id: products.id, name: products.name, slug: products.slug, images: products.images, categoryId: products.categoryId, priceCents: priceNow }).from(products).where(and(eq(products.slug, slug), eq(products.status, "active")));
  if (!product) notFound();
  const money = await shopMoney();
  const [items, recent] = await Promise.all([alsoLiked(product.id, product.categoryId, 48), recentlyViewed(product.id)]);
  return (
    <div className="grid grid-cols-1 gap-2">
      <Link href={`/p/${product.slug}`} className="flex items-center gap-3 bg-white p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mediaUrl(product.images[0])} alt="" className="size-16 object-cover" />
        <span className="min-w-0 text-sm"><span className="block truncate">{product.name}</span><b className="text-brand">{money(product.priceCents)}</b></span>
      </Link>
      <PromotedRail />
      <Section title="Customers also liked" sub={`${items.length} picks`} tone="dark"><ProductGrid items={items} /></Section>
      <AdBanner slot="footer_wide" />
      {recent.length > 0 && <Section title="Recently viewed" href="/recently-viewed"><ProductRail items={recent} /></Section>}
    </div>
  );
}
