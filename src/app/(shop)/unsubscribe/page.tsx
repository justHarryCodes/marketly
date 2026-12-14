import { requestUnsubscribeLink, setPreference } from "@/actions/growth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field } from "@/components/ui";

export const metadata = { title: "Email preferences", robots: { index: false } };

// Opening the link changes nothing: mail scanners open links, so a button press is required.
export default async function Unsubscribe({ searchParams }: { searchParams: Promise<{ t?: string; confirm?: string }> }) {
  const { t, confirm } = await searchParams;
  const token = typeof t === "string" && /^[a-f0-9]{32}$/.test(t) ? t : null;
  return (
    <section className="mx-auto grid max-w-md gap-3 bg-white p-4">
      <h1>{token && confirm ? "Confirm your subscription" : "Unsubscribe"}</h1>
      {token ? (
        <ActionForm action={setPreference} className="grid gap-2">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="on" value={confirm ? "yes" : "no"} />
          <p className="text-sm text-muted">{confirm ? "Press to start getting deals and offers." : "Press to stop all promotional emails. Order and security emails still arrive."}</p>
          <SubmitButton>{confirm ? "Yes, subscribe me" : "Unsubscribe me"}</SubmitButton>
        </ActionForm>
      ) : (
        <ActionForm action={requestUnsubscribeLink} className="grid gap-2">
          <p className="text-sm text-muted">Enter your email and we will send you an unsubscribe link. Every promotional email also has one at the bottom.</p>
          <Field label="Email" name="email" type="email" required autoComplete="email" />
          <SubmitButton>Send me the link</SubmitButton>
        </ActionForm>
      )}
    </section>
  );
}
