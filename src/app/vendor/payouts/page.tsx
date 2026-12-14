import { desc, eq } from "drizzle-orm";
import { vendorRequestPayout, vendorSavePayoutDetails } from "@/actions/vendor";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, Stat, Status, Table, TextArea } from "@/components/ui";
import { db } from "@/db";
import { payouts } from "@/db/schema";
import { requireVendor } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { money } from "@/lib/money";
import { vendorBalance } from "@/lib/orders";
import { fmtDate } from "@/lib/util";

export default async function VendorPayouts() {
  const { vendor } = await requireVendor();
  const [balance, history] = await Promise.all([
    vendorBalance(vendor.id),
    db.select().from(payouts).where(eq(payouts.vendorId, vendor.id)).orderBy(desc(payouts.createdAt)).limit(100),
  ]);
  const masked = vendor.payoutDetails ? `Saved, ending “${decrypt(vendor.payoutDetails).slice(-4)}”` : "Not set";
  return (
    <>
      <PageHead title="Earnings" sub="Customers pay the marketplace. Your share is released when delivery is confirmed." />
      <div className="mb-4 grid gap-3 lg:grid-cols-3">
        <Stat label="Available balance" value={money(balance)} />
        <ActionForm action={vendorRequestPayout} className="card grid content-start gap-2">
          <Field label="Amount to withdraw" name="amount" inputMode="decimal" required />
          <SubmitButton>Request payout</SubmitButton>
        </ActionForm>
        <ActionForm action={vendorSavePayoutDetails} className="card grid content-start gap-2">
          <p className="text-sm"><b>Payout account:</b> {masked}</p>
          <TextArea label="Bank, account name and number" name="details" required rows={2} />
          <Field label="Confirm your password" name="current" type="password" required />
          <SubmitButton className="btn-outline">Save details</SubmitButton>
        </ActionForm>
      </div>
      <Table head={["Requested", "Amount", "Status", "Reference"]} empty={!history.length}>
        {history.map((p) => <tr key={p.id}><td>{fmtDate(p.createdAt)}</td><td>{money(p.amountCents)}</td><td><Status value={p.status} /></td><td>{p.reference ?? "—"}</td></tr>)}
      </Table>
    </>
  );
}
