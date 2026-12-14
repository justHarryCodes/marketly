// Demo catalogue built from the images in ../assets. Safe to run once on an empty database.
import "./load-env";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "../src/db";
import { banners, categories, coupons, products, users, vendors } from "../src/db/schema";
import { randomToken } from "../src/lib/crypto";
import { hashPassword } from "../src/lib/password";
import { saveImage } from "../src/lib/storage";
import { slugify } from "../src/lib/util";
import catalog from "./catalog.json" with { type: "json" };

const assets = path.resolve(process.env.ASSETS_DIR || "../assets");
if (!existsSync(assets)) { console.error(`Images folder not found: ${assets}`); process.exit(1); }
if ((await db.select({ id: categories.id }).from(categories).limit(1)).length) {
  console.log("Catalogue already has data. Seed skipped.");
  process.exit(0);
}

const tree: [slug: string, name: string, parent: string | null][] = [
  ["phones", "Phones & Tablets", null], ["smartphones", "Smartphones", "phones"], ["phone-cases", "Phone Cases", "phones"],
  ["computing", "Computing", null], ["laptops", "Laptops", "computing"], ["desktops", "Desktop PCs", "computing"],
  ["tv-audio", "TV & Audio", null], ["televisions", "Televisions", "tv-audio"], ["audio", "Audio", "tv-audio"],
  ["gaming", "Gaming", null], ["watches", "Watches", null],
  ["furniture", "Furniture", null], ["living-room", "Living Room", "furniture"], ["bedroom", "Bedroom", "furniture"], ["chairs", "Office & Gaming Chairs", "furniture"],
  ["appliances", "Home Appliances", null], ["kitchen", "Kitchen & Dining", null],
  ["generators", "Power & Generators", null], ["fashion", "Fashion", null],
];

const stores = [
  { name: "TechHub Gadgets", about: "Phones, computers, TVs, audio and gaming gear.", cats: ["smartphones", "phone-cases", "laptops", "desktops", "televisions", "audio", "gaming"] },
  { name: "HomeNest Living", about: "Furniture, appliances and kitchen essentials.", cats: ["living-room", "bedroom", "chairs", "appliances", "kitchen"] },
  { name: "Urban Supply Co.", about: "Watches, fashion and reliable backup power.", cats: ["watches", "fashion", "generators"] },
];

const password = process.env.SEED_PASSWORD || `${randomToken(12)}9a`;
const passwordHash = await hashPassword(password);
const vendorFor = new Map<string, string>();
const emails: string[] = [];
for (const [i, store] of stores.entries()) {
  const email = `seller${i + 1}@marketly.test`;
  emails.push(email);
  const [user] = await db.insert(users).values({ email, name: store.name, role: "vendor", passwordHash }).returning();
  const [vendor] = await db.insert(vendors).values({ ownerId: user.id, name: store.name, slug: slugify(store.name), description: store.about, kycStatus: "verified" }).returning();
  for (const c of store.cats) vendorFor.set(c, vendor.id);
}

const read = (file: string) => readFile(path.join(assets, file));
const ids = new Map<string, string>();
for (const [index, [slug, name, parent]] of tree.entries()) {
  const cover = catalog.products.find((p) => p.category === slug || tree.some((t) => t[2] === slug && t[0] === p.category));
  const [row] = await db.insert(categories).values({
    slug, name, parentId: parent ? ids.get(parent)! : null, sortOrder: index,
    imageKey: cover && existsSync(path.join(assets, cover.file)) ? await saveImage(await read(cover.file), "categories") : null,
  }).returning();
  ids.set(slug, row.id);
}

let added = 0;
for (const [i, p] of catalog.products.entries()) {
  if (!existsSync(path.join(assets, p.file))) { console.warn("Missing image, skipped:", p.file); continue; }
  const category = tree.find((t) => t[0] === p.category)![1];
  await db.insert(products).values({
    vendorId: vendorFor.get(p.category)!, categoryId: ids.get(p.category)!, name: p.name, brand: p.brand,
    slug: `${slugify(p.name)}-${i}`,
    description: `${p.name}.\n\nListed under ${category}. This is demo catalogue text: replace it with the real specifications, condition and warranty before selling.`,
    priceCents: p.price * 100, compareAtCents: p.compareAt ? p.compareAt * 100 : null,
    stock: 3 + ((i * 7) % 40), featured: i % 9 === 0, status: "active",
    images: [await saveImage(await read(p.file), "products")],
  });
  added++;
}

const banner = async (file: string) => (existsSync(path.join(assets, file)) ? saveImage(await read(file), "banners") : null);
const pick = (name: string) => catalog.products.find((p) => p.name.startsWith(name))!.file;
await db.insert(banners).values([
  { eyebrow: "New arrivals", title: "Smart tech. Better every day.", subtitle: "Phones, laptops, audio and wearables from trusted sellers.", href: "/c/phones", imageKey: await banner(catalog.banners.devices), placement: "hero", sortOrder: 0 },
  { eyebrow: "Home essentials", title: "Upgrade the whole house.", subtitle: "Appliances, cookware and everything in between.", href: "/c/appliances", imageKey: await banner(catalog.banners.home), placement: "hero", sortOrder: 1 },
  { eyebrow: "Stay powered", title: "Generators for every outage", subtitle: "Petrol and dual-fuel models.", href: "/c/generators", ctaLabel: "Explore", imageKey: await banner(pick("CAT RP5500")), placement: "promo", sortOrder: 2 },
  { eyebrow: "Make it comfy", title: "Sofas, beds and chairs", subtitle: "Refresh your space.", href: "/c/furniture", ctaLabel: "Shop furniture", imageKey: await banner(pick("Tufted Wingback")), placement: "promo", sortOrder: 3 },
]);
await db.insert(coupons).values({ code: "WELCOME10", kind: "percent", value: 10, minSpendCents: 2000, isPublic: true }).onConflictDoNothing();

await mkdir(".data", { recursive: true });
await writeFile(".data/seed-credentials.txt", `Demo seller accounts (development only)\n${emails.join("\n")}\nPassword: ${password}\n`);
console.log(`Seeded ${added} products across ${tree.length} categories. Demo seller logins: .data/seed-credentials.txt`);
process.exit(0);
