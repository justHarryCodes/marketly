import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import { env } from "./env";

export type Mail = { to: string; subject: string; text: string; html?: string; headers?: Record<string, string> };

const from = () => process.env.MAIL_FROM || "Marketly <no-reply@localhost>";
const payload = (m: Mail) => ({ from: from(), to: [m.to], subject: m.subject, text: m.text, html: m.html, headers: m.headers });

async function resend(path: string, body: unknown) {
  const json = JSON.stringify(body);
  // The same key on a retry stops Resend sending the same message twice.
  const key = createHash("sha256").update(json).digest("hex");
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(`https://api.resend.com${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": key },
      body: json,
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return;
    if (res.status !== 429) throw new Error(`Resend responded ${res.status}`);
    await new Promise((done) => setTimeout(done, 1000 * attempt));
  }
  throw new Error("Resend is rate limiting us");
}

/** Up to 100 messages. Resend when configured, otherwise SMTP, otherwise (development only) the terminal. */
export async function deliver(mails: Mail[]): Promise<boolean> {
  if (mails.length === 0) return true;
  try {
    if (process.env.RESEND_API_KEY) {
      await (mails.length === 1 ? resend("/emails", payload(mails[0])) : resend("/emails/batch", mails.map(payload)));
    } else if (process.env.SMTP_URL) {
      const transport = nodemailer.createTransport(process.env.SMTP_URL);
      for (const m of mails) await transport.sendMail({ ...payload(m), to: m.to });
    } else if (!env.isProd) {
      for (const m of mails) console.log(`\n--- email (no provider configured) ---\nTo: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n---\n`);
    } else {
      // Never write bodies to production logs: they can contain sign-in links and codes.
      console.warn(`[mail] no provider set; ${mails.length} message(s) not delivered`);
      return false;
    }
    return true;
  } catch (e) {
    console.error("[mail] delivery failed:", (e as Error).message);
    return false;
  }
}

export const sendMail = (to: string, subject: string, text: string, html?: string) => deliver([{ to, subject, text, html }]);
