import { AdBanner } from "@/components/ads";
import Link from "next/link";
import { updateCart } from "@/actions/shop";
import { MoreToShop } from "@/components/more";
import { SubmitButton } from "@/components/forms";
import { Empty, PageHead } from "@/components/ui";
import { cartDetails } from "@/lib/cart";
import { shopMoney } from "@/lib/shop-money";
import { totals } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { mediaUrl } from "@/lib/util";
import { warrantyText } from "@/lib/variants";

export const metadata = { title: "Cart" };

export default async function CartPage() {
  const [lines, settings] = await Promise.all([cartDetails(), getSettings()]);
  const money = await shopMoney();
  if (lines.length === 0) {
    return (
      <>
        <Empty title="Your cart is empty"><Link href="/deals" className="btn-primary mt-3">Shop today&apos;s deals</Link></Empty>
        <MoreToShop />
      </>
    );
  }
  const sum = totals(lines, settings);
  return (
    <>
      <PageHead title="Your cart" />
      <div className="grid gap-1 lg:grid-cols-[1fr_340px]">
        <ul className="grid content-start gap-0.5">
          {lines.map(({ key, product, vendorName, quantity, priceCents, variantId, variantLabel, needsChoice, available }) => (
            <li key={key} className="flex gap-3 bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(product.images[0])} alt="" className="size-24 shrink-0 object-cover" />
              <div className="min-w-0 flex-1">
                <Link href={`/p/${product.slug}`} className="font-semibold">{product.name}</Link>
                {variantLabel && <p className="text-sm">{product.optionNames.join(" / ")}: <b>{variantLabel}</b></p>}
                <p className="text-xs text-muted">Sold by {vendorName}{product.warrantyMonths ? ` · ${warrantyText(product.warrantyMonths)}` : ""}</p>
                {needsChoice
                  ? <p className="text-xs font-semibold text-red-700">Please <Link href={`/p/${product.slug}`} className="underline">choose the options</Link> again, then remove this line</p>
                  : quantity === 0 && <p className="text-xs font-semibold text-red-700">Sold out — remove to continue</p>}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <form action={updateCart} className="flex items-center gap-2">
                    <input type="hidden" name="productId" value={product.id} />
                    {variantId && <input type="hidden" name="variantId" value={variantId} />}
                    <input key={quantity} type="number" name="quantity" min={1} max={Math.min(available, 20)} defaultValue={quantity} aria-label={`Quantity of ${product.name}`} className="input w-20" />
                    <SubmitButton className="btn-outline btn-sm">Update</SubmitButton>
                  </form>
                  <b>{money(priceCents * quantity)}</b>
                  <form action={updateCart}>
                    <input type="hidden" name="productId" value={product.id} />
                    {variantId && <input type="hidden" name="variantId" value={variantId} />}
                    <input type="hidden" name="quantity" value="0" />
                    <button className="cursor-pointer text-xs font-semibold text-red-700 hover:underline">Remove</button>
                  </form>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <aside className="card h-fit text-sm">
          <h2 className="mb-3">Summary</h2>
          <dl className="grid grid-cols-2 gap-2 [&_dd]:text-right">
            <dt>Subtotal</dt><dd>{money(sum.subtotal)}</dd>
            <dt>Delivery</dt><dd>{sum.shipping ? money(sum.shipping) : "Free"}</dd>
            <dt className="text-base font-bold">Total</dt><dd className="text-base font-bold">{money(sum.total)}</dd>
          </dl>
          <Link href="/checkout" className="btn-primary mt-4 w-full">Checkout</Link>
          <p className="mt-2 text-center text-xs text-muted">No account needed.</p>
        </aside>
      </div>
      <AdBanner slot="cart" />
      <MoreToShop exclude={lines.map((l) => l.productId)} />
    </>
  );
}
