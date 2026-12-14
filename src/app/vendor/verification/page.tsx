import { desc, eq } from "drizzle-orm";
import { vendorSubmitKyc } from "@/actions/vendor";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PageHead, Select, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { kycDocuments } from "@/db/schema";
import { requireVendor } from "@/lib/auth";
import { fmtDate, label } from "@/lib/util";

export default async function Verification() {
  const { vendor } = await requireVendor();
  const docs = await db.select().from(kycDocuments).where(eq(kycDocuments.vendorId, vendor.id)).orderBy(desc(kycDocuments.createdAt));
  return (
    <div className="max-w-2xl">
      <PageHead title="ID verification" sub="Documents are encrypted and only marketplace staff can open them."><Status value={vendor.kycStatus} /></PageHead>
      {vendor.kycNote && <p className="mb-3 rounded-xl bg-amber-100 p-3 text-sm">{vendor.kycNote}</p>}
      {vendor.kycStatus !== "verified" && (
        <ActionForm action={vendorSubmitKyc} className="card mb-4 grid gap-3">
          <Select label="Document type" name="docType">
            {["national_id", "passport", "drivers_license", "business_registration", "proof_of_address"].map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </Select>
          <label className="field"><span>File (PDF, JPG or PNG, max 8 MB)</span><input type="file" name="document" accept="application/pdf,image/jpeg,image/png" required className="input" /></label>
          <SubmitButton>Upload securely</SubmitButton>
        </ActionForm>
      )}
      <Table head={["Document", "Uploaded"]} empty={!docs.length}>
        {docs.map((d) => <tr key={d.id}><td>{label(d.docType)}</td><td>{fmtDate(d.createdAt)}</td></tr>)}
      </Table>
    </div>
  );
}
