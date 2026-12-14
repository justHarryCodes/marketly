import { eq } from "drizzle-orm";
import Link from "next/link";
import { deleteMyAccount, setPreference } from "@/actions/growth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead } from "@/components/ui";
import { VerifyEmail } from "@/components/verify-email";
import { db } from "@/db";
import { newsletter } from "@/db/schema";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Privacy and data" };

export default async function PrivacyCentre() {
  const user = await requireUser("/account/privacy");
  const [sub] = await db.select().from(newsletter).where(eq(newsletter.email, user.email));
  const subscribed = !!user.emailVerifiedAt && !!sub?.confirmedAt && !sub.unsubscribedAt;
  return (
    <div className="grid max-w-lg grid-cols-1 gap-1">
      <PageHead title="Privacy and data" sub={user.email} />
      {!user.emailVerifiedAt && <VerifyEmail email={user.email} />}
      <section className="bg-white p-3 text-sm">
        <h2 className="text-base">Promotional emails</h2>
        <p className="mb-2 text-muted">{subscribed ? "You are subscribed." : "You are not subscribed."} Order and security emails are always sent.</p>
        {sub && user.emailVerifiedAt && (
          <ActionForm action={setPreference} className="grid gap-2">
            <input type="hidden" name="token" value={sub.token} />
            <input type="hidden" name="on" value={subscribed ? "no" : "yes"} />
            <SubmitButton className="btn-outline">{subscribed ? "Unsubscribe" : "Subscribe again"}</SubmitButton>
          </ActionForm>
        )}
        {!user.emailVerifiedAt && <p>Confirm your email to manage this here, or use <Link href="/unsubscribe" className="link">the unsubscribe page</Link>.</p>}
        {user.emailVerifiedAt && !sub && <p>You can subscribe with the form at the bottom of any page.</p>}
      </section>
      <section className="bg-white p-3 text-sm">
        <h2 className="text-base">Your data</h2>
        <p className="text-muted">Download a copy of your profile, addresses, orders, reviews and messages.</p>
        <a href="/api/account/export" download className="btn-outline btn-sm mt-2">Download my data</a>
      </section>
      <section className="border border-red-200 bg-white p-3 text-sm">
        <h2 className="text-base text-red-800">Delete my account</h2>
        <p className="mb-2 text-muted">This cannot be undone. Your profile, addresses, wishlist, reviews, messages and subscriptions are removed. Payment records we must keep are stripped of your details. Any unpaid affiliate balance is lost.</p>
        {user.role === "customer" ? (
          <ActionForm action={deleteMyAccount} className="grid gap-2">
            <Field label="Your password" name="current" type="password" required autoComplete="current-password" />
            <Field label="Type DELETE to confirm" name="confirm" required autoComplete="off" />
            <SubmitButton className="btn-danger" confirm="Delete your account permanently?">Delete my account</SubmitButton>
          </ActionForm>
        ) : (
          <p>Seller and staff accounts have records to settle first. <Link href="/help" className="link">Contact support</Link> to close yours.</p>
        )}
      </section>
      <p className="px-2 text-xs text-muted"><Link href="/privacy" className="link">Privacy policy</Link> · <Link href="/terms" className="link">Terms of use</Link></p>
    </div>
  );
}
