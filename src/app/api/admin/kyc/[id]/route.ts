import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { kycDocuments } from "@/db/schema";
import { audit } from "@/lib/audit";
import { currentUser, isStaffRole } from "@/lib/auth";
import { getSession } from "@/lib/session";
import { recentlyConfirmed } from "@/lib/step-up";
import { readDocument } from "@/lib/storage";

// Identity documents: staff only, decrypted on the fly, every access recorded.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const { id } = await params;
  if (!user || !isStaffRole(user.role) || !z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });
  // Identity documents are the most sensitive thing we hold: ask for a recent 2FA code.
  if (!recentlyConfirmed((await getSession())?.session.confirmedAt)) {
    return new Response(null, { status: 302, headers: { Location: "/two-factor?confirm=1&next=/admin/vendors" } });
  }
  const [doc] = await db.select().from(kycDocuments).where(eq(kycDocuments.id, id));
  const data = doc && (await readDocument(doc.storageKey));
  if (!data) return new Response("Not found", { status: 404 });
  await audit(user, "kyc.view", doc.id, { vendorId: doc.vendorId });
  const ext = doc.mimeType === "application/pdf" ? "pdf" : "jpg";
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `attachment; filename="${doc.docType}.${ext}"`,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
