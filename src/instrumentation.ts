// Fail at boot, not mid-checkout, when production configuration is unsafe.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { env } = await import("./lib/env");
  void [env.appUrl, env.databaseUrl, env.redisUrl, env.encryptionKey, env.paymentProvider];
  if (env.paymentProvider === "paystack" && !process.env.PAYSTACK_SECRET_KEY) throw new Error("PAYSTACK_SECRET_KEY is required");
}
