import Link from "next/link";
import { subscribe } from "@/actions/shop";
import { getSettings } from "@/lib/settings";
import { ActionForm, SubmitButton } from "./forms";
import { Logo } from "./header";

export async function Footer() {
  const s = await getSettings();
  return (
    <footer className="mt-6 bg-ink pb-24 text-neutral-300 sm:pb-8">
      <div className="wrap grid gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div className="text-white"><Logo name={s.storeName} /><p className="mt-3 text-sm text-neutral-400">{s.tagline}</p></div>
        <nav aria-label="Shop" className="grid content-start gap-2 text-sm">
          <h3 className="text-white">Shop</h3>
          <Link href="/categories">All categories</Link><Link href="/deals">Deals</Link><Link href="/recently-viewed">Recently viewed</Link><Link href="/track">Track an order</Link>
        </nav>
        <nav aria-label="Company" className="grid content-start gap-2 text-sm">
          <h3 className="text-white">Company</h3>
          <Link href="/sell">Become a seller</Link><Link href="/affiliate">Affiliate programme</Link><Link href="/save">Pay less</Link><Link href="/help">Help and contact</Link><Link href="/help#returns">Returns</Link>
        </nav>
        <div>
          <h3 className="text-white">Deals in your inbox</h3>
          <ActionForm action={subscribe} className="mt-3 grid gap-2">
            <input name="email" type="email" required placeholder="Email address" aria-label="Email address" className="input text-ink" />
            <SubmitButton>Subscribe</SubmitButton>
            <p className="col-span-full text-xs text-neutral-500">Unsubscribe any time. <Link href="/privacy" className="underline">Privacy</Link></p>
          </ActionForm>
        </div>
      </div>
      <nav aria-label="Legal" className="wrap mb-3 flex flex-wrap gap-x-4 gap-y-1 px-4 text-xs">
        <Link href="/terms">Terms of use</Link><Link href="/privacy">Privacy policy</Link><Link href="/data-deletion">Delete your data</Link><Link href="/unsubscribe">Unsubscribe</Link>
      </nav>
      <p className="wrap border-t border-white/10 px-4 pt-5 text-xs text-neutral-500">© {new Date().getFullYear()} {s.storeName}. All payments are processed securely by the marketplace.</p>
    </footer>
  );
}
