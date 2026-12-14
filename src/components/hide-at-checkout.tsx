"use client";
import { usePathname } from "next/navigation";

/** Keeps adverts off the pages where someone is paying. */
export function HideAtCheckout({ children }: { children: React.ReactNode }) {
  return /^\/(checkout|pay)(\/|$)/.test(usePathname()) ? null : children;
}
