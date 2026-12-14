import { MoreToShop } from "@/components/more";
import { contactSupport } from "@/actions/shop";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, TextArea } from "@/components/ui";
import { currentUser } from "@/lib/auth";

export const metadata = { title: "Help" };

const faqs = [
  ["Do I need an account to buy?", "No. You can check out as a guest and track the order with your email and order number."],
  ["Who do I pay?", "Always the marketplace, through one secure checkout. Never pay a seller directly."],
  ["How long does delivery take?", "Usually 3 to 7 business days."],
  ["Returns", "Signed-in customers can request a return within 15 days of delivery from the order page. Guests can write to us below."],
];

async function HelpPageContent() {
  const user = await currentUser();
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <PageHead title="Help centre" />
        <div className="grid gap-2" id="returns">
          {faqs.map(([q, a]) => (
            <details key={q} className="card"><summary className="cursor-pointer font-semibold">{q}</summary><p className="mt-2 text-sm text-muted">{a}</p></details>
          ))}
        </div>
      </div>
      <ActionForm action={contactSupport} className="card grid h-fit gap-3">
        <h2>Contact us</h2>
        <Field label="Name" name="name" required defaultValue={user?.name} />
        <Field label="Email" name="email" type="email" required defaultValue={user?.email} />
        <Field label="Subject" name="subject" required />
        <TextArea label="Message" name="body" required minLength={10} />
        <SubmitButton>Send message</SubmitButton>
      </ActionForm>
    </div>
  );
}

export default function HelpPage() {
  return (
    <>
      <HelpPageContent />
      <MoreToShop />
    </>
  );
}
