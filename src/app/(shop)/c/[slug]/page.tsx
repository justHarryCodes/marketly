import Link from "next/link";
import { notFound } from "next/navigation";
import { Listing, listingQuery, type ListingParams } from "@/components/listing";
import { MoreToShop } from "@/components/more";
import { PageHead } from "@/components/ui";
import { mediaUrl } from "@/lib/util";
import { categoryTree, findProducts, getCategories } from "@/lib/catalog";

export default async function CategoryPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<ListingParams> }) {
  const { slug } = await params;
  const query = await searchParams;
  const all = await getCategories();
  const category = all.find((c) => c.slug === slug);
  if (!category) notFound();
  const children = all.filter((c) => c.parentId === category.id);
  const result = await findProducts({ ...(await listingQuery(query)), categoryIds: categoryTree(all, category.id) });
  return (
    <>
      <PageHead title={category.name} sub={category.description} />
      {children.length > 0 && (
        <div className="mb-1 grid grid-cols-4 gap-1 bg-white p-1 sm:grid-cols-8">
          {children.map((c) => (
            <Link key={c.id} href={`/c/${c.slug}`} className="grid content-start border border-line p-1 text-center text-[11px] font-medium">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(c.imageKey)} alt="" className="mb-1 aspect-square w-full object-cover" />
              {c.name}
            </Link>
          ))}
        </div>
      )}
      <Listing result={result} params={query} path={`/c/${slug}`} />
      <MoreToShop exclude={result.items.map((p) => p.id)} />
    </>
  );
}
