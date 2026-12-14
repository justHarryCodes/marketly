// Central, validated access to configuration. Fails closed in production.
const isProd = process.env.NODE_ENV === "production";
const isBuild = process.env.NEXT_PHASE === "phase-production-build";

function read(name: string, devFallback?: string): string {
  const value = process.env[name];
  if (value) return value;
  if ((!isProd || isBuild) && devFallback !== undefined) return devFallback;
  throw new Error(`Missing required environment variable ${name}`);
}

export const env = {
  isProd,
  get appUrl() { return read("APP_URL", "http://localhost:30002").replace(/\/$/, ""); },
  get databaseUrl() { return read("DATABASE_URL", "postgres://marketly:marketly@127.0.0.1:5433/marketly"); },
  get redisUrl() {
    const url = process.env.REDIS_URL;
    if (!url && isProd && !isBuild) throw new Error("REDIS_URL is required in production");
    return url;
  },
  /** 32 random bytes, hex. Encrypts 2FA secrets, payout details and ID documents. */
  get encryptionKey() {
    const hex = read("ENCRYPTION_KEY", "0".repeat(63) + "1");
    if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("ENCRYPTION_KEY must be 64 hex characters");
    if (isProd && !isBuild && /^0+1?$/.test(hex)) throw new Error("ENCRYPTION_KEY is a placeholder");
    return Buffer.from(hex, "hex");
  },
  /** "paystack", or "test" (simulated payments, no money moves). */
  get paymentProvider(): "paystack" | "test" {
    const p = read("PAYMENT_PROVIDER", "test");
    if (p !== "paystack" && p !== "test") throw new Error("PAYMENT_PROVIDER must be paystack or test");
    if (p === "test" && isProd && !isBuild && process.env.ALLOW_TEST_PAYMENTS !== "true") {
      throw new Error("Test payments are disabled in production. Set PAYMENT_PROVIDER=paystack.");
    }
    return p;
  },
  /** Number of trusted reverse proxies in front of the app; used to read the client IP. */
  get trustedProxyHops() { return Number(process.env.TRUSTED_PROXY_HOPS ?? "1"); },
};
