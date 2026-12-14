import Link from "next/link";
import { findProducts } from "@/lib/catalog";
import { liveSale } from "@/lib/sales";
import { Countdown } from "./forms";
import { ProductRail } from "./product";

/** Black Friday block with countdown. Renders nothing when no sale is running. */
export async function SaleStrip() {
  const sale = await liveSale();
  if (!sale) return null;
  const { items } = await findProducts({ sale: true, limit: 18 });
  if (!items.length) return null;
  return (
    <section className="min-w-0 bg-black p-1">
      <div className="flex flex-wrap items-center justify-between gap-2 p-2 text-white">
        <h2 className="font-black tracking-wide text-amber-300 uppercase">{sale.label}</h2>
        <Countdown until={sale.endsAt.getTime()} />
        <Link href="/black-friday" className="bg-amber-300 px-3 py-1.5 text-xs font-black text-black">See all deals</Link>
      </div>
      <ProductRail items={items} />
    </section>
  );
}
