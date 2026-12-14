import { and, asc, count, desc, eq } from "drizzle-orm";
import { BadgeCheck, ChevronRight, Heart, RotateCcw, ShieldCheck, Store, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ShareProduct } from "@/components/share-product";
import { notFound } from "next/navigation";
import { cache } from "react";
import { addReview, toggleWishlist } from "@/actions/shop";
import { BuyBox } from "@/components/buy-box";
import { AdBanner, PromotedRail } from "@/components/ads";
import { DealTag } from "@/components/deal-tag";
import { ActionForm, Countdown, SubmitButton } from "@/components/forms";
import { Gallery } from "@/components/gallery";
import { discountPct, ProductGrid, ProductRail, Section } from "@/components/product";
import { TrackView } from "@/components/recent";
import { Select, Stars, TextArea } from "@/components/ui";
import { db } from "@/db";
import { productVariants, products, reviews, users, vendors, wishlist } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { compareNow, dealEndsAt, dealLabel, priceNow } from "@/lib/deal-sql";
import { alsoLiked, findProducts, getCategories } from "@/lib/catalog";
import { shopMoney } from "@/lib/shop-money";
import { recentlyViewed } from "@/lib/recent";
import { getSettings } from "@/lib/settings";
import { fmtDate, mediaUrl } from "@/lib/util";
import { warrantyText } from "@/lib/variants";

