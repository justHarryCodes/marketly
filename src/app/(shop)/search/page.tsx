import { MoreToShop } from "@/components/more";
import { Listing, listingQuery, type ListingParams } from "@/components/listing";
import { PageHead } from "@/components/ui";
import { findProducts } from "@/lib/catalog";

export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<ListingParams> }) {
  const query = await searchParams;
  const result = await findProducts(await listingQuery(query));
  return (
    <>
      <PageHead title={query.q ? `Results for “${String(query.q).slice(0, 100)}”` : "All products"} />
      <Listing result={result} params={query} path="/search" />
      <MoreToShop exclude={result.items.map((p) => p.id)} />
    </>
  );
}
