"use client";
import { setCurrency } from "@/actions/shop";

export function CurrencySelect({ current, codes }: { current: string; codes: string[] }) {
  return (
    <form action={setCurrency} className="shrink-0">
      <select
        key={current} name="code" defaultValue={current} aria-label="Show prices in"
        onChange={(e) => e.target.form?.requestSubmit()}
        className="cursor-pointer rounded-full border border-white/40 bg-brand px-2 py-1 text-xs font-bold text-white"
      >
        {codes.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </form>
  );
}
