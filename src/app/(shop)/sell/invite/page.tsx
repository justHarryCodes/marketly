import { and, eq, gt, isNull } from "drizzle-orm";
import Link from "next/link";
import { acceptInvite } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Empty, Field, PageHead } from "@/components/ui";
import { db } from "@/db";
import { authTokens, users, vendorApplications } from "@/db/schema";
import { sha256 } from "@/lib/crypto";

export const metadata = { title: "Create your seller account", robots: { index: false } };

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const [row] = token ? await db.select({ app: vendorApplications }).from(authTokens)
    .innerJoin(vendorApplications, eq(vendorApplications.id, authTokens.applicationId))
    .where(and(eq(authTokens.tokenHash, sha256(token)), eq(authTokens.purpose, "vendor_invite"), isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date()))) : [];
  if (!row) return <Empty title="This invitation is invalid or has expired"><Link href="/sell" className="link">Apply to sell</Link></Empty>;
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, row.app.email));
  return (
    <div className="mx-auto max-w-md">
      <PageHead title="Create your seller account" sub={`${row.app.businessName} · ${row.app.email}`} />
      <ActionForm action={acceptInvite} className="card grid gap-3">
        <input type="hidden" name="token" value={token} />
        <Field label="Your name" name="name" required defaultValue={row.app.contactName} />
        {existing
          ? <Field label="Your current password" name="password" type="password" required autoComplete="current-password" hint="You already shop with us. Confirm your password to add a store." />
          : <Field label="Choose a password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers or symbols." />}
        <SubmitButton>Create seller account</SubmitButton>
      </ActionForm>
    </div>
  );
}
