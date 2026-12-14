import { desc, eq } from "drizzle-orm";
import { deleteAddress, saveAddress } from "@/actions/shop";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Empty, Field, PageHead } from "@/components/ui";
import { db } from "@/db";
import { addresses } from "@/db/schema";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Addresses" };

function AddressForm({ address: a }: { address?: typeof addresses.$inferSelect }) {
  return (
    <ActionForm action={saveAddress} className="mt-3 grid gap-3 sm:grid-cols-2">
      {a && <input type="hidden" name="id" value={a.id} />}
      <Field label="Full name" name="fullName" required autoComplete="name" defaultValue={a?.fullName} />
      <Field label="Phone" name="phone" type="tel" required autoComplete="tel" defaultValue={a?.phone} />
      <Field label="Street address" name="line1" required autoComplete="street-address" defaultValue={a?.line1} className="sm:col-span-2" />
      <Field label="City" name="city" required autoComplete="address-level2" defaultValue={a?.city} />
      <Field label="State / region" name="region" required autoComplete="address-level1" defaultValue={a?.region} />
      <Field label="Country" name="country" required autoComplete="country-name" defaultValue={a?.country} />
      <SubmitButton className="btn-primary sm:col-span-2">{a ? "Save changes" : "Save address"}</SubmitButton>
    </ActionForm>
  );
}

export default async function AddressesPage() {
  const user = await requireUser("/account/addresses");
  const list = await db.select().from(addresses).where(eq(addresses.userId, user.id)).orderBy(desc(addresses.createdAt));
  return (
    <>
      <PageHead title="Addresses" />
      {!list.length && <Empty title="No saved addresses">Save one and checkout fills it in for you.</Empty>}
      <div className="grid grid-cols-1 gap-1">
        {list.map((a, i) => (
          <div key={a.id} className="bg-white p-3 text-sm">
            <b>{a.fullName}</b>
            {i === 0 && <span className="ml-2 bg-brand-soft px-1.5 py-0.5 text-[11px] font-semibold text-brand">Used at checkout</span>}
            <p>{a.line1}<br />{a.city}, {a.region}, {a.country}<br />{a.phone}</p>
            <div className="mt-2 flex flex-wrap items-start gap-3">
              <details className="min-w-0 flex-1">
                <summary className="link cursor-pointer">Edit</summary>
                <AddressForm address={a} />
              </details>
              <form action={deleteAddress}><input type="hidden" name="id" value={a.id} /><SubmitButton className="btn-danger btn-sm" confirm="Delete this address?">Delete</SubmitButton></form>
            </div>
          </div>
        ))}
        <details className="bg-white p-3" open={!list.length}>
          <summary className="link cursor-pointer">Add a new address</summary>
          <AddressForm />
        </details>
      </div>
    </>
  );
}
