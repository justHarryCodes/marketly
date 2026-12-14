import Link from "next/link";
import { Countdown } from "@/components/forms";
import { Listing, listingQuery, type ListingParams } from "@/components/listing";
import { MoreToShop } from "@/components/more";
import { Empty } from "@/components/ui";
import { findProducts } from "@/lib/catalog";
import { liveSale } from "@/lib/sales";
import { fmtDate } from "@/lib/util";

export const metadata = { title: "Black Friday" };

export default async function BlackFriday({ searchParams }: { searchParams: Promise<ListingParams> }) {
  const query = await searchParams;
  const sale = await liveSale();
  const result = sale ? await findProducts({ ...(await listingQuery(query)), sale: true }) : null;
  return (
    <>
      <header className="mb-1 grid justify-items-center gap-2 bg-black p-5 text-center text-white">
        <h1 className="text-4xl font-black tracking-wider text-amber-300 uppercase">{sale?.label ?? "Black Friday"}</h1>
        {sale ? <><p className="text-sm">{sale.name} · ends {fmtDate(sale.endsAt)}</p><Countdown until={sale.endsAt.getTime()} /></> : <p className="text-sm">Our next sale has not started yet.</p>}
      </header>
      {result ? <Listing result={result} params={query} path="/black-friday" /> : (
        <Empty title="No sale running"><Link href="/deals" className="link">See today&apos;s deals</Link></Empty>
      )}
      <MoreToShop exclude={result?.items.map((p) => p.id)} showSale={false} />
    </>
  );
}
