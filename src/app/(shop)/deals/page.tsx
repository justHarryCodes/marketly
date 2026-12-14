import { MoreToShop } from "@/components/more";
import { Listing, listingQuery, type ListingParams } from "@/components/listing";
import { PageHead } from "@/components/ui";
import { findProducts } from "@/lib/catalog";

export const metadata = { title: "Deals" };

export default async function DealsPage({ searchParams }: { searchParams: Promise<ListingParams> }) {
  const query = await searchParams;
  const result = await findProducts({ ...(await listingQuery(query)), deals: true });
  return (
    <>
      <PageHead title="Deals" sub="Everything currently marked down." />
      <Listing result={result} params={query} path="/deals" />
      <MoreToShop exclude={result.items.map((p) => p.id)} />
    </>
  );
}
