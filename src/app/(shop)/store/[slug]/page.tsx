import { MoreToShop } from "@/components/more";
import { and, eq } from "drizzle-orm";
import { BadgeCheck } from "lucide-react";
import { notFound } from "next/navigation";
import { Listing, listingQuery, type ListingParams } from "@/components/listing";
import { db } from "@/db";
import { vendors } from "@/db/schema";
import { findProducts } from "@/lib/catalog";
import { mediaUrl } from "@/lib/util";

export default async function StorePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<ListingParams> }) {
  const { slug } = await params;
  const query = await searchParams;
  const [vendor] = await db.select().from(vendors).where(and(eq(vendors.slug, slug), eq(vendors.status, "active")));
  if (!vendor) notFound();
  const result = await findProducts({ ...(await listingQuery(query)), vendorId: vendor.id });
  return (
    <>
      <header className="mb-5 flex items-center gap-4 rounded-3xl bg-deep p-6 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mediaUrl(vendor.logoKey)} alt="" className="size-20 rounded-2xl bg-white object-contain" />
        <div>
          <h1 className="flex items-center gap-2">{vendor.name}{vendor.kycStatus === "verified" && <BadgeCheck className="size-6 text-white" aria-label="Verified seller" />}</h1>
          <p className="mt-1 max-w-2xl text-sm text-neutral-300">{vendor.description}</p>
        </div>
      </header>
      <Listing result={result} params={query} path={`/store/${slug}`} />
      <MoreToShop exclude={result.items.map((p) => p.id)} />
    </>
  );
}
