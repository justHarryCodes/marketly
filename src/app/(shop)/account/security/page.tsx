import Link from "next/link";
import { changePassword, disableSecondFactor } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, Status } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Security" };

export default async function SecurityPage() {
  const user = await requireUser("/account/security");
  return (
    <div className="grid max-w-lg gap-4">
      <PageHead title="Security" />
      <ActionForm action={changePassword} className="card grid gap-3">
        <h2>Change password</h2>
        <Field label="Current password" name="current" type="password" required autoComplete="current-password" />
        <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" />
        <SubmitButton>Update password</SubmitButton>
      </ActionForm>
      <div className="card grid gap-3">
        <h2>Two-factor authentication <Status value={user.totpEnabled ? "active" : "off"} /></h2>
        {user.totpEnabled ? (
          <ActionForm action={disableSecondFactor}>
            <Field label="Password" name="current" type="password" required />
            <SubmitButton className="btn-danger">Turn off</SubmitButton>
          </ActionForm>
        ) : (
          <><p className="text-sm text-muted">Add a code from your phone when signing in. Recommended for sellers.</p><Link href="/two-factor?next=/account/security" prefetch={false} className="btn-primary">Set up</Link></>
        )}
      </div>
    </div>
  );
}
