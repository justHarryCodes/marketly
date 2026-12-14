import { vendorSaveStore } from "@/actions/vendor";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, TextArea } from "@/components/ui";
import { requireVendor } from "@/lib/auth";

export default async function StoreSettings() {
  const { vendor } = await requireVendor();
  return (
    <div className="max-w-xl">
      <PageHead title="Store settings" />
      <ActionForm action={vendorSaveStore} className="card grid gap-3">
        <Field label="Store name" name="name" required defaultValue={vendor.name} />
        <TextArea label="About your store" name="description" required defaultValue={vendor.description} />
        <label className="field"><span>Logo</span><input type="file" name="logo" accept="image/jpeg,image/png,image/webp" className="input" /></label>
        <SubmitButton>Save</SubmitButton>
      </ActionForm>
    </div>
  );
}
