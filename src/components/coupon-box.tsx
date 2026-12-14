"use client";
import { Ticket } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** Applies a voucher by reloading the page's prices; what is typed in the address form stays put. */
export function CouponBox({ applied, offers }: { applied: string; offers: { code: string; label: string }[] }) {
  const router = useRouter();
  const [code, setCode] = useState(applied);
  const [pending, start] = useTransition();
  const apply = (next: string) => {
    setCode(next);
    start(() => router.replace(next ? `/checkout?coupon=${encodeURIComponent(next)}` : "/checkout", { scroll: false }));
  };
  return (
    <div className="bg-white p-3">
      <h2 className="mb-2 flex items-center gap-1.5 text-sm"><Ticket className="size-4 text-brand" aria-hidden />Voucher or coupon</h2>
      <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); apply(code.trim().toUpperCase()); }}>
        <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={40} aria-label="Coupon code" placeholder="Enter code" className="input min-w-0 flex-1 rounded-none uppercase" />
        <button className="btn-dark rounded-none" disabled={pending}>{pending ? "Checking…" : "Apply"}</button>
      </form>
      {offers.length > 0 && (
        <ul className="mt-2 grid gap-1">
          {offers.map((o) => (
            <li key={o.code} className="flex items-center justify-between gap-2 border border-dashed border-brand bg-brand-soft px-2 py-1.5 text-xs">
              <span><b className="block text-brand">{o.code}</b>{o.label}</span>
              <button type="button" onClick={() => apply(o.code === applied ? "" : o.code)} className="shrink-0 cursor-pointer font-bold text-brand underline">
                {o.code === applied ? "Remove" : "Use it"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
