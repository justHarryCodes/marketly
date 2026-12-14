import { and, desc, eq, inArray } from "drizzle-orm";
import { BadgeCheck, Check as Tick, Headphones, Lock, Minus, Plus, RotateCcw, ShieldCheck, Trash2, Truck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { checkout, updateCart } from "@/actions/shop";
import { CouponBox } from "@/components/coupon-box";
import { ActionForm, Countdown, SubmitButton } from "@/components/forms";
import { ProductRail, Section } from "@/components/product";
import { Check, Field } from "@/components/ui";
import { db } from "@/db";
import { addresses, coupons, reviews, users } from "@/db/schema";
import { publicVouchers } from "@/lib/account";
import { currentUser } from "@/lib/auth";
import { cartDetails, MAX_QTY } from "@/lib/cart";
import { alsoLiked } from "@/lib/catalog";
import { BASE } from "@/lib/currency";
import { money as storeMoney } from "@/lib/money";
import { couponProblem, totals } from "@/lib/pricing";
import { limitByIp, RateLimitError } from "@/lib/request";
import { getSettings } from "@/lib/settings";
import { shopCurrency, shopMoney } from "@/lib/shop-money";
import { fmtDate, mediaUrl } from "@/lib/util";
import { warrantyText } from "@/lib/variants";

export const metadata = { title: "Checkout" };

const STEPS = ["Cart", "Your details", "Payment", "Done"];

/** The date a number of working days from today. */
function workingDay(days: number) {
  const date = new Date();
  while (days > 0) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() % 6 !== 0) days--;
  }
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

/** Previews a code for the summary. The order checks it again, so nothing here can change what is charged. */
async function checkCoupon(code: string, subtotal: number, email?: string) {
  if (!code) return { coupon: null, problem: null };
  try {
    await limitByIp("coupon-check", 30, 600);
  } catch (e) {
    if (e instanceof RateLimitError) return { coupon: null, problem: e.message };
    throw e;
  }
  const [coupon] = await db.select().from(coupons).where(eq(coupons.code, code));
  const problem = !coupon || (coupon.email && email && coupon.email !== email) ? "That coupon code is not valid." : couponProblem(coupon, subtotal);
  return problem ? { coupon: null, problem } : { coupon, problem: null };
}

