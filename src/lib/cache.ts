import "server-only";
import { randomToken } from "./crypto";
import { kv } from "./redis";

/**
 * Read-through cache in Redis for things many people read and few change. An entry older than
 * its freshness time is still answered at once while one background job rebuilds it, so nobody
 * waits for an expired entry. Every key carries a "generation": changing it (bustCache) retires
 * everything at once after an admin or seller edit. Never put anything personal in here.
 */
const GENERATION = "cache:generation";
const running = new Map<string, Promise<unknown>>();

export async function cached<T>(key: string, freshSeconds: number, load: () => Promise<T>): Promise<T> {
  let full: string;
  try {
    full = `swr:${(await kv().get(GENERATION)) ?? "0"}:${key}`;
    const hit = await kv().get(full);
    if (hit !== null) {
      const { at, value } = JSON.parse(hit) as { at: number; value: T };
      if (Date.now() - at >= freshSeconds * 1000) {
        rebuild(full, freshSeconds, load).catch((e: Error) => console.error("[cache] refresh failed:", e.message));
      }
      return value;
    }
  } catch (e) {
    console.error("[cache] read failed:", (e as Error).message);
    return load();
  }
  return rebuild(full, freshSeconds, load);
}

/** Many requests for the same missing entry share one database load. */
function rebuild<T>(full: string, freshSeconds: number, load: () => Promise<T>): Promise<T> {
  let job = running.get(full) as Promise<T> | undefined;
  if (!job) {
    job = load()
      .then(async (value) => {
        // Kept a while past its freshness time so there is something to answer with.
        const keep = Math.max(freshSeconds * 5, 300);
        if (value !== undefined) await kv().set(full, JSON.stringify({ at: Date.now(), value }), keep).catch(() => {});
        return value;
      })
      .finally(() => running.delete(full));
    running.set(full, job);
  }
  return job;
}

export const bustCache = () => kv().set(GENERATION, randomToken(6), 30 * 86_400).catch(() => {});
