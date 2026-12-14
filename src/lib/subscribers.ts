import "server-only";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { newsletter } from "../db/schema";
import { renderEmail } from "./email-template";
import { env } from "./env";
import { sendMail } from "./mail";
import { getSettings } from "./settings";

/** For people who have just proved they own the address. */
export async function subscribeConfirmed(email: string, source: string) {
  const now = new Date();
  await db.insert(newsletter).values({ email, source, confirmedAt: now })
    .onConflictDoUpdate({ target: newsletter.email, set: { confirmedAt: now, unsubscribedAt: null } });
}

/** For an unproven address (footer form): nothing is sent to it until the link is clicked. */
export async function requestSubscription(email: string, source: string) {
  await db.insert(newsletter).values({ email, source }).onConflictDoNothing();
  const [row] = await db.select().from(newsletter).where(eq(newsletter.email, email));
  if (row.confirmedAt && !row.unsubscribedAt) return;
  const { storeName } = await getSettings();
  const mail = renderEmail({
    store: storeName, heading: "Confirm your subscription",
    paragraphs: ["Press the button to start getting deals and offers. If this was not you, ignore this email."],
    button: { label: "Yes, send me deals", url: `${env.appUrl}/unsubscribe?t=${row.token}&confirm=1` },
  });
  await sendMail(email, `Confirm your subscription - ${storeName}`, mail.text, mail.html);
}

export async function setSubscription(token: string, on: boolean) {
  const now = new Date();
  const changed = await db.update(newsletter)
    .set(on ? { confirmedAt: now, unsubscribedAt: null } : { unsubscribedAt: now })
    .where(eq(newsletter.token, token)).returning({ email: newsletter.email });
  return changed.length > 0;
}

export const unsubscribeEmail = (email: string) =>
  db.update(newsletter).set({ unsubscribedAt: new Date() }).where(eq(newsletter.email, email));
