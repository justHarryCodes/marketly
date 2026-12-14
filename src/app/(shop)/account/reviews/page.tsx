import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { addReview } from "@/actions/shop";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Empty, PageHead, Select, TextArea } from "@/components/ui";
import { db } from "@/db";
import { products, reviews } from "@/db/schema";
import { pendingReviews } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { fmtDate, mediaUrl } from "@/lib/util";

export const metadata = { title: "Pending reviews" };

export default async function Reviews() {
  const user = await requireUser("/account/reviews");
  const [pending, sent] = await Promise.all([
    pendingReviews(user.id),
    db.select({ review: reviews, name: products.name, slug: products.slug }).from(reviews)
      .innerJoin(products, eq(products.id, reviews.productId))
      .where(eq(reviews.userId, user.id)).orderBy(desc(reviews.createdAt)).limit(50),
  ]);
  return (
    <>
      <PageHead title="Pending reviews" sub="Delivered items waiting for your rating" />
      {!pending.length && <Empty title="Nothing to review">Items appear here after they are delivered.</Empty>}
      <div className="grid grid-cols-1 gap-1">
        {pending.map((p) => (
          <details key={p.id} className="bg-white p-2">
            <summary className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(p.images[0])} alt="" className="size-14 object-cover" />
              <span className="min-w-0 flex-1">{p.name}</span>
              <span className="btn-primary btn-sm">Review</span>
            </summary>
            <ActionForm action={addReview} className="mt-3 grid gap-2">
              <input type="hidden" name="productId" value={p.id} />
              <Select label="Rating" name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}</Select>
              <TextArea label="Your review" name="body" required minLength={5} maxLength={1000} rows={3} />
              <SubmitButton>Post review</SubmitButton>
            </ActionForm>
          </details>
        ))}
      </div>
      {sent.length > 0 && (
        <>
          <h2 className="mt-4 mb-1 px-2">Reviews you sent</h2>
          <ul className="grid grid-cols-1 gap-1">
            {sent.map(({ review, name, slug }) => (
              <li key={review.id} className="bg-white p-3 text-sm">
                <Link href={`/p/${slug}`} className="font-semibold">{name}</Link>
                <p className="text-amber-500" aria-label={`${review.rating} out of 5`}>{"★".repeat(review.rating)}</p>
                <p>{review.body}</p>
                <p className="text-xs text-muted">{fmtDate(review.createdAt)}{review.status === "hidden" && " · hidden by moderators"}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
