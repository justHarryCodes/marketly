import { count, eq } from "drizzle-orm";
import { Check } from "lucide-react";
import Link from "next/link";
import { saveAddress } from "@/actions/shop";
import { ActionForm, SubmitButton } from "@/components/forms";
import { VerifyEmail } from "@/components/verify-email";
import { Field } from "@/components/ui";
import { db } from "@/db";
import { addresses } from "@/db/schema";
import { publicVouchers } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { getCategories } from "@/lib/catalog";
import { shopMoney } from "@/lib/shop-money";
import { mediaUrl } from "@/lib/util";

export const metadata = { title: "Welcome", robots: { index: false } };

const STEPS = ["Account", "Delivery", "Start shopping"];

export default async function Welcome({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await requireUser("/welcome");
  const shopping = (await searchParams).step === "shop";
  const current = shopping ? 2 : 1;
  const money = await shopMoney();
  const [[saved], categories, vouchers] = await Promise.all([
    db.select({ n: count() }).from(addresses).where(eq(addresses.userId, user.id)),
    getCategories(),
    publicVouchers(user.emailVerifiedAt ? user.email : undefined),
  ]);
  return (
    <div className="mx-auto grid max-w-2xl grid-cols-1 gap-1">
      <header className="bg-gradient-to-br from-deep to-brand p-5 text-white">
        <h1>Welcome, {user.name.split(" ")[0]}</h1>
        <p className="text-sm text-red-100">Two quick steps and you are set.</p>
      </header>
      <ol className="grid grid-cols-3 bg-white text-center text-xs font-semibold">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === current ? "step" : undefined} className={`flex items-center justify-center gap-1 border-b-4 py-3 ${i <= current ? "border-brand" : "border-line text-muted"}`}>
            {i < current ? <Check className="size-4 text-brand" aria-hidden /> : <span>{i + 1}.</span>}{label}
          </li>
        ))}
      </ol>

      {!user.emailVerifiedAt && <VerifyEmail email={user.email} />}

      {!shopping ? (
        <section className="bg-white p-4">
          <h2>Where should we deliver?</h2>
          <p className="mb-3 text-sm text-muted">Optional. It fills in checkout for you.</p>
          {saved.n > 0 ? (
            <p className="mb-3 bg-green-50 px-3 py-2 text-sm text-green-800">Address saved.</p>
          ) : (
            <ActionForm action={saveAddress} className="grid gap-3 sm:grid-cols-2">
              <Field label="Full name" name="fullName" required autoComplete="name" defaultValue={user.name} />
              <Field label="Phone" name="phone" type="tel" required autoComplete="tel" />
              <Field label="Street address" name="line1" required autoComplete="street-address" className="sm:col-span-2" />
              <Field label="City" name="city" required autoComplete="address-level2" />
              <Field label="State / region" name="region" required autoComplete="address-level1" />
              <Field label="Country" name="country" required autoComplete="country-name" />
              <SubmitButton className="btn-primary sm:col-span-2">Save address</SubmitButton>
            </ActionForm>
          )}
          <Link href="/welcome?step=shop" className={`${saved.n > 0 ? "btn-primary" : "btn-outline"} mt-3 w-full`}>{saved.n > 0 ? "Continue" : "Skip for now"}</Link>
        </section>
      ) : (
        <>
          {vouchers.length > 0 && (
            <section className="bg-brand-soft p-4 text-sm">
              <h2 className="text-base">Your vouchers</h2>
              {vouchers.slice(0, 3).map((v) => (
                <p key={v.id}><code className="font-bold text-brand select-all">{v.code}</code> · {v.kind === "percent" ? `${v.value}% off` : v.kind === "amount" ? `${money(v.value)} off` : "Free delivery"}{v.minSpendCents > 0 && ` over ${money(v.minSpendCents)}`}</p>
              ))}
            </section>
          )}
          <section className="bg-white p-1">
            <h2 className="p-2 text-base">What are you shopping for?</h2>
            <div className="grid grid-cols-4 gap-1">
              {categories.filter((c) => !c.parentId).map((c) => (
                <Link key={c.id} href={`/c/${c.slug}`} className="grid content-start border border-line p-1 text-center text-[11px] leading-tight font-medium">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(c.imageKey)} alt="" className="mb-1 aspect-square w-full object-cover" />
                  {c.name}
                </Link>
              ))}
            </div>
          </section>
          <div className="grid grid-cols-2 gap-1">
            <Link href="/account" className="btn-outline">My account</Link>
            <Link href="/" className="btn-primary">Start shopping</Link>
          </div>
        </>
      )}
    </div>
  );
}
