import Link from "next/link";
import { MoreToShop } from "@/components/more";
import { ProductRail, Section } from "@/components/product";
import { PageHead } from "@/components/ui";
import { categoryTree, findProducts, getCategories } from "@/lib/catalog";
import { mediaUrl } from "@/lib/util";

export const metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const all = await getCategories();
  const departments = await Promise.all(all.filter((c) => !c.parentId).map(async (c) => ({
    category: c,
    children: all.filter((s) => s.parentId === c.id),
    items: (await findProducts({ categoryIds: categoryTree(all, c.id), limit: 10 })).items,
  })));
  return (
    <div className="grid grid-cols-1 gap-1">
      <PageHead title="All categories" />
      {departments.map(({ category, children, items }) => (
        <Section key={category.id} title={category.name} href={`/c/${category.slug}`}>
          {children.length > 0 && (
            <div className="mb-1 grid grid-cols-4 gap-1 bg-white p-1 sm:grid-cols-8">
              {children.map((s) => (
                <Link key={s.id} href={`/c/${s.slug}`} className="grid content-start border border-line p-1 text-center text-[11px] leading-tight font-medium">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(s.imageKey)} alt="" loading="lazy" className="mb-1 aspect-square w-full object-cover" />
                  {s.name}
                </Link>
              ))}
            </div>
          )}
          {items.length > 0 && <ProductRail items={items} />}
        </Section>
      ))}
      <MoreToShop />
    </div>
  );
}
