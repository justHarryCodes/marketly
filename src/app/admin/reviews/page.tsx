import { desc, eq } from "drizzle-orm";
import { toggleReview } from "@/actions/admin";
import { SubmitButton } from "@/components/forms";
import { PageHead, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { products, reviews, users } from "@/db/schema";
import { requireStaff } from "@/lib/auth";

export default async function Reviews() {
  await requireStaff();
  const list = await db.select({ r: reviews, product: products.name, author: users.email }).from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId)).innerJoin(users, eq(users.id, reviews.userId))
    .orderBy(desc(reviews.createdAt)).limit(200);
  return (
    <>
      <PageHead title="Reviews" />
      <Table head={["Product", "Review", "By", "Status", ""]} empty={!list.length}>
        {list.map(({ r, product, author }) => (
          <tr key={r.id}>
            <td>{product}</td><td>{"★".repeat(r.rating)} {r.body}</td><td>{author}</td><td><Status value={r.status} /></td>
            <td><form action={toggleReview}><input type="hidden" name="id" value={r.id} /><SubmitButton className="btn-outline btn-sm">{r.status === "published" ? "Hide" : "Publish"}</SubmitButton></form></td>
          </tr>
        ))}
      </Table>
    </>
  );
}
