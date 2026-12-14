import { resendVerification, verifyEmail } from "@/actions/growth";
import { ActionForm, SubmitButton } from "./forms";

export function VerifyEmail({ email }: { email: string }) {
  return (
    <section className="border-l-4 border-brand bg-white p-4 text-sm">
      <h2 className="text-base">Confirm your email</h2>
      <p className="mb-2 text-muted">Enter the 6-digit code we sent to {email}.</p>
      <ActionForm action={verifyEmail} className="flex flex-wrap gap-2">
        <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required aria-label="6-digit code" className="input w-36 tracking-widest" />
        <SubmitButton>Confirm</SubmitButton>
      </ActionForm>
      <ActionForm action={resendVerification} className="mt-2 grid gap-1">
        <button type="submit" className="link w-fit cursor-pointer text-xs">Send a new code</button>
      </ActionForm>
    </section>
  );
}
