import { asc, inArray } from "drizzle-orm";
import { addStaff, manageStaff } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, Select, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { fmtDate } from "@/lib/util";

export default async function Staff() {
  const me = await requireAdmin();
  const list = await db.select().from(users).where(inArray(users.role, ["admin", "staff"])).orderBy(asc(users.createdAt));
  return (
    <>
      <PageHead title="Staff" sub="Staff handle orders, products and support. Only admins manage money, settings and staff." />
      <Table head={["Name", "Role", "2FA", "Last sign-in", "Status", ""]}>
        {list.map((u) => (
          <tr key={u.id}>
            <td>{u.name}<p className="text-xs text-muted">{u.email}</p></td><td>{u.role}</td><td>{u.totpEnabled ? "On" : "Pending"}</td><td>{fmtDate(u.lastLoginAt)}</td><td><Status value={u.status} /></td>
            <td>{u.id !== me.id && (
              <ActionForm action={manageStaff} className="flex flex-wrap gap-1">
                <input type="hidden" name="id" value={u.id} />
                <SubmitButton name="intent" value={u.status === "active" ? "suspend" : "activate"} className="btn-outline btn-sm">{u.status === "active" ? "Suspend" : "Activate"}</SubmitButton>
                <SubmitButton name="intent" value="reset2fa" className="btn-danger btn-sm" confirm="Reset this person's two-factor setup?">Reset 2FA</SubmitButton>
              </ActionForm>
            )}</td>
          </tr>
        ))}
      </Table>
      <ActionForm action={addStaff} className="card mt-4 grid max-w-xl gap-3">
        <h2>Add staff</h2>
        <Field label="Name" name="name" required />
        <Field label="Email" name="email" type="email" required />
        <Field label="Temporary password" name="password" type="password" required minLength={10} autoComplete="new-password" />
        <Select label="Role" name="role"><option value="staff">Staff</option><option value="admin">Admin</option></Select>
        <SubmitButton>Create account</SubmitButton>
      </ActionForm>
    </>
  );
}
