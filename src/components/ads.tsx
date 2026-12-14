import { bannerAds, promotedProducts } from "@/lib/ads";
import type { AdSlot } from "@/lib/ad-slots";
import { mediaUrl } from "@/lib/util";
import { ProductRail, Section } from "./product";

// Ad links are plain anchors on purpose: a prefetching <Link> would count clicks nobody made.
const link = (id: string) => `/api/ads/${id}`;
const Tag = () => <span className="absolute top-0 right-0 bg-black/55 px-1 text-[9px] font-bold text-white uppercase">Ad</span>;

export async function AdStrip() {
  const [ad] = await bannerAds("top_strip");
  if (!ad) return null;
  return (
    <a href={link(ad.id)} rel="sponsored" className="relative flex items-center justify-center gap-2 bg-deep px-8 py-1.5 text-center text-xs text-white">
      <b className="truncate">{ad.title}</b>
      <span className="shrink-0 bg-white px-1.5 font-bold text-brand">{ad.ctaLabel}</span>
      <Tag />
    </a>
  );
}

/** Full-width banner. Renders nothing when the slot has no live campaign. */
export async function AdBanner({ slot }: { slot: AdSlot }) {
  const [ad] = await bannerAds(slot);
  if (!ad) return null;
  return (
    <a href={link(ad.id)} rel="sponsored" className="relative my-0.5 flex min-h-24 items-stretch overflow-hidden bg-gradient-to-r from-deep to-brand text-white">
      <span className="grid min-w-0 flex-1 content-center justify-items-start gap-1 p-3">
        <b className="text-base leading-tight sm:text-2xl">{ad.title}</b>
        {ad.subtitle && <span className="text-xs text-red-100 sm:text-sm">{ad.subtitle}</span>}
        <span className="mt-1 bg-white px-2 py-0.5 text-xs font-bold text-brand">{ad.ctaLabel}</span>
      </span>
      {ad.imageKey && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaUrl(ad.imageKey)} alt="" className="h-28 w-28 shrink-0 self-center object-cover sm:h-36 sm:w-48" />
      )}
      <Tag />
    </a>
  );
}

export async function AdTiles({ slot, limit = 4 }: { slot: AdSlot; limit?: number }) {
  const list = await bannerAds(slot, limit);
  if (!list.length) return null;
  return (
    <div className="grid grid-cols-2 gap-0.5 sm:grid-cols-4">
      {list.map((ad) => (
        <a key={ad.id} href={link(ad.id)} rel="sponsored" className="relative block aspect-[4/3] overflow-hidden bg-deep text-white">
          {ad.imageKey && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mediaUrl(ad.imageKey)} alt="" className="size-full object-cover" />
          )}
          <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2 pt-6">
            <b className="line-clamp-2 text-sm leading-tight">{ad.title}</b>
            <span className="text-[11px] font-bold text-red-200">{ad.ctaLabel} →</span>
          </span>
          <Tag />
        </a>
      ))}
    </div>
  );
}

export async function PromotedRail() {
  const items = await promotedProducts("promoted_rail");
  if (!items.length) return null;
  return <Section title="Promoted for you" sub="Sponsored" tone="brand"><ProductRail items={items} /></Section>;
}
