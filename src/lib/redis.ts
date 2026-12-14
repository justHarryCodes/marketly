import "server-only";
import Redis from "ioredis";
import { env } from "./env";

/** The few operations we need. Redis in production; in-memory only for local development. */
export interface KV {
  incrWindow(key: string, windowSeconds: number): Promise<{ count: number; ttl: number }>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  ping(): Promise<boolean>;
}

function redisKV(url: string): KV {
  const client = new Redis(url, { maxRetriesPerRequest: 2, enableReadyCheck: true });
  client.on("error", (e) => console.error("[redis]", e.message));
  // Atomic increment + expiry so a crash can never leave a counter without a TTL.
  const script = `local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {c, redis.call('TTL', KEYS[1])}`;
  return {
    async incrWindow(key, windowSeconds) {
      const [count, ttl] = (await client.eval(script, 1, key, windowSeconds)) as [number, number];
      return { count, ttl };
    },
    get: (key) => client.get(key),
    async set(key, value, ttl) { await client.set(key, value, "EX", ttl); },
    async del(key) { await client.del(key); },
    async ping() { return (await client.ping()) === "PONG"; },
  };
}

function memoryKV(): KV {
  const store = new Map<string, { value: string; expires: number }>();
  const live = (key: string) => {
    const hit = store.get(key);
    if (hit && hit.expires > Date.now()) return hit;
    store.delete(key);
    return undefined;
  };
  return {
    async incrWindow(key, windowSeconds) {
      const hit = live(key) ?? { value: "0", expires: Date.now() + windowSeconds * 1000 };
      hit.value = String(Number(hit.value) + 1);
      store.set(key, hit);
      return { count: Number(hit.value), ttl: Math.ceil((hit.expires - Date.now()) / 1000) };
    },
    async get(key) { return live(key)?.value ?? null; },
    async set(key, value, ttl) { store.set(key, { value, expires: Date.now() + ttl * 1000 }); },
    async del(key) { store.delete(key); },
    async ping() { return true; },
  };
}

const globalForKV = globalThis as unknown as { kv?: KV };

export function kv(): KV {
  if (!globalForKV.kv) {
    const url = env.redisUrl;
    globalForKV.kv = url ? redisKV(url) : memoryKV();
  }
  return globalForKV.kv;
}
