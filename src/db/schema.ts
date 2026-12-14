import { sql } from "drizzle-orm";
import {
  boolean, check, index, integer, jsonb, pgEnum, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at("created_at").notNull().defaultNow();

export const userRole = pgEnum("user_role", ["customer", "vendor", "staff", "admin"]);
export const userStatus = pgEnum("user_status", ["active", "suspended"]);
export const applicationStatus = pgEnum("application_status", ["pending", "approved", "rejected"]);
export const vendorStatus = pgEnum("vendor_status", ["active", "suspended"]);
export const kycStatus = pgEnum("kyc_status", ["not_required", "required", "submitted", "verified", "rejected"]);
export const productStatus = pgEnum("product_status", ["draft", "pending", "active", "rejected", "archived"]);
export const orderStatus = pgEnum("order_status", ["pending_payment", "paid", "processing", "completed", "cancelled", "refunded"]);
export const fulfillmentStatus = pgEnum("fulfillment_status", ["pending", "processing", "shipped", "delivered", "cancelled"]);
export const paymentStatus = pgEnum("payment_status", ["initiated", "succeeded", "failed", "refunded"]);
export const returnStatus = pgEnum("return_status", ["requested", "approved", "rejected", "refunded"]);
export const ticketStatus = pgEnum("ticket_status", ["open", "pending", "closed"]);
export const payoutStatus = pgEnum("payout_status", ["requested", "paid", "rejected"]);
export const couponKind = pgEnum("coupon_kind", ["percent", "amount", "shipping"]);
export const reviewStatus = pgEnum("review_status", ["published", "hidden"]);

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("customer"),
  status: userStatus("status").notNull().default("active"),
  totpSecret: text("totp_secret"), // AES-GCM encrypted
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  totpLastStep: integer("totp_last_step"),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  lastLoginAt: at("last_login_at"),
  emailVerifiedAt: at("email_verified_at"),
  createdAt: createdAt(),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mfaVerified: boolean("mfa_verified").notNull().default(false),
  confirmedAt: at("confirmed_at"), // last time a 2FA code was entered; admin changes need a recent one
  userAgent: text("user_agent"),
  ip: text("ip"),
  expiresAt: at("expires_at").notNull(),
  createdAt: createdAt(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const authTokens = pgTable("auth_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  purpose: text("purpose").notNull(), // password_reset | vendor_invite
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  applicationId: uuid("application_id").references(() => vendorApplications.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(),
  usedAt: at("used_at"),
  createdAt: createdAt(),
});

export const vendorApplications = pgTable("vendor_applications", {
  id: id(),
  businessName: text("business_name").notNull(),
  contactName: text("contact_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  country: text("country").notNull(),
  sector: text("sector").notNull(),
  website: text("website"),
  description: text("description").notNull(),
  registrationNumber: text("registration_number"),
  status: applicationStatus("status").notNull().default("pending"),
  requiresKyc: boolean("requires_kyc").notNull().default(false),
  reviewNote: text("review_note"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: at("reviewed_at"),
  createdAt: createdAt(),
}, (t) => [index("applications_status_idx").on(t.status, t.createdAt)]);

export const vendors = pgTable("vendors", {
  id: id(),
  ownerId: uuid("owner_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  applicationId: uuid("application_id").references(() => vendorApplications.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description").notNull().default(""),
  logoKey: text("logo_key"),
  status: vendorStatus("status").notNull().default("active"),
  kycStatus: kycStatus("kyc_status").notNull().default("not_required"),
  kycNote: text("kyc_note"),
  commissionBps: integer("commission_bps"), // null = platform default
  payoutDetails: text("payout_details"), // AES-GCM encrypted
  createdAt: createdAt(),
});

export const kycDocuments = pgTable("kyc_documents", {
  id: id(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
  docType: text("doc_type").notNull(),
  storageKey: text("storage_key").notNull(), // private bucket, encrypted
  mimeType: text("mime_type").notNull(),
  createdAt: createdAt(),
});

export const categories = pgTable("categories", {
  id: id(),
  parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description").notNull().default(""),
  imageKey: text("image_key"),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const products = pgTable("products", {
  id: id(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
  categoryId: uuid("category_id").notNull().references(() => categories.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  brand: text("brand"),
  description: text("description").notNull(),
  priceCents: integer("price_cents").notNull(),
  compareAtCents: integer("compare_at_cents"),
  stock: integer("stock").notNull().default(0),
  images: jsonb("images").$type<string[]>().notNull().default([]),
  specs: jsonb("specs").$type<{ name: string; value: string }[]>().notNull().default([]),
  optionNames: jsonb("option_names").$type<string[]>().notNull().default([]), // e.g. ["Colour", "Size"]; empty = no variants
  warrantyMonths: integer("warranty_months"), // null = no warranty stated
  warrantyTerms: text("warranty_terms"),
  status: productStatus("status").notNull().default("pending"),
  rejectionReason: text("rejection_reason"),
  featured: boolean("featured").notNull().default(false),
  soldCount: integer("sold_count").notNull().default(0),
  ratingSum: integer("rating_sum").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [
  index("products_category_idx").on(t.categoryId, t.status),
  index("products_vendor_idx").on(t.vendorId),
  index("products_search_idx").using("gin", sql`to_tsvector('english', ${t.name} || ' ' || coalesce(${t.brand}, '') || ' ' || ${t.description})`),
  check("products_stock_nonneg", sql`${t.stock} >= 0`),
  check("products_price_pos", sql`${t.priceCents} > 0`),
]);

/** One buyable combination. While a product has variants, products.stock is the sum of the active ones. */
export const productVariants = pgTable("product_variants", {
  id: id(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  label: text("label").notNull(), // "Black / XL"
  values: jsonb("values").$type<string[]>().notNull(),
  extraCents: integer("extra_cents").notNull().default(0), // added to the product's current price
  stock: integer("stock").notNull().default(0),
  position: integer("position").notNull().default(0),
  active: boolean("active").notNull().default(true), // removed variants are kept for past orders
}, (t) => [
  uniqueIndex("product_variants_label_idx").on(t.productId, t.label),
  check("product_variants_stock_nonneg", sql`${t.stock} >= 0`),
  check("product_variants_extra_nonneg", sql`${t.extraCents} >= 0`),
]);

export const addresses = pgTable("addresses", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  phone: text("phone").notNull(),
  line1: text("line1").notNull(),
  city: text("city").notNull(),
  region: text("region").notNull(),
  country: text("country").notNull(),
  createdAt: createdAt(),
}, (t) => [index("addresses_user_idx").on(t.userId)]);

export type ShippingAddress = {
  fullName: string; phone: string; line1: string; city: string; region: string; country: string;
};

export const orders = pgTable("orders", {
  id: id(),
  seq: serial("seq").notNull(),
  number: text("number").notNull().unique(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), // null = guest
  email: text("email").notNull(),
  shipping: jsonb("shipping").$type<ShippingAddress>().notNull(),
  status: orderStatus("status").notNull().default("pending_payment"),
  currency: text("currency").notNull(),
  subtotalCents: integer("subtotal_cents").notNull(),
  discountCents: integer("discount_cents").notNull().default(0),
  shippingCents: integer("shipping_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull(),
  couponCode: text("coupon_code"),
  affiliateId: uuid("affiliate_id").references((): AnyPgColumn => affiliates.id, { onDelete: "set null" }),
  affiliateCommissionCents: integer("affiliate_commission_cents").notNull().default(0),
  campaignId: uuid("campaign_id").references((): AnyPgColumn => campaigns.id, { onDelete: "set null" }),
  adminNote: text("admin_note"),
  expiresAt: at("expires_at"),
  paidAt: at("paid_at"),
  createdAt: createdAt(),
}, (t) => [
  index("orders_user_idx").on(t.userId),
  index("orders_status_idx").on(t.status, t.createdAt),
  index("orders_email_idx").on(t.email),
]);

/** One row per vendor per order: what each tenant sees and ships. */
export const fulfillments = pgTable("fulfillments", {
  id: id(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "restrict" }),
  status: fulfillmentStatus("status").notNull().default("pending"),
  subtotalCents: integer("subtotal_cents").notNull(),
  commissionCents: integer("commission_cents").notNull(),
  netCents: integer("net_cents").notNull(),
  tracking: text("tracking"),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("fulfillments_order_vendor_idx").on(t.orderId, t.vendorId),
  index("fulfillments_vendor_idx").on(t.vendorId, t.status),
]);

export const orderItems = pgTable("order_items", {
  id: id(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  fulfillmentId: uuid("fulfillment_id").notNull().references(() => fulfillments.id, { onDelete: "cascade" }),
  productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  image: text("image"),
  variantId: uuid("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
  warrantyMonths: integer("warranty_months"), // as promised at the time of sale
  priceCents: integer("price_cents").notNull(),
  quantity: integer("quantity").notNull(),
}, (t) => [index("order_items_order_idx").on(t.orderId)]);

export const payments = pgTable("payments", {
  id: id(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  reference: text("reference").notNull().unique(),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull(),
  status: paymentStatus("status").notNull().default("initiated"),
  createdAt: createdAt(),
});

export const ledgerEntries = pgTable("ledger_entries", {
  id: id(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "restrict" }),
  kind: text("kind").notNull(), // sale | refund | payout | payout_reversal
  amountCents: integer("amount_cents").notNull(),
  refId: uuid("ref_id").notNull(), // fulfillment or payout id
  createdAt: createdAt(),
}, (t) => [uniqueIndex("ledger_unique_idx").on(t.kind, t.refId), index("ledger_vendor_idx").on(t.vendorId)]);

export const payouts = pgTable("payouts", {
  id: id(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "restrict" }),
  amountCents: integer("amount_cents").notNull(),
  status: payoutStatus("status").notNull().default("requested"),
  reference: text("reference"),
  createdAt: createdAt(),
  resolvedAt: at("resolved_at"),
});

export const coupons = pgTable("coupons", {
  id: id(),
  code: text("code").notNull().unique(),
  kind: couponKind("kind").notNull(),
  value: integer("value").notNull(), // percent (1-90) or cents
  minSpendCents: integer("min_spend_cents").notNull().default(0),
  maxUses: integer("max_uses"),
  usedCount: integer("used_count").notNull().default(0),
  expiresAt: at("expires_at"),
  active: boolean("active").notNull().default(true),
  isPublic: boolean("is_public").notNull().default(false), // listed on customers' Vouchers page
  email: text("email"), // set = only this email address may use it
  createdAt: createdAt(),
});

export const reviews = pgTable("reviews", {
  id: id(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  body: text("body").notNull(),
  status: reviewStatus("status").notNull().default("published"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("reviews_user_product_idx").on(t.productId, t.userId), check("reviews_rating_range", sql`${t.rating} between 1 and 5`)]);

export const wishlist = pgTable("wishlist", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.productId] })]);

export const returnRequests = pgTable("return_requests", {
  id: id(),
  fulfillmentId: uuid("fulfillment_id").notNull().unique().references(() => fulfillments.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  status: returnStatus("status").notNull().default("requested"),
  adminNote: text("admin_note"),
  createdAt: createdAt(),
});

export const tickets = pgTable("tickets", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  email: text("email").notNull(),
  name: text("name").notNull(),
  subject: text("subject").notNull(),
  status: ticketStatus("status").notNull().default("open"),
  createdAt: createdAt(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

export const ticketMessages = pgTable("ticket_messages", {
  id: id(),
  ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  fromStaff: boolean("from_staff").notNull().default(false),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

export const customerNotes = pgTable("customer_notes", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

export const banners = pgTable("banners", {
  id: id(),
  eyebrow: text("eyebrow").notNull().default(""),
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull().default(""),
  ctaLabel: text("cta_label").notNull().default("Shop now"),
  href: text("href").notNull(),
  imageKey: text("image_key"),
  placement: text("placement").notNull().default("hero"), // hero | promo
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** The marketing consent list: only confirmed, not unsubscribed rows may be sent promotions. */
export const newsletter = pgTable("newsletter", {
  email: text("email").primaryKey(),
  token: text("token").notNull().unique().default(sql`replace(gen_random_uuid()::text, '-', '')`), // confirm / unsubscribe links
  source: text("source").notNull().default("footer"),
  confirmedAt: at("confirmed_at"),
  unsubscribedAt: at("unsubscribed_at"),
  createdAt: createdAt(),
});

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  actorEmail: text("actor_email").notNull(),
  action: text("action").notNull(),
  target: text("target"),
  meta: jsonb("meta"),
  ip: text("ip"),
  createdAt: createdAt(),
}, (t) => [index("audit_created_idx").on(t.createdAt)]);

/** In-store advertising. The slot (see lib/ad-slots) decides whether it is a banner or a promoted product. */
export const ads = pgTable("ads", {
  id: id(),
  name: text("name").notNull(), // internal campaign name
  slot: text("slot").notNull(),
  title: text("title").notNull().default(""),
  subtitle: text("subtitle").notNull().default(""),
  ctaLabel: text("cta_label").notNull().default("Shop now"),
  href: text("href").notNull().default("/"),
  imageKey: text("image_key"),
  productId: uuid("product_id").references(() => products.id, { onDelete: "cascade" }),
  startsAt: at("starts_at"),
  endsAt: at("ends_at"),
  active: boolean("active").notNull().default(true),
  priority: integer("priority").notNull().default(0),
  impressions: integer("impressions").notNull().default(0),
  clicks: integer("clicks").notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index("ads_slot_idx").on(t.slot, t.active)]);

/** Sales events such as Black Friday: shortlisted products carry the label, and optionally a sale price. */
export const deals = pgTable("deals", {
  id: id(),
  name: text("name").notNull(),
  label: text("label").notNull().default("Black Friday"),
  startsAt: at("starts_at").notNull(),
  endsAt: at("ends_at").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const dealItems = pgTable("deal_items", {
  dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  priceCents: integer("price_cents"), // null = label only
}, (t) => [
  primaryKey({ columns: [t.dealId, t.productId] }),
  index("deal_items_product_idx").on(t.productId),
  check("deal_items_price_positive", sql`${t.priceCents} is null or ${t.priceCents} > 0`),
]);

export const leadQuestions = pgTable("lead_questions", {
  id: id(),
  prompt: text("prompt").notNull(),
  options: jsonb("options").$type<string[]>().notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const leads = pgTable("leads", {
  id: id(),
  email: text("email").notNull().unique(),
  perk: text("perk").notNull(), // delivery | discount
  interest: text("interest"), // category slug
  answers: jsonb("answers").$type<{ question: string; answer: string }[]>().notNull().default([]),
  status: text("status").notNull().default("new"), // new | contacted | converted | closed
  note: text("note"),
  couponCode: text("coupon_code"),
  verifiedAt: at("verified_at"),
  createdAt: createdAt(),
}, (t) => [index("leads_created_idx").on(t.createdAt)]);

export const campaigns = pgTable("campaigns", {
  id: id(),
  name: text("name").notNull(),
  subject: text("subject").notNull(),
  heading: text("heading").notNull(),
  body: text("body").notNull(),
  segment: text("segment").notNull().default("all"),
  productIds: jsonb("product_ids").$type<string[]>().notNull().default([]),
  couponCode: text("coupon_code"),
  status: text("status").notNull().default("draft"), // draft | sending | sent
  clicks: integer("clicks").notNull().default(0),
  sentAt: at("sent_at"),
  createdAt: createdAt(),
});

export const campaignSends = pgTable("campaign_sends", {
  campaignId: uuid("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  status: text("status").notNull().default("pending"), // pending | sending | sent | failed | skipped
}, (t) => [primaryKey({ columns: [t.campaignId, t.email] }), index("campaign_sends_status_idx").on(t.campaignId, t.status)]);

export const affiliates = pgTable("affiliates", {
  id: id(),
  userId: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  code: text("code").notNull().unique(),
  status: text("status").notNull().default("pending"), // pending | approved | rejected | suspended
  channel: text("channel").notNull(),
  about: text("about").notNull(),
  commissionBps: integer("commission_bps"), // null = programme default
  payoutDetails: text("payout_details"), // AES-GCM encrypted
  clicks: integer("clicks").notNull().default(0),
  createdAt: createdAt(),
});

export const affiliateLedger = pgTable("affiliate_ledger", {
  id: id(),
  affiliateId: uuid("affiliate_id").notNull().references(() => affiliates.id, { onDelete: "restrict" }),
  orderId: uuid("order_id"),
  kind: text("kind").notNull(), // commission | reversal | payout | payout_reversal
  amountCents: integer("amount_cents").notNull(),
  refId: uuid("ref_id").notNull(), // order, shipment or payout id
  createdAt: createdAt(),
}, (t) => [uniqueIndex("affiliate_ledger_unique_idx").on(t.kind, t.refId), index("affiliate_ledger_affiliate_idx").on(t.affiliateId)]);

export const affiliatePayouts = pgTable("affiliate_payouts", {
  id: id(),
  affiliateId: uuid("affiliate_id").notNull().references(() => affiliates.id, { onDelete: "restrict" }),
  amountCents: integer("amount_cents").notNull(),
  status: payoutStatus("status").notNull().default("requested"),
  reference: text("reference"),
  createdAt: createdAt(),
  resolvedAt: at("resolved_at"),
});

export const deletionRequests = pgTable("deletion_requests", {
  id: id(),
  email: text("email").notNull(),
  details: text("details"),
  status: text("status").notNull().default("pending"), // pending | completed | rejected
  createdAt: createdAt(),
  resolvedAt: at("resolved_at"),
});
