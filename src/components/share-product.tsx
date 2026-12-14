import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { affiliates } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import { ShareLinks } from "./share";

/** Everyone can share a product; approved affiliates get their own tracked link. */
export async function ShareProduct({ slug, name }: { slug: string; name: string }) {
  const [user, config] = await Promise.all([currentUser(), getSettings()]);
  const [mine] = user
    ? await db.select().from(affiliates).where(and(eq(affiliates.userId, user.id), eq(affiliates.status, "approved")))
    : [];
  const url = mine ? `${env.appUrl}/r/${mine.code}?to=/p/${slug}` : `${env.appUrl}/p/${slug}`;
  const rate = (mine?.commissionBps ?? config.affiliateBps) / 100;
  return (
    <section className="bg-white p-3 text-sm">
      <p className="mb-2 font-semibold">
        {mine ? `Share and earn up to ${rate}%` : "Share this item"}
        {!mine && <Link href="/affiliate" className="link ml-2 font-normal">Get paid for sharing</Link>}
      </p>
      <ShareLinks url={url} text={name} />
    </section>
  );
}
