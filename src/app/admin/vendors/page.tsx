import { count, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { PageHead, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { products, users, vendors } from "@/db/schema";
import { requireStaff } from "@/lib/auth";

export default async function Vendors() {
  await requireStaff();
  const list = await db.select({ v: vendors, email: users.email, n: count(products.id) }).from(vendors)
    .innerJoin(users, eq(users.id, vendors.ownerId)).leftJoin(products, eq(products.vendorId, vendors.id))
    .groupBy(vendors.id, users.email).orderBy(desc(vendors.createdAt));
  return (
    <>
      <PageHead title="Sellers" />
      <Table head={["Store", "Owner", "Products", "ID check", "Status"]} empty={!list.length}>
        {list.map(({ v, email, n }) => (
          <tr key={v.id}><td><Link className="link" href={`/admin/vendors/${v.id}`}>{v.name}</Link></td><td>{email}</td><td>{n}</td><td><Status value={v.kycStatus} /></td><td><Status value={v.status} /></td></tr>
        ))}
      </Table>
    </>
  );
}
