import { desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { resolvePayout } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PageHead, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { payouts, vendors } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { money } from "@/lib/money";
import { fmtDate } from "@/lib/util";

export default async function Payouts() {
  await requireAdmin();
  const list = await db.select({ p: payouts, v: vendors }).from(payouts).innerJoin(vendors, eq(vendors.id, payouts.vendorId))
    .orderBy(sql`(${payouts.status} = 'requested') desc`, desc(payouts.createdAt)).limit(200);
  return (
    <>
      <PageHead title="Seller payouts" sub="Send the bank transfer yourself, then record its reference here." />
      <Table head={["Seller", "Amount", "Requested", "Status", "Action"]} empty={!list.length}>
        {list.map(({ p, v }) => (
          <tr key={p.id}>
            <td><Link className="link" href={`/admin/vendors/${v.id}`}>{v.name}</Link></td><td>{money(p.amountCents)}</td><td>{fmtDate(p.createdAt)}</td>
            <td><Status value={p.status} />{p.reference && <p className="text-xs">{p.reference}</p>}</td>
            <td>{p.status === "requested" && (
              <ActionForm action={resolvePayout} className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={p.id} />
                <input name="reference" placeholder="Transfer reference" aria-label="Transfer reference" className="input w-48" />
                <SubmitButton name="decision" value="paid" className="btn-primary btn-sm">Mark paid</SubmitButton>
                <SubmitButton name="decision" value="rejected" className="btn-danger btn-sm">Reject</SubmitButton>
              </ActionForm>
            )}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
