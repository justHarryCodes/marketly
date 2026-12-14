import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";
import { env } from "./env";

/** Unguessable capability that lets a guest open their own order. */
export const orderKey = (orderId: string) =>
  createHmac("sha256", env.encryptionKey).update(`order:${orderId}`).digest("base64url");

export const validOrderKey = (orderId: string, key: string | undefined) => !!key && safeEqual(orderKey(orderId), key);
