import { Link2, Share2, Wallet } from "lucide-react";
import Link from "next/link";
import { MoreToShop } from "@/components/more";
import { shopMoney } from "@/lib/shop-money";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Affiliate programme" };

export default async function AffiliateIntro() {
  const money = await shopMoney();
  const s = await getSettings();
  const steps = [
    [Link2, "Apply", "Sign in, confirm your email and tell us where you share."],
    [Share2, "Share products", "Every product page gives you your own link."],
    [Wallet, "Get paid", `Earn up to ${s.affiliateBps / 100}% when an order from your link is delivered. Withdraw from ${money(s.affiliateMinPayoutCents)}.`],
  ] as const;
  return (
    <>
      <section className="mx-auto grid max-w-3xl gap-1">
        <header className="bg-gradient-to-br from-deep to-brand p-6 text-white">
          <h1>Share products. Earn money.</h1>
          <p className="text-sm text-red-100">Free to join. We review every application.</p>
          <Link href="/account/affiliate" className="btn-dark mt-3">Apply now</Link>
        </header>
        <ol className="grid gap-1 sm:grid-cols-3">
          {steps.map(([Icon, title, text]) => (
            <li key={title} className="bg-white p-4"><Icon className="size-6 text-brand" aria-hidden /><h2 className="mt-2 text-base">{title}</h2><p className="text-sm text-muted">{text}</p></li>
          ))}
        </ol>
        <p className="bg-white p-4 text-sm text-muted">Buying through your own link earns nothing, and commission is taken back if an order is refunded. Tell people that your links earn you money. Full rules are in the <Link href="/terms#affiliates" className="link">Terms of use</Link>.</p>
      </section>
      <MoreToShop />
    </>
  );
}
