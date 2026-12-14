export const AD_SLOTS = {
  top_strip: { kind: "banner", label: "Strip under the header", where: "Every shop page except checkout" },
  home_tiles: { kind: "banner", label: "Home tiles", where: "Home, under the hero (up to 4)" },
  home_wide: { kind: "banner", label: "Home wide banner", where: "Home, middle of the page" },
  home_feed: { kind: "banner", label: "Home feed", where: "Home, between category sections" },
  listing_top: { kind: "banner", label: "Listing banner", where: "Category, search, deals and store pages" },
  product_page: { kind: "banner", label: "Product page banner", where: "Product page, under the buy box" },
  cart: { kind: "banner", label: "Cart banner", where: "Cart page" },
  account: { kind: "banner", label: "Account banner", where: "Customer account pages" },
  menu: { kind: "banner", label: "Mobile menu banner", where: "Inside the slide-out menu" },
  footer_wide: { kind: "banner", label: "Bottom banner", where: "Foot of most shopping pages" },
  promoted_rail: { kind: "product", label: "Promoted products row", where: "Home, product, cart and many other pages" },
  in_grid: { kind: "product", label: "Promoted card in grids", where: "Mixed into product lists, marked Ad" },
} as const;

export type AdSlot = keyof typeof AD_SLOTS;
export const SLOT_KEYS = Object.keys(AD_SLOTS) as [AdSlot, ...AdSlot[]];
