import { MoreToShop } from "@/components/more";
import { BadgeCheck, ClipboardList, Mail, Store } from "lucide-react";
import { applyAsVendor } from "@/actions/shop";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, Select, TextArea } from "@/components/ui";
import { getCategories } from "@/lib/catalog";

export const metadata = { title: "Sell with us" };

const steps = [
  [ClipboardList, "Apply", "Tell us about your business."],
  [BadgeCheck, "Review", "Our team checks every application. ID may be requested."],
  [Mail, "Invitation", "Approved sellers get a private link by email."],
  [Store, "Sell", "Create your account and list products."],
] as const;

async function SellPageContent() {
  const sectors = (await getCategories()).filter((c) => !c.parentId);
  return (
    <div className="grid gap-6">
      <header className="rounded-3xl bg-deep p-8 text-white">
        <h1>Sell to shoppers across every category</h1>
        <p className="mt-2 text-neutral-300">Seller accounts are by approval only. This keeps the marketplace trustworthy.</p>
      </header>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([Icon, title, body], i) => (
          <li key={title} className="card"><Icon className="size-6 text-brand" aria-hidden /><h3 className="mt-2">{i + 1}. {title}</h3><p className="text-sm text-muted">{body}</p></li>
        ))}
      </ol>
      <ActionForm action={applyAsVendor} className="card grid gap-4 sm:grid-cols-2">
        <h2 className="sm:col-span-2">Seller application</h2>
        <Field label="Business name" name="businessName" required />
        <Field label="Your full name" name="contactName" required />
        <Field label="Business email" name="email" type="email" required />
        <Field label="Phone" name="phone" type="tel" required />
        <Field label="Country" name="country" required />
        <Select label="Main sector" name="sector" required>
          {sectors.map((c) => <option key={c.id}>{c.name}</option>)}
          <option>Other</option>
        </Select>
        <Field label="Website or social page (optional)" name="website" type="url" />
        <Field label="Business registration number (optional)" name="registrationNumber" />
        <TextArea label="What do you sell? (at least 40 characters)" name="description" required minLength={40} maxLength={2000} className="sm:col-span-2" />
        <SubmitButton className="btn-primary sm:col-span-2">Submit application</SubmitButton>
      </ActionForm>
    </div>
  );
}

export default function SellPage() {
  return (
    <>
      <SellPageContent />
      <MoreToShop />
    </>
  );
}
