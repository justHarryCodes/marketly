import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { logout, verifySecondFactor } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead } from "@/components/ui";
import { db } from "@/db";
import { users } from "@/db/schema";
import { decrypt, encrypt, newTotpSecret } from "@/lib/crypto";
import { getSession } from "@/lib/session";

export const metadata = { title: "Two-factor authentication", robots: { index: false } };

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ next?: string; confirm?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { next, confirm } = await searchParams;
  const { user } = s;

  let setup: { secret: string; qr: string } | null = null;
  if (!user.totpEnabled) {
    let stored = user.totpSecret;
    if (!stored) {
      // Only ever fills an empty secret, so an enrolled account can never be overwritten here.
      await db.update(users).set({ totpSecret: encrypt(newTotpSecret()) }).where(and(eq(users.id, user.id), isNull(users.totpSecret)));
      [{ stored }] = await db.select({ stored: users.totpSecret }).from(users).where(eq(users.id, user.id));
    }
    const secret = decrypt(stored!);
    const uri = `otpauth://totp/Marketly:${encodeURIComponent(user.email)}?secret=${secret}&issuer=Marketly`;
    setup = { secret, qr: await QRCode.toDataURL(uri, { margin: 1, width: 200 }) };
  }

  return (
    <div className="mx-auto max-w-sm">
      <PageHead title={setup ? "Set up two-factor" : confirm ? "Confirm it's you" : "Enter your code"} sub={setup ? "Scan with Google Authenticator, Authy or similar, then enter the code." : confirm ? "Enter a new code to unlock changes. Then repeat what you were doing." : "Open your authenticator app."} />
      <div className="card grid gap-3">
        {setup && (
          <div className="grid justify-items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="Authenticator QR code" width={200} height={200} />
            <p className="text-center text-xs text-muted">Or enter this key: <code className="font-mono break-all select-all">{setup.secret}</code></p>
          </div>
        )}
        <ActionForm action={verifySecondFactor}>
          <input type="hidden" name="next" value={next ?? ""} />
          <Field label="6-digit code" name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required autoComplete="one-time-code" autoFocus />
          <SubmitButton>Verify</SubmitButton>
        </ActionForm>
        <form action={logout}><button className="link cursor-pointer text-sm">Cancel and sign out</button></form>
      </div>
    </div>
  );
}
