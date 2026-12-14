import { Zap } from "lucide-react";

/** The Black Friday tag: black with a gold flash. */
export function DealTag({ label, className = "" }: { label: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-0.5 bg-black px-1.5 py-0.5 text-[10px] font-black tracking-wider text-amber-300 uppercase ${className}`}>
      <Zap className="size-3 fill-amber-300" aria-hidden />{label}
    </span>
  );
}
