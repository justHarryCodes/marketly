// Fills every ad slot with clearly named sample campaigns so the placements can be seen.
// Does nothing if any campaign already exists. Delete them from Admin → Ads.
import "./load-env";
import { count, eq, sql } from "drizzle-orm";
import { db } from "../src/db";
import { ads, categories as categoryTable, products } from "../src/db/schema";

const live = await db.select({ id: products.id, images: products.images }).from(products)
  .where(eq(products.status, "active")).orderBy(sql`random()`).limit(14);

/** The category's own cover picture when the banner links to one, so the picture matches the words. */
const categories = await db.select().from(categoryTable);
const picture = (href: string) =>
  categories.find((c) => href === `/c/${c.slug}`)?.imageKey ?? live[href.length % live.length]?.images[0] ?? null;

const banners: [slot: string, title: string, subtitle: string, href: string][] = [
  ["top_strip", "Browse today's marked-down items", "", "/deals"],
  ["home_tiles", "New phones and tablets", "", "/c/phones"],
  ["home_tiles", "Set up your workspace", "", "/c/computing"],
  ["home_tiles", "Upgrade the kitchen", "", "/c/kitchen"],
  ["home_tiles", "Fresh fashion picks", "", "/c/fashion"],
  ["home_wide", "Stay powered", "Generators for every outage", "/c/generators"],
  ["home_feed", "Make it comfy", "Sofas, beds and chairs", "/c/furniture"],
  ["listing_top", "Today's deals", "Marked down across categories", "/deals"],
  ["product_page", "More for your home", "Appliances and cookware", "/c/appliances"],
  ["cart", "Before you check out", "See what else is on offer", "/deals"],
  ["account", "Picked up where you left off", "Your recently viewed items", "/recently-viewed"],
  ["menu", "Game on", "", "/c/gaming"],
  ["footer_wide", "Sell with us", "Apply to open your store", "/sell"],
];

const [existing] = await db.select({ n: count() }).from(ads);
if (existing.n > 0) {
  console.log("Campaigns already exist; nothing added.");
  process.exit(0);
}

await db.insert(ads).values([
  ...banners.map(([slot, title, subtitle, href]) => ({ name: `Sample: ${title}`, slot, title, subtitle, href, imageKey: picture(href) })),
  ...live.map((p, i) => ({ name: `Sample promotion ${i + 1}`, slot: i < 8 ? "promoted_rail" : "in_grid", productId: p.id })),
]);
console.log("Sample campaigns added.");
process.exit(0);
