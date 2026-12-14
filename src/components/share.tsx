"use client";
import { Copy, Share2 } from "lucide-react";
import { useState } from "react";

export function ShareLinks({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  const targets = [
    ["WhatsApp", `https://wa.me/?text=${t}%20${u}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ["X", `https://twitter.com/intent/tweet?text=${t}&url=${u}`],
  ];
  return (
    <div className="flex flex-wrap gap-1">
      <button type="button" className="btn-dark btn-sm" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopied(true); } catch { window.prompt("Copy this link", url); }
      }}><Copy className="size-4" aria-hidden /> {copied ? "Copied" : "Copy link"}</button>
      <button type="button" className="btn-outline btn-sm" onClick={() => { void navigator.share?.({ url, title: text }).catch(() => {}); }} aria-label="Share with another app"><Share2 className="size-4" aria-hidden /></button>
      {targets.map(([name, href]) => <a key={name} href={href} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">{name}</a>)}
    </div>
  );
}
