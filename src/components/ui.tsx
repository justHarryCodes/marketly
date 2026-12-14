import { Star } from "lucide-react";
import Link from "next/link";
import { label as pretty } from "@/lib/util";

const tones: Record<string, string> = {
  green: "bg-green-100 text-green-800", amber: "bg-amber-100 text-amber-800",
  red: "bg-red-100 text-red-800", violet: "bg-violet-100 text-violet-800", grey: "bg-neutral-100 text-neutral-700",
};
const statusTone: Record<string, keyof typeof tones> = {
  active: "green", approved: "green", verified: "green", paid: "green", completed: "green", delivered: "green", succeeded: "green", published: "green",
  pending: "amber", pending_payment: "amber", requested: "amber", submitted: "amber", required: "amber", open: "amber",
  processing: "violet", shipped: "violet", sending: "violet", contacted: "violet",
  sent: "green", converted: "green", new: "amber",
  rejected: "red", suspended: "red", cancelled: "red", failed: "red", refunded: "red",
};

export const Status = ({ value }: { value: string }) => (
  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${tones[statusTone[value] ?? "grey"]}`}>{pretty(value)}</span>
);

export const PageHead = ({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1>{title}</h1>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
    </div>
    {children}
  </div>
);

export const Empty = ({ title, children }: { title: string; children?: React.ReactNode }) => (
  <div className="card py-12 text-center">
    <h3>{title}</h3>
    {children && <div className="mt-2 text-sm text-muted">{children}</div>}
  </div>
);

export function Stars({ sum, count }: { sum: number; count: number }) {
  if (count === 0) return <span className="text-xs text-muted">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted">
      <Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden />
      {(sum / count).toFixed(1)} ({count})
    </span>
  );
}

export function Table({ head, children, empty }: { head: string[]; children: React.ReactNode; empty?: boolean }) {
  if (empty) return <Empty title="Nothing here yet" />;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pages, params, path }: { page: number; pages: number; params: Record<string, string | undefined>; path: string }) {
  if (pages <= 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "page") q.set(k, v);
    q.set("page", String(p));
    return `${path}?${q}`;
  };
  return (
    <nav aria-label="Pagination" className="mt-8 flex items-center justify-center gap-3 text-sm">
      {page > 1 && <Link className="btn-outline" href={href(page - 1)}>Previous</Link>}
      <span className="text-muted">Page {page} of {pages}</span>
      {page < pages && <Link className="btn-outline" href={href(page + 1)}>Next</Link>}
    </nav>
  );
}

export function Field({ label, name, hint, className = "", ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string; hint?: string }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      <input name={name} className="input" {...props} />
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function TextArea({ label, name, className = "", ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; name: string }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      <textarea name={name} className="input" rows={4} {...props} />
    </label>
  );
}

export function Select({ label, name, children, className = "", ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; name: string }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      <select name={name} className="input" {...props}>{children}</select>
    </label>
  );
}

export const Check = ({ label, name, defaultChecked }: { label: string; name: string; defaultChecked?: boolean }) => (
  <label className="flex items-center gap-2 text-sm">
    <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4 accent-[#c8102e]" />
    {label}
  </label>
);

export const Stat = ({ label, value, hint, href }: { label: string; value: string | number; hint?: string; href?: string }) => {
  const body = (
    <div className="card h-full">
      <p className="text-xs font-semibold text-muted uppercase">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
};
