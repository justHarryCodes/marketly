import "server-only";
import { cookies } from "next/headers";
import { productsByIds } from "./catalog";
import { parseRecent, RECENT_COOKIE } from "./recent-shared";

/** Recently viewed products for this browser, newest first. Works for guests. */
export async function recentlyViewed(excludeId?: string, limit = 12) {
  const ids = parseRecent((await cookies()).get(RECENT_COOKIE)?.value).filter((id) => id !== excludeId);
  return productsByIds(ids.slice(0, limit));
}
