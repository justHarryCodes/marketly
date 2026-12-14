import { Heart, PackageCheck, ShieldCheck, Ticket } from "lucide-react";
import Link from "next/link";

const perks = [
  [PackageCheck, "Track every order in one place"],
  [Ticket, "Use vouchers at checkout"],
  [Heart, "Save items to your wishlist"],
  [ShieldCheck, "Pay the marketplace, never a stranger"],
] as const;

/** Shared frame for signing in and creating an account. */
export function AuthShell({ tab, next, children }: { tab: "login" | "register"; next?: string; children: React.ReactNode }) {
  const query = next ? `?next=${encodeURIComponent(next)}` : "";
  const tabs = [["login", "Sign in"], ["register", "Create account"]] as const;
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 bg-white md:grid-cols-[1fr_1.2fr]">
      <aside className="bg-gradient-to-br from-deep to-brand p-4 text-white md:p-8">
        <p className="text-lg font-black md:text-2xl">{tab === "login" ? "Welcome back" : "Join in under a minute"}</p>
        <ul className="mt-3 grid grid-cols-2 gap-2 text-xs md:grid-cols-1 md:gap-3 md:text-sm">
          {perks.map(([Icon, text]) => <li key={text} className="flex items-center gap-2"><Icon className="size-5 shrink-0" aria-hidden />{text}</li>)}
        </ul>
      </aside>
      <div className="p-4 md:p-8">
        <nav aria-label="Account" className="mb-4 grid grid-cols-2 border-b border-line text-center text-sm font-bold">
          {tabs.map(([key, label]) => (
            <Link key={key} href={`/${key}${query}`} aria-current={key === tab ? "page" : undefined}
              className={`border-b-2 py-2.5 ${key === tab ? "border-brand text-brand" : "border-transparent text-muted"}`}>{label}</Link>
          ))}
        </nav>
        {children}
        <p className="mt-4 border-t border-line pt-3 text-center text-xs text-muted">
          No account needed to buy: <Link href="/cart" className="link">check out as a guest</Link> or <Link href="/track" className="link">track an order</Link>.
        </p>
      </div>
    </div>
  );
}
