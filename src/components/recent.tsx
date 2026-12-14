"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { parseRecent, RECENT_COOKIE, RECENT_MAX } from "@/lib/recent-shared";

const write = (value: string, maxAge: number) => {
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${RECENT_COOKIE}=${value}; path=/; max-age=${maxAge}; samesite=lax${secure}`;
};

export function TrackView({ productId }: { productId: string }) {
  useEffect(() => {
    const current = document.cookie.split("; ").find((c) => c.startsWith(`${RECENT_COOKIE}=`))?.split("=")[1];
    const ids = [productId, ...parseRecent(current).filter((id) => id !== productId)].slice(0, RECENT_MAX);
    write(ids.join("."), 30 * 86_400);
  }, [productId]);
  return null;
}

export function ClearHistory() {
  const router = useRouter();
  return (
    <button type="button" className="btn-outline btn-sm" onClick={() => { write("", 0); router.refresh(); }}>
      Clear history
    </button>
  );
}
