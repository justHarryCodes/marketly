import Link from "next/link";
import { saveProfile } from "@/actions/shop";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Profile" };

export default async function Profile() {
  const user = await requireUser("/account/profile");
  return (
    <>
      <PageHead title="Profile" sub={user.email} />
      <ActionForm action={saveProfile} className="grid max-w-md gap-3 bg-white p-3">
        <Field label="Name" name="name" required minLength={2} maxLength={80} defaultValue={user.name} />
        <Field label="Phone" name="phone" type="tel" maxLength={30} defaultValue={user.phone ?? ""} />
        <SubmitButton>Save profile</SubmitButton>
      </ActionForm>
      <p className="mt-3 px-2 text-sm"><Link href="/account/addresses" className="link">Delivery addresses</Link> · <Link href="/account/security" className="link">Password and security</Link></p>
      <p className="mt-3 px-2 text-sm"><Link href="/account/privacy" className="link">Download or delete your data, and email preferences</Link></p>
    </>
  );
}
