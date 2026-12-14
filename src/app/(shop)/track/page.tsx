import { MoreToShop } from "@/components/more";
import { trackOrder } from "@/actions/shop";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead } from "@/components/ui";

export const metadata = { title: "Track an order" };

function TrackPageContent() {
  return (
    <div className="mx-auto max-w-md">
      <PageHead title="Track your order" sub="Use the order number and the email you checked out with." />
      <ActionForm action={trackOrder} className="card grid gap-3">
        <Field label="Order number" name="number" required placeholder="MK-XXXXXXXXXX" />
        <Field label="Email" name="email" type="email" required />
        <SubmitButton>Track order</SubmitButton>
      </ActionForm>
    </div>
  );
}

export default function TrackPage() {
  return (
    <>
      <TrackPageContent />
      <MoreToShop />
    </>
  );
}
