import { saveSettings } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Check, Field, PageHead, TextArea } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { CURRENCY } from "@/lib/money";
import { getSettings } from "@/lib/settings";

export default async function Settings() {
  await requireAdmin();
  const s = await getSettings();
  return (
    <div className="max-w-xl">
      <PageHead title="Store settings" sub={`Currency: ${CURRENCY} (set by NEXT_PUBLIC_CURRENCY)`} />
      <ActionForm action={saveSettings} className="card grid gap-3">
        <Field label="Store name" name="storeName" required defaultValue={s.storeName} />
        <Field label="Tagline" name="tagline" required defaultValue={s.tagline} />
        <Field label="Support email" name="supportEmail" type="email" required defaultValue={s.supportEmail} />
        <Field label="Delivery fee" name="shippingFee" inputMode="decimal" defaultValue={s.shippingFeeCents / 100} />
        <Field label="Free delivery above (0 = never)" name="freeShipping" inputMode="decimal" defaultValue={s.freeShippingCents / 100} />
        <Field label="Default commission %" name="commission" inputMode="decimal" defaultValue={s.commissionBps / 100} />
        <TextArea label={`Other currencies shoppers can view, one per line (CODE=amount for 1 ${CURRENCY})`} name="currencyRates" maxLength={400} rows={6} defaultValue={s.currencies.map((c) => `${c.code}=${c.rate}`).join("\n")} />
        <p className="hint">Prices are converted for viewing only; customers are charged in {CURRENCY}. Rates do not update by themselves.</p>
        <Check label="New seller products need approval" name="productApproval" defaultChecked={s.productApproval} />
        <SubmitButton>Save settings</SubmitButton>
      </ActionForm>
    </div>
  );
}
