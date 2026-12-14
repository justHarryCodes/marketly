import "server-only";
import { createHmac, randomInt } from "node:crypto";
import { safeEqual } from "./crypto";
import { renderEmail } from "./email-template";
import { env } from "./env";
import { UserError } from "./fields";
import { sendMail } from "./mail";
import { kv } from "./redis";
import { rateLimit } from "./request";
import { getSettings } from "./settings";

/** Six-digit codes that prove someone can read an inbox. Hashed, ten minutes, a few tries. */
export type CodePurpose = "verify" | "lead" | "deletion";
const REASONS: Record<CodePurpose, string> = {
  verify: "Confirm your email address", lead: "Unlock your voucher", deletion: "Confirm your data deletion request",
};
const key = (purpose: CodePurpose, email: string) => `code:${purpose}:${email}`;
const digest = (purpose: CodePurpose, email: string, code: string) =>
  createHmac("sha256", env.encryptionKey).update(`${purpose}:${email}:${code}`).digest("base64url");

export async function sendCode(purpose: CodePurpose, email: string) {
  await rateLimit("code-send", `${purpose}:${email}`, 3, 600);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await kv().set(key(purpose, email), digest(purpose, email, code), 600);
  const { storeName } = await getSettings();
  const mail = renderEmail({
    store: storeName, heading: REASONS[purpose], code,
    paragraphs: ["Enter this code within 10 minutes. If you did not ask for it, ignore this email."],
  });
  // The code stays out of the subject line, which mail systems tend to log.
  await sendMail(email, `${REASONS[purpose]} - ${storeName}`, mail.text, mail.html);
}

export async function checkCode(purpose: CodePurpose, email: string, code: string) {
  await rateLimit("code-check", `${purpose}:${email}`, 6, 600);
  const stored = await kv().get(key(purpose, email));
  if (!stored || !safeEqual(stored, digest(purpose, email, code))) throw new UserError("That code is not correct or has expired.");
  await kv().del(key(purpose, email));
}
