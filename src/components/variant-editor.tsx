"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

type Row = { first: string; second: string; extra: string; stock: string };
const blank = (): Row => ({ first: "", second: "", extra: "", stock: "1" });

/** Colour, size, storage and the like. The table is posted as one JSON field and checked on the server. */
export function VariantEditor({ names, variants, max }: {
  names: string[];
  variants: { values: string[]; extraCents: number; stock: number }[];
  max: number;
}) {
  const [first, setFirst] = useState(names[0] ?? "");
  const [second, setSecond] = useState(names[1] ?? "");
  const [rows, setRows] = useState<Row[]>(() => variants.map((v) => ({
    first: v.values[0] ?? "", second: v.values[1] ?? "", extra: v.extraCents ? (v.extraCents / 100).toFixed(2) : "", stock: String(v.stock),
  })));

  const two = !!second.trim();
  const filled = rows.filter((r) => r.first.trim() || r.second.trim());
  const value = JSON.stringify({
    names: [first, second].map((n) => n.trim()).filter(Boolean),
    rows: filled.map((r) => ({ values: (two ? [r.first, r.second] : [r.first]).map((v) => v.trim()), extra: r.extra, stock: r.stock || "0" })),
  });
  const change = (i: number, patch: Partial<Row>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));

  return (
    <fieldset className="grid gap-2 rounded-xl border border-line p-3 sm:col-span-2">
      <legend className="px-1 text-sm font-semibold">Options such as colour or size (only if the product has them)</legend>
      <input type="hidden" name="variants" value={value} />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="field"><span>First option</span><input className="input" list="option-names" value={first} maxLength={30} placeholder="Colour" onChange={(e) => setFirst(e.target.value)} /></label>
        <label className="field"><span>Second option (optional)</span><input className="input" list="option-names" value={second} maxLength={30} placeholder="Size" onChange={(e) => setSecond(e.target.value)} /></label>
        <datalist id="option-names">{["Colour", "Size", "Storage", "Material", "Style", "Capacity"].map((n) => <option key={n} value={n} />)}</datalist>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input className="input min-w-28 flex-1" aria-label={`Choice ${i + 1}: ${first || "first option"}`} placeholder={first || "Black"} value={r.first} maxLength={40} onChange={(e) => change(i, { first: e.target.value })} />
          {two && <input className="input min-w-24 flex-1" aria-label={`Choice ${i + 1}: ${second}`} placeholder={second} value={r.second} maxLength={40} onChange={(e) => change(i, { second: e.target.value })} />}
          <input className="input w-28" aria-label={`Choice ${i + 1}: extra price`} placeholder="Extra price" inputMode="decimal" value={r.extra} onChange={(e) => change(i, { extra: e.target.value })} />
          <input className="input w-24" aria-label={`Choice ${i + 1}: stock`} type="number" min={0} placeholder="Stock" value={r.stock} onChange={(e) => change(i, { stock: e.target.value })} />
          <button type="button" className="grid size-10 cursor-pointer place-items-center text-red-700" aria-label={`Remove choice ${i + 1}`} onClick={() => setRows(rows.filter((_, n) => n !== i))}><Trash2 className="size-4" aria-hidden /></button>
        </div>
      ))}
      {rows.length < max && <button type="button" className="btn-outline btn-sm justify-self-start" onClick={() => setRows([...rows, blank()])}><Plus className="size-4" aria-hidden />Add a choice</button>}
      <p className="hint">One row for each combination you sell. Extra price is added on top of the main price. When there are choices, total stock is the sum of their stock and the Stock box above is ignored.</p>
    </fieldset>
  );
}
