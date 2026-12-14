import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { toggleWishlist } from "@/actions/shop";
import { SubmitButton } from "@/components/forms";
import { ProductCard } from "@/components/product";
import { Empty, PageHead } from "@/components/ui";
import { db } from "@/db";
import { products, vendors, wishlist } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { cardFields } from "@/lib/catalog";

export const metadata = { title: "Wishlist" };

export default async function WishlistPage() {
  const user = await requireUser("/account/wishlist");
  const items = await db.select(cardFields).from(wishlist)
    .innerJoin(products, eq(products.id, wishlist.productId))
    .innerJoin(vendors, eq(vendors.id, products.vendorId))
    .where(and(eq(wishlist.userId, user.id), eq(products.status, "active"), eq(vendors.status, "active")))
    .orderBy(desc(wishlist.createdAt));
  return (
    <>
      <PageHead title="Wishlist" sub={items.length ? `${items.length} saved` : undefined} />
      <div className="grid grid-cols-2 gap-0.5 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((p) => (
          <div key={p.id} className="flex min-w-0 flex-col bg-white">
            <ProductCard p={p} />
            <form action={toggleWishlist} className="mt-auto grid">
              <input type="hidden" name="productId" value={p.id} />
              <input type="hidden" name="slug" value={p.slug} />
              <SubmitButton className="min-h-9 cursor-pointer border-t border-line text-xs font-semibold text-muted hover:text-brand">Remove</SubmitButton>
            </form>
          </div>
        ))}
      </div>
      {!items.length && <Empty title="Nothing saved yet">Tap the heart on a product to keep it here. <Link href="/deals" className="link">Browse deals</Link></Empty>}
    </>
  );
}
