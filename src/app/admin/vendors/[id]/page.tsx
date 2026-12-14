import { desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import { updateVendor } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, Select, Stat, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { kycDocuments, users, vendors } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { money } from "@/lib/money";
import { vendorBalance } from "@/lib/orders";
import { fmtDate, label } from "@/lib/util";

export default async function VendorDetail({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [row] = await db.select({ v: vendors, owner: users }).from(vendors).innerJoin(users, eq(users.id, vendors.ownerId)).where(eq(vendors.id, id));
  if (!row) notFound();
  const { v, owner } = row;
  const [docs, balance] = await Promise.all([
    db.select().from(kycDocuments).where(eq(kycDocuments.vendorId, id)).orderBy(desc(kycDocuments.createdAt)),
    vendorBalance(id),
  ]);
  return (
    <>
      <PageHead title={v.name} sub={`${owner.name} · ${owner.email} · joined ${fmtDate(v.createdAt)}`}><Status value={v.status} /></PageHead>
      <div className="grid gap-4 xl:grid-cols-2">
        <ActionForm key={`${v.status}-${v.kycStatus}`} action={updateVendor} className="card grid content-start gap-3">
          <input type="hidden" name="id" value={v.id} />
          <Select label="Store status" name="status" defaultValue={v.status}><option value="active">Active</option><option value="suspended">Suspended</option></Select>
          <Select label="ID verification" name="kycStatus" defaultValue={v.kycStatus}>
            {["not_required", "required", "submitted", "verified", "rejected"].map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </Select>
          <Field label="Message to seller about verification" name="kycNote" defaultValue={v.kycNote ?? ""} />
          <Field label="Commission % (blank = platform default)" name="commission" inputMode="decimal" defaultValue={v.commissionBps === null ? "" : v.commissionBps / 100} readOnly={staff.role !== "admin"} />
          <SubmitButton>Save</SubmitButton>
        </ActionForm>
        <div className="grid content-start gap-3">
          <Stat label="Balance owed" value={money(balance)} />
          {staff.role === "admin" && v.payoutDetails && <div className="card text-sm"><h3>Payout account</h3><p className="whitespace-pre-line">{decrypt(v.payoutDetails)}</p></div>}
          <h2>Documents</h2>
          <Table head={["Type", "Uploaded", ""]} empty={!docs.length}>
            {docs.map((d) => <tr key={d.id}><td>{label(d.docType)}</td><td>{fmtDate(d.createdAt)}</td><td><a className="link" href={`/api/admin/kyc/${d.id}`}>Download</a></td></tr>)}
          </Table>
        </div>
      </div>
    </>
  );
}
