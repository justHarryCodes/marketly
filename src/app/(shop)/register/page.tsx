import Link from "next/link";
import { register } from "@/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { MoreToShop } from "@/components/more";
import { PasswordField } from "@/components/password-field";
import { Field } from "@/components/ui";

export const metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      <AuthShell tab="register" next={next}>
        <h1 className="sr-only">Create your account</h1>
        <ActionForm action={register} className="grid gap-3">
          <input type="hidden" name="next" value={next ?? ""} />
          <Field label="Your name" name="name" required minLength={2} maxLength={80} autoComplete="name" />
          <Field label="Email" name="email" type="email" required autoComplete="email" autoCapitalize="none" maxLength={254} />
          <PasswordField label="Create a password" isNew />
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="newsletter" className="mt-0.5 size-4 accent-brand" /> Email me deals and sale news (optional)</label>
          <SubmitButton>Create account</SubmitButton>
          <p className="text-xs text-muted">By creating an account you agree to our <Link href="/terms" className="link">Terms of use</Link> and <Link href="/privacy" className="link">Privacy policy</Link>.</p>
          <p className="text-xs text-muted">We ask only for what we need to run your account. Want to sell? <Link href="/sell" className="link">Apply here</Link>.</p>
        </ActionForm>
      </AuthShell>
      <MoreToShop />
    </>
  );
}
