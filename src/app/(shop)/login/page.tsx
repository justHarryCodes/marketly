import Link from "next/link";
import { login } from "@/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { MoreToShop } from "@/components/more";
import { PasswordField } from "@/components/password-field";
import { Field } from "@/components/ui";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const { next, reset } = await searchParams;
  return (
    <>
      <AuthShell tab="login" next={next}>
        <h1 className="sr-only">Sign in</h1>
        {reset && <p className="mb-3 bg-green-50 px-3 py-2 text-sm text-green-800">Password updated. Sign in with your new password.</p>}
        <ActionForm action={login} className="grid gap-3">
          <input type="hidden" name="next" value={next ?? ""} />
          <Field label="Email" name="email" type="email" required autoComplete="email" autoCapitalize="none" maxLength={254} />
          <PasswordField label="Password" />
          <Link href="/forgot-password" className="link justify-self-end text-sm">Forgot password?</Link>
          <SubmitButton>Sign in</SubmitButton>
        </ActionForm>
      </AuthShell>
      <MoreToShop />
    </>
  );
}
