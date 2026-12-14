import { desc } from "drizzle-orm";
import { PageHead, Table } from "@/components/ui";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

export default async function Audit() {
  await requireAdmin();
  const list = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(300);
  return (
    <>
      <PageHead title="Audit log" sub="The latest 300 staff actions." />
      <Table head={["When (UTC)", "Who", "Action", "Target", "IP"]} empty={!list.length}>
        {list.map((a) => (
          <tr key={a.id}><td className="whitespace-nowrap">{a.createdAt.toISOString().slice(0, 19).replace("T", " ")}</td><td>{a.actorEmail}</td><td><code>{a.action}</code></td><td className="font-mono text-xs">{a.target}</td><td>{a.ip}</td></tr>
        ))}
      </Table>
    </>
  );
}
