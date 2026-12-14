"use client";
import { useRef, useState } from "react";
import { addToCart } from "@/actions/shop";
import { SubmitButton } from "./forms";

// Prices arrive already formatted in the shopper's currency; the server decides what is charged.
export type Price = { price: string; compare: string | null; save: string | null; off: number };
export type Choice = Price & { id: string; values: string[]; stock: number };

const SWATCHES: Record<string, string> = {
  black: "#111", white: "#fff", red: "#c8102e", blue: "#1d4ed8", navy: "#1e2a5a", green: "#15803d", yellow: "#facc15",
  orange: "#ea580c", brown: "#7c4a21", rust: "#a8481f", beige: "#d9c7a7", cream: "#f3ead3", grey: "#8b8b8b", gray: "#8b8b8b",
  silver: "#c8ccd0", gold: "#c9a227", pink: "#ec4899", purple: "#7e22ce", clear: "#e8f1f8", teal: "#0f766e", emerald: "#0f6b52",
};
const swatch = (value: string) => SWATCHES[value.toLowerCase().split(" ").pop()!];

export function BuyBox({ productId, base, names, choices, stock, ask = false, children }: {
  productId: string; base: Price; names: string[]; choices: Choice[]; stock: number; ask?: boolean; children: React.ReactNode;
}) {
  const options = names.map((_, i) => [...new Set(choices.map((c) => c.values[i]))]);
  // An option with a single value is chosen already; otherwise the shopper has to pick.
  const [picked, setPicked] = useState<(string | undefined)[]>(() => options.map((o) => (o.length === 1 ? o[0] : undefined)));
  const [asked, setAsked] = useState(ask);
  const picker = useRef<HTMLDivElement>(null);

  const chosen = names.length ? choices.find((c) => c.values.every((v, i) => picked[i] === v)) : undefined;
  const shown = chosen ?? base;
  const available = chosen ? chosen.stock : stock;
  const missing = names.filter((_, i) => !picked[i]);
  const ready = !names.length || !!chosen;

  const check = (e: React.MouseEvent) => {
    if (ready) return;
    e.preventDefault();
    setAsked(true);
    picker.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <>
      <div className="bg-brand px-3 py-2 text-white">
        <p className="flex flex-wrap items-baseline gap-2" aria-live="polite">
          <b className="text-3xl">{shown.price}</b>
          {shown.off > 0 && <><s className="text-sm text-red-100">{shown.compare}</s><span className="bg-white px-1.5 text-xs font-bold text-brand">-{shown.off}%</span></>}
        </p>
        {shown.save && <p className="text-xs text-red-100">You save {shown.save}</p>}
      </div>

      <div className="grid grid-cols-1 gap-2 bg-white p-3">
        {children}

        {names.length > 0 && (
          <div ref={picker} className={`grid gap-2 ${asked && !ready ? "outline-2 outline-offset-4 outline-brand" : ""}`}>
            {names.map((name, i) => (
              <div key={name}>
                <p className="mb-1 text-sm"><b>{name}:</b> <span className="text-muted">{picked[i] ?? "choose one"}</span></p>
                <div className="flex flex-wrap gap-1" role="group" aria-label={name}>
                  {options[i].map((value) => {
                    // Unavailable together with what is already picked in the other option.
                    const out = !choices.some((c) => c.values[i] === value && c.stock > 0 && c.values.every((v, n) => n === i || !picked[n] || picked[n] === v));
                    const dot = /colou?r/i.test(name) ? swatch(value) : undefined;
                    const on = picked[i] === value;
                    return (
                      <button
                        key={value} type="button" disabled={out} aria-pressed={on}
                        onClick={() => setPicked(picked.map((v, n) => (n === i ? (on ? undefined : value) : v)))}
                        className={`flex min-h-10 min-w-11 cursor-pointer items-center justify-center gap-1.5 border px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:text-neutral-400 disabled:line-through ${on ? "border-brand bg-brand-soft text-brand" : "border-line bg-white"}`}
                      >
                        {dot && <span className="size-4 rounded-full border border-neutral-300" style={{ background: dot }} />}
                        {value}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {asked && !ready && <p role="alert" className="text-sm font-semibold text-brand">Choose your {missing.join(" and ").toLowerCase() || "option"} first.</p>}
          </div>
        )}
        {chosen && chosen.stock <= 5 && <p className="text-xs font-semibold text-red-700">{chosen.stock === 0 ? "This choice is sold out" : `Only ${chosen.stock} left in this choice`}</p>}

        {stock > 0 && (
          <form id="buy" action={addToCart} className="flex flex-wrap gap-1">
            <input type="hidden" name="productId" value={productId} />
            {chosen && <input type="hidden" name="variantId" value={chosen.id} />}
            <input type="number" name="quantity" min={1} max={Math.max(1, Math.min(available, 20))} defaultValue={1} aria-label="Quantity" className="input w-20 rounded-none" />
            <span className="contents" onClickCapture={check}>
              <SubmitButton className="btn-dark flex-1 rounded-none">Add to cart</SubmitButton>
              <SubmitButton name="buy" value="1" className="btn-primary flex-1 rounded-none">Buy now</SubmitButton>
            </span>
          </form>
        )}
      </div>

      {stock > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-1 border-t border-line bg-white p-1.5 sm:hidden">
          <b className="flex-1 px-2 text-brand">{shown.price}</b>
          <button form="buy" onClick={check} className="btn-dark btn-sm rounded-none">Add to cart</button>
          <button form="buy" name="buy" value="1" onClick={check} className="btn-primary btn-sm rounded-none">Buy now</button>
        </div>
      )}
    </>
  );
}
