// Gives the demo catalogue example options, specifications and warranties so the screens can be seen filled in.
// Only touches seeded demo items that have none yet. These are made-up examples, not real product claims.
import "./load-env";
import { and, eq, like } from "drizzle-orm";
import { db } from "../src/db";
import { categories, productVariants, products } from "../src/db/schema";

type Choice = [values: string[], extra: number, stock: number];
type Sample = { specs?: [string, string][]; months?: number; names?: string[]; choices?: Choice[] };

const list = (values: string[], extra: number[] = []): Choice[] => values.map((v, i) => [[v], extra[i] ?? 0, 4 + ((i * 5) % 9)]);

function sample(name: string, category: string): Sample {
  const found = (pattern: RegExp) => pattern.exec(name)?.[1];
  const spec = (entries: [string, string | undefined | false][]) => entries.filter((e): e is [string, string] => !!e[1]);
  switch (category) {
    case "smartphones":
      return { months: 12, specs: [["Condition", "New"], ["SIM", "Dual SIM"], ["In the box", "Phone and charging cable"]], names: ["Storage"], choices: list(["128 GB", "256 GB", "512 GB"], [0, 80, 200]) };
    case "phone-cases":
      return { specs: spec([["Fits", found(/for (.+)$/)], ["Material", "TPU and polycarbonate"]]), names: ["Colour"], choices: list(["Clear", "Black", "Navy"]) };
    case "laptops":
      return { months: 12, specs: [["Condition", "New"], ["Operating system", name.includes("MacBook") ? "macOS" : "Windows 11"]], names: ["Memory"], choices: list(["16 GB", "32 GB"], [0, 150]) };
    case "desktops":
      return { months: 12, specs: [["Condition", "New"], ["Operating system", "Windows 11"]] };
    case "televisions":
      return { months: 24, specs: spec([["Screen size", found(/(\d+)-inch/) && `${found(/(\d+)-inch/)} inches`], ["Resolution", name.includes("4K") ? "4K Ultra HD" : name.includes("HD") && "HD"], ["Smart TV", /Smart|Roku|Android/.test(name) && "Yes"], ["In the box", "TV, remote, stand and power cable"]]) };
    case "audio":
      return name.includes("Headphones")
        ? { months: 12, specs: [["Connection", "Bluetooth"]], names: ["Colour"], choices: list(["Slate Blue", "Black", "White"]) }
        : { months: 12, specs: [["Connection", "Wireless"]] };
    case "gaming":
      return name.startsWith("Grand Theft") ? { specs: [["Platform", "PlayStation 5"], ["Format", "Disc"]] } : { months: 12, specs: [["Platform", "PlayStation 5"]] };
    case "watches":
      return { months: 12, specs: [["Water resistance", "Splash resistant"], ["In the box", "Watch and gift box"]] };
    case "chairs":
      return { months: 12, specs: [["Maximum load", "120 kg"], ["Assembly", "Required, tools included"]], ...(name.includes("Office") && { names: ["Colour"], choices: list(["Black", "Grey", "Blue"]) }) };
    case "bedroom":
      return { months: 12, specs: [["Assembly", "Required"]], ...(name.includes("Platform Bed") && { names: ["Size"], choices: list(["Double", "Queen", "King"], [0, 60, 130]) }) };
    case "living-room":
      return { months: 12, specs: [["Assembly", "Minimal"], ["Care", "Wipe with a damp cloth"]] };
    case "appliances":
      return { months: 24, specs: spec([["Power", found(/(\d+W)/)], ["Loading", found(/(Front|Top)-Load/) && `${found(/(Front|Top)-Load/)} load`], ["Voltage", "220-240 V"]]) };
    case "kitchen":
      return { months: 6, specs: spec([["Capacity", found(/(\d+ qt)/)], ["Care", "Follow the care leaflet"]]) };
    case "generators":
      return { months: 12, specs: spec([["Rated output", found(/([\d.,]+ ?(?:kVA|kW|W))/)], ["Fuel", name.includes("Dual-Fuel") ? "Petrol or gas" : "Petrol"], ["Starting", /Electric Start|Key-Start/.test(name) && "Electric start"]]) };
    case "fashion":
      return name.includes("Belt")
        ? { specs: [["Pack", "3 belts"]], names: ["Size"], choices: list(["M", "L", "XL"]) }
        : { specs: [["Fit", "Regular"], ["Care", "Machine wash cold"]], names: ["Size"], choices: list(["S", "M", "L", "XL", "XXL"], [0, 0, 0, 0, 3]) };
    default:
      return {};
  }
}

const demo = await db.select({ p: products, category: categories.slug }).from(products)
  .innerJoin(categories, eq(categories.id, products.categoryId))
  .where(like(products.description, "%This is demo catalogue text%"));

let filled = 0;
for (const { p, category } of demo) {
  if (p.specs.length || p.optionNames.length || p.warrantyMonths) continue;
  const s = sample(p.name, category);
  const choices = s.choices ?? [];
  await db.transaction(async (tx) => {
    if (choices.length) {
      await tx.insert(productVariants).values(choices.map(([values, extra, stock], position) => ({
        productId: p.id, label: values.join(" / "), values, extraCents: extra * 100, stock, position,
      })));
    }
    await tx.update(products).set({
      specs: (s.specs ?? []).map(([name, value]) => ({ name, value })),
      warrantyMonths: s.months ?? null,
      warrantyTerms: s.months ? "Sample wording: covers manufacturing faults. Replace with the seller's real terms." : null,
      ...(choices.length && { optionNames: s.names!, stock: choices.reduce((sum, c) => sum + c[2], 0) }),
    }).where(and(eq(products.id, p.id)));
  });
  filled++;
}
console.log(`Added sample details to ${filled} demo products.`);
process.exit(0);
