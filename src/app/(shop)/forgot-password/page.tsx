import { MoreToShop } from "@/components/more";
import { forgotPassword } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead } from "@/components/ui";

export const metadata = { title: "Forgot password" };

function ForgotPageContent() {
  return (
    <div className="mx-auto max-w-sm">
      <PageHead title="Reset your password" />
      <ActionForm action={forgotPassword} className="card grid gap-3">
        <Field label="Email" name="email" type="email" required autoComplete="email" />
        <SubmitButton>Send reset link</SubmitButton>
      </ActionForm>
    </div>
  );
}

export default function ForgotPage() {
  return (
    <>
      <ForgotPageContent />
      <MoreToShop />
    </>
  );
}
