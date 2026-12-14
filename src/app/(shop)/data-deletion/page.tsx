import Link from "next/link";
import { confirmDeletion, deletionCode } from "@/actions/growth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, TextArea } from "@/components/ui";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Delete your data" };

export default async function DataDeletion({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const [{ done }, s] = await Promise.all([searchParams, getSettings()]);
  return (
    <div className="mx-auto grid max-w-xl gap-1">
      {done && <p role="status" className="bg-green-50 p-3 text-sm text-green-800">Your account and personal data have been deleted.</p>}
      <section className="bg-white p-4 text-sm">
        <h1>Delete your data</h1>
        <p className="mt-2">You can ask us to delete your personal data at any time.</p>
        <h2 className="mt-3 text-base">If you have an account</h2>
        <p>Delete it yourself, immediately, in <Link href="/account/privacy" className="link">Privacy and data</Link>.</p>
        <h2 className="mt-3 text-base">What is deleted</h2>
        <p>Profile, addresses, wishlist, reviews, support messages, quiz answers and email subscriptions. Order and payment records the law requires are kept without your name, email, phone or street address.</p>
        <p className="mt-2">Questions: <a href={`mailto:${s.supportEmail}`} className="link">{s.supportEmail}</a></p>
      </section>
      <section className="bg-white p-4">
        <h2 className="text-base">No account? Request deletion</h2>
        <p className="mb-3 text-sm text-muted">First we check the email address is yours.</p>
        <ActionForm action={deletionCode} className="grid gap-2">
          <Field label="1. Your email" name="email" type="email" required autoComplete="email" />
          <SubmitButton className="btn-outline">Email me a code</SubmitButton>
        </ActionForm>
        <ActionForm action={confirmDeletion} className="mt-4 grid gap-2 border-t border-line pt-3">
          <Field label="2. Same email" name="email" type="email" required autoComplete="email" />
          <Field label="6-digit code" name="code" required inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" />
          <TextArea label="Anything we should know (optional)" name="details" maxLength={1000} rows={2} />
          <SubmitButton>Request deletion</SubmitButton>
        </ActionForm>
      </section>
    </div>
  );
}
