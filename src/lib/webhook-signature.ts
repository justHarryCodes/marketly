import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";

/** Resend signs webhooks the Svix way: HMAC-SHA256 over "id.timestamp.body" with the whsec_ secret. */
export function validSvixSignature(secret: string, id: string, timestamp: string, body: string, header: string, now = Date.now()) {
  const age = Math.abs(now / 1000 - Number(timestamp));
  if (!id || !Number.isFinite(age) || age > 300) return false; // stops old requests being replayed
  const expected = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64"))
    .update(`${id}.${timestamp}.${body}`).digest("base64");
  return header.split(" ").some((part) => part.startsWith("v1,") && safeEqual(part.slice(3), expected));
}