const load = cache(async (slug: string) => {
  const [row] = await db.select({ product: products, vendor: vendors, sale: { priceNow, compareNow, label: dealLabel, endsAt: dealEndsAt } }).from(products)
    .innerJoin(vendors, eq(vendors.id, products.vendorId))
    .where(and(eq(products.slug, slug), eq(products.status, "active"), eq(vendors.status, "active")));
  // Show and sell at the price that applies right now.
  return row && { ...row, product: { ...row.product, priceCents: row.sale.priceNow, compareAtCents: row.sale.compareNow } };
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const row = await load((await params).slug);
  return row ? { title: row.product.name, description: row.product.description.slice(0, 160) } : {};
}

const TABS = [["overview", "Overview"], ["specs", "Specifications"], ["description", "Description"], ["reviews", "Reviews"], ["delivery", "Delivery & warranty"], ["similar", "Similar"]];

export default async function ProductPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ choose?: string }> }) {
  const row = await load((await params).slug);
  if (!row) notFound();
  const { product: p, vendor, sale } = row;
  const user = await currentUser();
  const money = await shopMoney();
  const [list, ratings, liked, fromSeller, recent, categories, settings, saved, variants] = await Promise.all([
    db.select({ review: reviews, author: users.name }).from(reviews).innerJoin(users, eq(users.id, reviews.userId))
      .where(and(eq(reviews.productId, p.id), eq(reviews.status, "published"))).orderBy(desc(reviews.createdAt)).limit(30),
    db.select({ rating: reviews.rating, n: count() }).from(reviews)
      .where(and(eq(reviews.productId, p.id), eq(reviews.status, "published"))).groupBy(reviews.rating),
    alsoLiked(p.id, p.categoryId, 18),
    findProducts({ vendorId: vendor.id, limit: 13 }),
    recentlyViewed(p.id),
    getCategories(),
    getSettings(),
    user ? db.select().from(wishlist).where(and(eq(wishlist.userId, user.id), eq(wishlist.productId, p.id))) : Promise.resolve([]),
    db.select().from(productVariants).where(and(eq(productVariants.productId, p.id), eq(productVariants.active, true))).orderBy(asc(productVariants.position)),
  ]);

  const category = categories.find((c) => c.id === p.categoryId);
  const parent = categories.find((c) => c.id === category?.parentId);
  // Each choice adds its extra to the price that applies right now.
  const price = (extra: number) => {
    const now = { priceCents: p.priceCents + extra, compareAtCents: p.compareAtCents && p.compareAtCents + extra };
    const off = discountPct(now);
    return { price: money(now.priceCents), compare: off ? money(now.compareAtCents!) : null, save: off ? money(now.compareAtCents! - now.priceCents) : null, off };
  };
  const warranty = warrantyText(p.warrantyMonths);
  const freeDelivery = settings.freeShippingCents > 0 && p.priceCents >= settings.freeShippingCents;
  const specs = [
    ...(p.brand ? [{ name: "Brand", value: p.brand }] : []),
    ...p.specs,
    ...p.optionNames.map((name, i) => ({ name: `${name} options`, value: [...new Set(variants.map((v) => v.values[i]))].join(", ") })),
    { name: "Warranty", value: warranty ?? "No warranty stated by the seller" },
    ...(category ? [{ name: "Category", value: category.name }] : []),
    { name: "Seller", value: vendor.name },
    { name: "Item code", value: p.id.slice(0, 8).toUpperCase() },
    { name: "Availability", value: p.stock > 0 ? `${p.stock} in stock` : "Sold out" },
    { name: "Listed", value: fmtDate(p.createdAt) },
  ];
  const sellerItems = fromSeller.items.filter((x) => x.id !== p.id).slice(0, 12);

  return (
    <div className="grid grid-cols-1 gap-1 pb-14 sm:gap-2 sm:pb-0">
      <TrackView productId={p.id} />
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 overflow-x-auto px-2 py-1 text-xs whitespace-nowrap text-muted">
        <Link href="/">Home</Link>
        {[parent, category].map((c) => c && <span key={c.id} className="flex items-center gap-1"><ChevronRight className="size-3" aria-hidden /><Link href={`/c/${c.slug}`}>{c.name}</Link></span>)}
        <ChevronRight className="size-3" aria-hidden /><span className="truncate">{p.name}</span>
      </nav>

      <div id="overview" className="grid scroll-mt-12 grid-cols-1 gap-0.5 md:grid-cols-2">
        <Gallery images={p.images.length ? p.images.map(mediaUrl) : [mediaUrl(null)]} name={p.name} />

        <div className="grid min-w-0 grid-cols-1 content-start gap-0.5">
          {sale.label && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-black px-3 py-2 text-white">
              <DealTag label={sale.label} className="text-sm" />
              <span className="text-xs text-amber-200">Ends {fmtDate(new Date(sale.endsAt!))}</span>
              <Countdown until={new Date(sale.endsAt!).getTime()} />
            </div>
          )}
          <BuyBox
            productId={p.id} base={price(0)} names={p.optionNames} stock={p.stock} ask={(await searchParams).choose === "1"}
            choices={variants.map((v) => ({ id: v.id, values: v.values, stock: v.stock, ...price(v.extraCents) }))}
          >
            <h1 className="text-lg sm:text-2xl">{p.name}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars sum={p.ratingSum} count={p.ratingCount} />
              {p.soldCount > 0 && <span className="text-xs text-muted">{p.soldCount} sold</span>}
              <span className={`text-xs font-semibold ${p.stock > 5 ? "text-green-700" : "text-red-700"}`}>
                {p.stock === 0 ? "Sold out" : p.stock <= 5 ? `Only ${p.stock} left` : "In stock"}
              </span>
            </div>
            <div className="flex flex-wrap gap-1 text-[11px] font-semibold">
              {freeDelivery && <span className="bg-green-100 px-2 py-0.5 text-green-800">Free delivery</span>}
              {warranty && <a href="#delivery" className="bg-ink px-2 py-0.5 text-white">{warranty}</a>}
              <span className="bg-brand-soft px-2 py-0.5 text-brand">15-day returns</span>
              <span className="bg-neutral-100 px-2 py-0.5">Secure marketplace payment</span>
            </div>
            {p.specs.length > 0 && (
              <ul className="grid list-inside list-disc text-sm">
                {p.specs.slice(0, 4).map((s) => <li key={s.name}><b>{s.name}:</b> {s.value}</li>)}
              </ul>
            )}
          </BuyBox>
          <form action={toggleWishlist} className="bg-white px-3 py-2">
            <input type="hidden" name="productId" value={p.id} />
            <input type="hidden" name="slug" value={p.slug} />
            <button className="link flex cursor-pointer items-center gap-1.5 text-sm">
              <Heart className={`size-4 ${saved.length ? "fill-brand" : ""}`} aria-hidden /> {saved.length ? "Saved to wishlist" : "Save to wishlist"}
            </button>
          </form>

          <ShareProduct slug={p.slug} name={p.name} />

          <Link href={`/store/${vendor.slug}`} className="flex items-center gap-3 bg-white p-3 text-sm">
            <Store className="size-8 shrink-0 text-brand" aria-hidden />
            <span className="min-w-0 flex-1">
              <b className="flex items-center gap-1">{vendor.name}{vendor.kycStatus === "verified" && <BadgeCheck className="size-4 text-brand" aria-label="Verified seller" />}</b>
              <span className="block truncate text-muted">{fromSeller.total} products · {vendor.description}</span>
            </span>
            <span className="btn-outline btn-sm rounded-none">Visit store</span>
          </Link>

          <ul className="grid grid-cols-3 gap-0.5 text-center text-[11px]">
            {([[Truck, "3 to 7 business days"], [RotateCcw, "15-day returns"], [ShieldCheck, "Pay the marketplace"]] as const).map(([Icon, text]) => (
              <li key={text} className="grid justify-items-center gap-1 bg-white p-2"><Icon className="size-5 text-brand" aria-hidden />{text}</li>
            ))}
          </ul>
        </div>
      </div>

      <AdBanner slot="product_page" />

      <nav aria-label="Product sections" style={{ top: "var(--header-offset, 0px)" }} className="sticky z-30 flex transition-[top] duration-200 overflow-x-auto border-b border-line bg-white text-sm font-semibold whitespace-nowrap [scrollbar-width:none]">
        {TABS.map(([id, label]) => <a key={id} href={`#${id}`} className="px-3 py-2.5 hover:text-brand">{label}</a>)}
      </nav>

      <div id="specs" className="scroll-mt-44">
        <Section title="Specifications">
          <dl className="grid gap-px bg-line text-sm md:grid-cols-2">
            {specs.map((s) => (
              <div key={s.name} className="grid grid-cols-[40%_1fr] bg-white">
                <dt className="bg-neutral-50 px-3 py-2 text-muted">{s.name}</dt>
                <dd className="px-3 py-2 break-words">{s.value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>

      <div id="description" className="scroll-mt-44">
        <Section title="Product description">
          <div className="bg-white">
            <p className="p-3 text-sm leading-relaxed whitespace-pre-line text-neutral-700">{p.description}</p>
            <div className="mx-auto max-w-2xl">
              {p.images.map((k, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={k} src={mediaUrl(k)} alt={`${p.name}, view ${i + 1}`} loading="lazy" className="w-full" />
              ))}
            </div>
          </div>
        </Section>
      </div>

      {sellerItems.length > 0 && (
        <Section title={`More from ${vendor.name}`} href={`/store/${vendor.slug}`}><ProductRail items={sellerItems} /></Section>
      )}

      <div id="reviews" className="scroll-mt-44">
        <Section title="Customer reviews" sub={`${p.ratingCount} total`}>
          <div className="grid gap-0.5 md:grid-cols-[280px_1fr]">
            <div className="bg-white p-3">
              <p className="text-3xl font-black">{p.ratingCount ? (p.ratingSum / p.ratingCount).toFixed(1) : "–"}<span className="text-sm font-normal text-muted"> / 5</span></p>
              {[5, 4, 3, 2, 1].map((star) => {
                const n = ratings.find((r) => r.rating === star)?.n ?? 0;
                return (
                  <div key={star} className="flex items-center gap-2 text-xs">
                    <span className="w-6">{star}★</span>
                    <progress value={n} max={Math.max(p.ratingCount, 1)} aria-label={`${star} star reviews`} className="h-2 flex-1 accent-amber-400" />
                    <span className="w-6 text-right text-muted">{n}</span>
                  </div>
                );
              })}
              {user ? (
                <ActionForm action={addReview} className="mt-3 grid gap-2">
                  <input type="hidden" name="productId" value={p.id} />
                  <Select label="Rating" name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}</Select>
                  <TextArea label="Your review" name="body" required maxLength={1000} rows={3} />
                  <SubmitButton>Post review</SubmitButton>
                </ActionForm>
              ) : <p className="mt-3 text-xs text-muted">Bought this? <Link href={`/login?next=${encodeURIComponent(`/p/${p.slug}`)}`} className="link">Sign in</Link> to review it.</p>}
            </div>
            <div className="grid content-start gap-0.5">
              {list.length === 0 && <p className="bg-white p-3 text-sm text-muted">No reviews yet. Only customers who received the item can write one.</p>}
              {list.map(({ review, author }) => (
                <article key={review.id} className="bg-white p-3">
                  <p className="text-sm font-bold">{author.split(" ")[0]} · <span className="text-amber-500" aria-label={`${review.rating} out of 5`}>{"★".repeat(review.rating)}</span></p>
                  <p className="mt-1 text-sm">{review.body}</p>
                  <p className="mt-1 text-xs text-muted">Verified purchase · {fmtDate(review.createdAt)}</p>
                </article>
              ))}
            </div>
          </div>
        </Section>
      </div>

      <div id="delivery" className="scroll-mt-44">
        <Section title="Delivery, warranty and returns">
          <div className="grid gap-px bg-line text-sm sm:grid-cols-2 lg:grid-cols-4">
            <p className="bg-white p-3"><b className="block">Warranty</b>{warranty ? <>{warranty} from delivery. {p.warrantyTerms ?? "Contact support with your order number to claim."}</> : "The seller has not stated a warranty for this item."}</p>
            <p className="bg-white p-3"><b className="block">Delivery</b>Usually 3 to 7 business days. {settings.shippingFeeCents > 0 ? `${money(settings.shippingFeeCents)} per order` : "Free"}{settings.freeShippingCents > 0 && `, free on orders over ${money(settings.freeShippingCents)}`}.</p>
            <p className="bg-white p-3"><b className="block">Returns</b>Signed-in customers can request a return within 15 days of delivery from the order page.</p>
            <p className="bg-white p-3"><b className="block">Payment</b>You pay the marketplace, never the seller directly. <Link href="/help" className="link">Questions?</Link></p>
          </div>
        </Section>
      </div>

      <PromotedRail />

      <div id="similar" className="scroll-mt-44">
        <Section title="Customers also liked" href={`/p/${p.slug}/also-liked`} tone="dark"><ProductGrid items={liked} /></Section>
      </div>

      {recent.length > 0 && <Section title="Recently viewed" href="/recently-viewed"><ProductRail items={recent} /></Section>}
      <AdBanner slot="footer_wide" />

    </div>
  );
}
