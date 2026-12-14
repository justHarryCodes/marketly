import Link from "next/link";
import { Empty, PageHead } from "@/components/ui";
import { publicVouchers } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { shopMoney } from "@/lib/shop-money";
import { fmtDate } from "@/lib/util";

export const metadata = { title: "Vouchers" };

export default async function Vouchers() {
  const money = await shopMoney();
  const user = await requireUser("/account/vouchers");
  const list = await publicVouchers(user.emailVerifiedAt ? user.email : undefined);
  return (
    <>
      <PageHead title="Vouchers" sub="Enter a code at checkout" />
      {!list.length && <Empty title="No vouchers right now"><Link href="/deals" className="link">Browse today&apos;s deals</Link></Empty>}
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {list.map((c) => (
          <li key={c.id} className="flex bg-white">
            <p className="grid w-28 shrink-0 place-items-center bg-brand p-3 text-center text-lg font-black text-white">
              {c.kind === "percent" ? `${c.value}% off` : c.kind === "amount" ? `${money(c.value)} off` : "Free delivery"}
            </p>
            <div className="min-w-0 border-l-2 border-dashed border-line p-3 text-sm">
              <code className="text-base font-bold break-all text-brand select-all">{c.code}</code>
              <p className="text-muted">{c.minSpendCents > 0 ? `On orders from ${money(c.minSpendCents)}` : "No minimum spend"}</p>
              <p className="text-xs text-muted">{c.expiresAt ? `Expires ${fmtDate(c.expiresAt)}` : "No expiry date"}</p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