const SectionTitle = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <h2 className="flex items-center gap-2 text-base sm:col-span-2">
    <span className="grid size-7 place-items-center rounded-full bg-brand text-sm text-white">{n}</span>{children}
  </h2>
);

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ coupon?: string }> }) {
  const [all, settings, user, money, currency] = await Promise.all([cartDetails(), getSettings(), currentUser(), shopMoney(), shopCurrency()]);
  const lines = all.filter((l) => l.quantity > 0);
  if (lines.length === 0) redirect("/cart");

  const raw = (await searchParams).coupon;
  const code = typeof raw === "string" ? raw.trim().toUpperCase().slice(0, 40) : "";
  const subtotal = totals(lines, settings).subtotal;
  const { coupon, problem } = await checkCoupon(code, subtotal, user?.email);
  const sum = totals(lines, settings, coupon);

  const [saved] = user ? await db.select().from(addresses).where(eq(addresses.userId, user.id)).orderBy(desc(addresses.createdAt)).limit(1) : [];
  const ids = lines.map((l) => l.productId);
  const [vouchers, related, said] = await Promise.all([
    publicVouchers(user?.emailVerifiedAt ? user.email : undefined),
    alsoLiked(lines[0].productId, lines[0].product.categoryId, 30),
    db.select({ id: reviews.id, rating: reviews.rating, body: reviews.body, name: users.name }).from(reviews)
      .innerJoin(users, eq(users.id, reviews.userId))
      .where(and(inArray(reviews.productId, ids), eq(reviews.status, "published"))).orderBy(desc(reviews.createdAt)).limit(4),
  ]);

  const saving = lines.reduce((s, l) => s + Math.max(0, (l.compareCents ?? l.priceCents) - l.priceCents) * l.quantity, 0);
  const toFree = settings.freeShippingCents > 0 ? Math.max(0, settings.freeShippingCents - sum.subtotal) : 0;
  // Cheap extras that can be added without leaving to choose options, closest to the free delivery gap first.
  const extras = related.filter((p) => p.stock > 0 && !p.optionNames.length && !ids.includes(p.id))
    .sort((a, b) => a.priceCents - b.priceCents).slice(0, 10);
  const saleEnds = lines.flatMap((l) => (l.dealEnds ? [new Date(l.dealEnds).getTime()] : [])).sort((a, b) => a - b)[0];
  const arrives = `${workingDay(3)} and ${workingDay(7)}`;
  const converted = currency.code !== BASE.code;
  const charge = storeMoney(sum.total);
  const offers = vouchers.slice(0, 3).map((v) => ({
    code: v.code,
    label: `${v.kind === "percent" ? `${v.value}% off` : v.kind === "amount" ? `${money(v.value)} off` : "Free delivery"}${v.minSpendCents ? ` over ${money(v.minSpendCents)}` : ""}${v.expiresAt ? ` · ends ${fmtDate(v.expiresAt)}` : ""}`,
  }));

  return (
    <div className="grid grid-cols-1 gap-1 pb-16 sm:gap-2 sm:pb-0">
      <ol aria-label="Checkout progress" className="grid grid-cols-4 bg-white py-3 text-center text-[11px] font-semibold sm:text-sm">
        {STEPS.map((step, i) => (
          <li key={step} aria-current={i === 1 ? "step" : undefined} className={`relative grid justify-items-center gap-1 ${i > 1 ? "text-muted" : "text-brand"}`}>
            {i > 0 && <span className={`absolute top-3.5 right-1/2 h-0.5 w-full -translate-x-4 ${i <= 1 ? "bg-brand" : "bg-line"}`} style={{ width: "calc(100% - 2rem)" }} aria-hidden />}
            <span className={`grid size-7 place-items-center rounded-full ${i < 1 ? "bg-brand text-white" : i === 1 ? "border-2 border-brand bg-white" : "bg-neutral-100"}`}>
              {i < 1 ? <Tick className="size-4" aria-hidden /> : i + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-deep px-4 py-3 text-white">
        <div>
          <h1 className="text-xl sm:text-2xl">You&apos;re almost there</h1>
          <p className="text-sm text-red-100">
            {lines.reduce((s, l) => s + l.quantity, 0)} item(s) · arrives between {arrives}
            {saving + sum.discount > 0 && <> · you are saving <b className="text-amber-300">{money(saving + sum.discount)}</b></>}
          </p>
        </div>
        {saleEnds && <div className="flex items-center gap-2 text-xs font-bold text-amber-300">Sale price ends in<Countdown until={saleEnds} /></div>}
      </div>

      {settings.freeShippingCents > 0 && (
        <div className="bg-white px-4 py-2 text-sm">
          <p className="mb-1 flex items-center gap-2 font-semibold">
            <Truck className="size-4 text-brand" aria-hidden />
            {toFree ? <>Add <span className="text-brand">{money(toFree)}</span> more for free delivery</> : <span className="text-green-700">You have free delivery</span>}
          </p>
          <div role="progressbar" aria-label="Progress to free delivery" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 - (toFree / settings.freeShippingCents) * 100)} className="h-2 w-full overflow-hidden rounded-full bg-neutral-200">
            <div className={`h-full ${toFree ? "bg-brand" : "bg-green-600"}`} style={{ width: `${100 - (toFree / settings.freeShippingCents) * 100}%` }} />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-1 sm:gap-2 lg:grid-cols-[1fr_380px]">
        <div className="grid min-w-0 grid-cols-1 content-start gap-1 sm:gap-2">
          <section className="bg-white p-3">
            <div className="mb-2 flex items-center justify-between"><h2 className="text-base">Your items</h2><Link href="/cart" className="link text-xs">Edit cart</Link></div>
            <ul className="grid gap-3">
              {lines.map((l) => {
                const max = Math.min(l.available, MAX_QTY);
                const hidden = (quantity: number) => (
                  <>
                    <input type="hidden" name="productId" value={l.productId} />
                    {l.variantId && <input type="hidden" name="variantId" value={l.variantId} />}
                    <input type="hidden" name="quantity" value={quantity} />
                  </>
                );
                const step = "grid size-8 cursor-pointer place-items-center border border-line disabled:cursor-not-allowed disabled:text-neutral-300";
                return (
                  <li key={l.key} className="flex gap-3 border-b border-line pb-3 last:border-0 last:pb-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={mediaUrl(l.product.images[0])} alt="" className="size-20 shrink-0 object-cover" />
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-semibold">{l.product.name}</p>
                      {l.variantLabel && <p>{l.product.optionNames.join(" / ")}: <b>{l.variantLabel}</b></p>}
                      <p className="flex flex-wrap gap-1 text-[11px] font-semibold">
                        {l.dealLabel && <span className="bg-black px-1.5 text-amber-300 uppercase">{l.dealLabel}</span>}
                        {l.product.warrantyMonths && <span className="bg-neutral-100 px-1.5">{warrantyText(l.product.warrantyMonths)}</span>}
                        {l.available <= 5 && <span className="bg-red-100 px-1.5 text-red-800">Only {l.available} left</span>}
                      </p>
                      <div className="mt-1 flex items-center gap-1">
                        <form action={updateCart}>{hidden(l.quantity - 1)}<button className={step} disabled={l.quantity <= 1} aria-label={`One less ${l.product.name}`}><Minus className="size-4" aria-hidden /></button></form>
                        <b className="w-8 text-center" aria-label="Quantity">{l.quantity}</b>
                        <form action={updateCart}>{hidden(l.quantity + 1)}<button className={step} disabled={l.quantity >= max} aria-label={`One more ${l.product.name}`}><Plus className="size-4" aria-hidden /></button></form>
                        <form action={updateCart}>{hidden(0)}<button className="ml-2 grid size-8 cursor-pointer place-items-center text-muted hover:text-brand" aria-label={`Remove ${l.product.name}`}><Trash2 className="size-4" aria-hidden /></button></form>
                      </div>
                    </div>
                    <p className="text-right">
                      <b className="block text-brand">{money(l.priceCents * l.quantity)}</b>
                      {!!l.compareCents && l.compareCents > l.priceCents && <s className="text-xs text-muted">{money(l.compareCents * l.quantity)}</s>}
                    </p>
                  </li>
                );
              })}
            </ul>
            {all.length > lines.length && <p className="mt-2 text-xs font-semibold text-red-700">Some items are sold out or need new options. <Link href="/cart" className="underline">Review your cart</Link> before paying.</p>}
          </section>

          {extras.length > 0 && (
            <Section title={toFree ? "Add one of these to get closer to free delivery" : "You might also like"} tone="brand">
              <ProductRail items={extras} />
            </Section>
          )}

          {!user && <p className="bg-brand-soft p-3 text-sm">Checking out as a guest — no account needed. <Link href="/login?next=/checkout" className="link">Sign in</Link> to fill your details in and track orders in one place.</p>}

          <ActionForm id="checkout-form" action={checkout} className="grid gap-1 sm:gap-2">
            {coupon && <input type="hidden" name="coupon" value={coupon.code} />}
            <fieldset className="grid gap-3 bg-white p-3 sm:grid-cols-2">
              <SectionTitle n={1}>Who is this for?</SectionTitle>
              <Field label="Email (your receipt goes here)" name="email" type="email" required autoComplete="email" defaultValue={user?.email} className="sm:col-span-2" />
              <Field label="Full name" name="fullName" required autoComplete="name" defaultValue={saved?.fullName ?? user?.name} />
              <Field label="Phone (for the courier)" name="phone" type="tel" required autoComplete="tel" defaultValue={saved?.phone ?? user?.phone ?? ""} />
            </fieldset>
            <fieldset className="grid gap-3 bg-white p-3 sm:grid-cols-2">
              <SectionTitle n={2}>Where should we deliver?</SectionTitle>
              <Field label="Street address" name="line1" required autoComplete="street-address" defaultValue={saved?.line1} className="sm:col-span-2" />
              <Field label="City" name="city" required autoComplete="address-level2" defaultValue={saved?.city} />
              <Field label="State / region" name="region" required autoComplete="address-level1" defaultValue={saved?.region} />
              <Field label="Country" name="country" required autoComplete="country-name" defaultValue={saved?.country} />
              {user && !saved && <Check label="Save this address" name="saveAddress" defaultChecked />}
              <p className="flex items-center gap-2 border border-brand bg-brand-soft p-3 text-sm sm:col-span-2">
                <Truck className="size-6 shrink-0 text-brand" aria-hidden />
                <span className="flex-1"><b className="block">Standard delivery</b>Estimated between {arrives}</span>
                <b>{sum.shipping ? money(sum.shipping) : "Free"}</b>
              </p>
            </fieldset>
            <div className="grid gap-3 bg-white p-3">
              <SectionTitle n={3}>Pay securely</SectionTitle>
              <p className="text-sm text-muted">You pay {settings.storeName}, never the seller directly. Card details are entered on the payment page, and your items are held for 30 minutes while you pay.</p>
              {converted && <p className="bg-amber-50 p-2 text-sm">Prices are shown in {currency.code} as a guide. <b>You will be charged {charge} {BASE.code}.</b> Your bank sets its own exchange rate.</p>}
              <SubmitButton className="btn-primary min-h-14 w-full rounded-none text-base"><Lock className="size-5" aria-hidden />Pay {converted ? `${charge} ${BASE.code}` : money(sum.total)}</SubmitButton>
              <p className="text-center text-xs text-muted">By paying you agree to our <Link href="/terms" className="link">Terms of use</Link> and <Link href="/privacy" className="link">Privacy policy</Link>.</p>
            </div>
          </ActionForm>
        </div>

        <aside className="grid content-start gap-1 sm:gap-2 lg:sticky lg:top-2 lg:self-start">
          <div className="bg-white p-3 text-sm">
            <h2 className="mb-2 text-base">Order summary</h2>
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 [&_dd]:text-right">
              <dt>Items</dt><dd>{money(sum.subtotal + saving)}</dd>
              {saving > 0 && <><dt className="text-green-700">Sale savings</dt><dd className="text-green-700">-{money(saving)}</dd></>}
              {sum.discount > 0 && <><dt className="text-green-700">Voucher {coupon?.code}</dt><dd className="text-green-700">-{money(sum.discount)}</dd></>}
              <dt>Delivery</dt><dd>{sum.shipping ? money(sum.shipping) : "Free"}</dd>
              <dt className="border-t border-line pt-2 text-lg font-black">Total</dt><dd className="border-t border-line pt-2 text-lg font-black text-brand">{money(sum.total)}</dd>
              {converted && <><dt className="text-xs text-muted">Charged as</dt><dd className="text-xs text-muted">{charge} {BASE.code}</dd></>}
            </dl>
            {problem && <p role="alert" className="mt-2 bg-red-50 p-2 text-xs text-red-800">{problem}</p>}
            {coupon && <p role="status" className="mt-2 bg-green-50 p-2 text-xs text-green-800">{coupon.code} applied.{coupon.email && !user ? " Use the email address it was sent to." : ""}</p>}
            <button form="checkout-form" className="btn-primary mt-3 hidden w-full rounded-none lg:inline-flex">Place order and pay</button>
          </div>

          <CouponBox applied={code} offers={offers} />

          <ul className="grid grid-cols-2 gap-0.5 text-center text-[11px] font-semibold">
            {([[ShieldCheck, "Secure payment"], [RotateCcw, "15-day returns"], [BadgeCheck, "Approved sellers"], [Headphones, "Real support"]] as const).map(([Icon, text]) => (
              <li key={text} className="grid justify-items-center gap-1 bg-white p-3"><Icon className="size-6 text-brand" aria-hidden />{text}</li>
            ))}
          </ul>

          {said.length > 0 && (
            <div className="bg-white p-3 text-sm">
              <h2 className="mb-2 text-base">Reviews of your items</h2>
              {said.map((r) => (
                <blockquote key={r.id} className="border-t border-line py-2 first:border-0">
                  <p className="text-amber-500" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}</p>
                  <p>{r.body.slice(0, 160)}</p>
                  <footer className="text-xs text-muted">{r.name.split(" ")[0]} · verified purchase</footer>
                </blockquote>
              ))}
            </div>
          )}

          <div className="bg-white p-3 text-sm">
            <h2 className="mb-1 text-base">Questions before you pay?</h2>
            {([
              ["Do I need an account?", "No. Enter your email and we send the order link there."],
              ["When will it arrive?", `Standard delivery is usually 3 to 7 business days, between ${arrives} if ordered today.`],
              ["Can I return it?", "Signed-in customers can request a return within 15 days of delivery."],
              ["What about warranty?", "Where a seller offers one, it is shown on the item and starts from delivery."],
            ] as const).map(([q, a]) => (
              <details key={q} className="border-t border-line py-2">
                <summary className="cursor-pointer font-semibold">{q}</summary>
                <p className="pt-1 text-muted">{a}</p>
              </details>
            ))}
            <Link href="/help" className="link text-xs">Ask us something else</Link>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-2 border-t border-line bg-white p-1.5 sm:hidden">
        <span className="flex-1 px-2 leading-tight"><span className="block text-[11px] text-muted">Total</span><b className="text-brand">{money(sum.total)}</b></span>
        <button form="checkout-form" className="btn-primary rounded-none"><Lock className="size-4" aria-hidden />Place order</button>
      </div>
    </div>
  );
}
