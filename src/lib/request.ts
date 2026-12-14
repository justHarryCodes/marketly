import "server-only";
import { headers } from "next/headers";
import { env } from "./env";
import { kv } from "./redis";

export async function clientIp() {
  const hops = env.trustedProxyHops;
  if (hops < 1) return "direct";
  const chain = ((await headers()).get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  // Read from the right: entries to the left can be forged by the client.
  return chain[chain.length - hops] ?? chain[0] ?? "unknown";
}

export class RateLimitError extends Error {
  constructor(public retryAfter: number) {
    super(`Too many attempts. Try again in ${Math.max(1, Math.ceil(retryAfter / 60))} minute(s).`);
  }
}

export async function rateLimit(name: string, id: string, limit: number, windowSeconds: number) {
  const { count, ttl } = await kv().incrWindow(`rl:${name}:${id}`, windowSeconds);
  if (count > limit) throw new RateLimitError(ttl);
}

export const limitByIp = async (name: string, limit: number, windowSeconds: number) =>
  rateLimit(name, await clientIp(), limit, windowSeconds);
