"use client";
import {
  ChevronDown, Clock, Heart, HelpCircle, Inbox, LogOut, MapPin, Menu, Package, PiggyBank, Share2, ShieldCheck, Star, Store, Tag, Ticket, Truck, User, X,
} from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { logout } from "@/actions/auth";

type Category = { id: string; name: string; slug: string; children: Category[] };
type Ad = { id: string; title: string; cta: string; image: string | null };
type Props = { name?: string; categories: Category[]; inbox: number; reviews: number; ad?: Ad; sale?: string };

/** Slide-out menu for small screens. A native dialog gives focus trapping and Escape to close. */
export function MobileMenu({ name, categories, inbox, reviews, ad, sale }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => ref.current?.close();
  // Guests are sent to sign in, then on to the page they picked.
  const account = (path: string) => (name ? path : `/login?next=${encodeURIComponent(path)}`);
  const mine = [
    ["/account/orders", "My orders", Package, 0],
    ["/account/inbox", "Inbox", Inbox, inbox],
    ["/account/reviews", "Pending reviews", Star, reviews],
    ["/account/vouchers", "Vouchers", Ticket, 0],
    ["/account/wishlist", "Wishlist", Heart, 0],
    ["/account/profile", "Profile", User, 0],
    ["/account/addresses", "Addresses", MapPin, 0],
    ["/account/affiliate", "Affiliate earnings", Share2, 0],
    ["/account/privacy", "Privacy and data", ShieldCheck, 0],
  ] as const;
  const more = [
    ["/deals", "Deals", Tag], ["/recently-viewed", "Recently viewed", Clock], ["/track", "Track an order", Truck],
    ["/help", "Help", HelpCircle], ["/sell", "Sell with us", Store], ["/save", "Pay less", PiggyBank],
  ] as const;
  const row = "flex min-h-11 items-center gap-3 border-b border-line px-4 text-sm";
  const heading = "bg-neutral-100 px-4 py-1.5 text-xs font-bold tracking-wide text-muted uppercase";

  return (
    <>
      <button type="button" className="-ml-1 grid size-10 cursor-pointer place-items-center md:hidden" aria-label={inbox + reviews > 0 ? "Open menu, you have updates" : "Open menu"} aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>
        <span className="relative">
          <Menu className="size-7" aria-hidden />
          {inbox + reviews > 0 && <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border border-brand bg-white" />}
        </span>
      </button>
      <dialog
        ref={ref}
        aria-label="Menu"
        className="m-0 h-dvh max-h-none w-[85%] max-w-sm overflow-y-auto overscroll-contain bg-white p-0 text-ink backdrop:bg-black/50"
        // Close on a tap outside the panel or on any link inside it.
        onClick={(e) => { if (e.target === ref.current || (e.target as HTMLElement).closest("a")) close(); }}
      >
        <div className="min-h-full pb-6">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-brand px-4 py-3 text-white">
            {name ? <b className="truncate">Hi, {name}</b> : <Link href="/login" className="font-bold underline">Sign in or register</Link>}
            <button type="button" onClick={close} aria-label="Close menu" className="grid size-9 cursor-pointer place-items-center"><X className="size-6" aria-hidden /></button>
          </div>

          {ad && (
            <a href={`/api/ads/${ad.id}`} rel="sponsored" className="flex items-center gap-3 bg-brand-soft p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {ad.image && <img src={ad.image} alt="" className="size-14 shrink-0 object-cover" />}
              <span className="min-w-0 text-sm"><b className="block">{ad.title}</b><span className="text-xs font-bold text-brand">{ad.cta} → <span className="text-muted">· Ad</span></span></span>
            </a>
          )}

          {sale && <Link href="/black-friday" className="flex min-h-12 items-center justify-between bg-black px-4 font-black tracking-wide text-amber-300 uppercase">{sale} deals<span aria-hidden>→</span></Link>}

          <p className={heading}>My account</p>
          {mine.map(([href, label, Icon, count]) => (
            <Link key={href} href={account(href)} className={row}>
              <Icon className="size-5 text-brand" aria-hidden />
              <span className="flex-1">{label}</span>
              {count > 0 && <span className="rounded-full bg-brand px-2 text-xs font-bold text-white">{count}</span>}
            </Link>
          ))}

          <p className={heading}>Categories</p>
          {categories.map((c) =>
            c.children.length ? (
              <details key={c.id} className="group border-b border-line">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  {c.name}<ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="grid bg-neutral-50 pb-1 pl-4">
                  <Link href={`/c/${c.slug}`} className="flex min-h-10 items-center px-4 text-sm font-semibold text-brand">All {c.name}</Link>
                  {c.children.map((s) => (
                    <div key={s.id} className="grid">
                      <Link href={`/c/${s.slug}`} className="flex min-h-10 items-center px-4 text-sm">{s.name}</Link>
                      {s.children.map((g) => <Link key={g.id} href={`/c/${g.slug}`} className="flex min-h-9 items-center pl-8 text-sm text-muted">{g.name}</Link>)}
                    </div>
                  ))}
                </div>
              </details>
            ) : (
              <Link key={c.id} href={`/c/${c.slug}`} className={`${row} font-medium`}>{c.name}</Link>
            ),
          )}

          <p className={heading}>More</p>
          {more.map(([href, label, Icon]) => (
            <Link key={href} href={href} className={row}><Icon className="size-5 text-brand" aria-hidden />{label}</Link>
          ))}
          {name && (
            <form action={logout}>
              <button className={`${row} w-full cursor-pointer font-semibold text-brand`}><LogOut className="size-5" aria-hidden />Sign out</button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
