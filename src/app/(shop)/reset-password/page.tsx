import { MoreToShop } from "@/components/more";
import { resetPassword } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead } from "@/components/ui";

export const metadata = { title: "New password", robots: { index: false } };

async function ResetPageContent({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <div className="mx-auto max-w-sm">
      <PageHead title="Choose a new password" />
      <ActionForm action={resetPassword} className="card grid gap-3">
        <input type="hidden" name="token" value={token ?? ""} />
        <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" />
        <SubmitButton>Update password</SubmitButton>
      </ActionForm>
    </div>
  );
}

export default function ResetPage(props: Parameters<typeof ResetPageContent>[0]) {
  return (
    <>
      <ResetPageContent {...props} />
      <MoreToShop />
    </>
  );
}
