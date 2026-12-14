# Marketly web

Multi-vendor, multi-category marketplace: Next.js 16, PostgreSQL, Redis, Cloudflare R2, Paystack.

## Run locally (no Docker needed)

Needs Node 22. Run in PowerShell from `eweb`.

```powershell
npm install
```

Copy `.env.example` to `.env` and set `ENCRYPTION_KEY` (the file shows the command). Then, in one terminal:

```powershell
npm run db:local
```

In a second terminal:

```powershell
npm run db:migrate
```

```powershell
npm run db:seed
```

```powershell
npm run admin:create -- you@example.com
```

```powershell
npm run dev
```

Open http://localhost:30002. The admin command prints a one-time password; the first sign-in asks you to set up an authenticator app, then opens `/admin`. Demo seller logins are written to `.data/seed-credentials.txt`.

After pulling in new changes, run `npm run db:migrate` again before starting the app.

Optional sample content: `npm run db:sample-ads` and `npm run db:sample-sale` (a 7-day Black Friday sale; switch it off in Admin → Black Friday). `npm run db:sample-options` gives the demo products example sizes, colours, specifications and warranties; they are made up, so replace them before selling.

Without configuration: payments are simulated, files are stored in `.data/storage`, emails are printed in the dev server terminal, and an in-memory store stands in for Redis.

## Run with Docker

Fill in `.env` (`APP_URL`, `ENCRYPTION_KEY`, `CRON_SECRET`, `POSTGRES_PASSWORD`, `APP_DB_PASSWORD` (the app's own limited database login), `REDIS_PASSWORD`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`), then:

```powershell
docker compose up -d --build
```

Demo data (optional, uses `../assets`):

```powershell
docker compose --profile demo run --rm seed
```

The app listens on `127.0.0.1:3000` only. Put a TLS proxy or Cloudflare Tunnel in front. To try the stack without real payments set `PAYMENT_PROVIDER=test` and `ALLOW_TEST_PAYMENTS=true`.

## Going live

1. **Paystack**: set `PAYMENT_PROVIDER=paystack` and `PAYSTACK_SECRET_KEY`. In the Paystack dashboard set the webhook to `https://your-domain/api/payments/webhook`. Set `NEXT_PUBLIC_CURRENCY` to a currency your account accepts (for example `NGN`) before building, and re-enter product prices in that currency.
2. **Cloudflare R2**: create two buckets, one public (give it a custom domain) and one private (no public access). Fill in the `R2_*` variables.
3. **Email**: verify your domain in Resend, set `RESEND_API_KEY` and `MAIL_FROM` (or `SMTP_URL`). Without one, production sends nothing. In Resend add a webhook to `https://your-domain/api/email/webhook` for `email.bounced` and `email.complained`, and set `RESEND_WEBHOOK_SECRET`.
4. Back up PostgreSQL and keep `ENCRYPTION_KEY` safe. Losing it makes 2FA secrets, payout details and ID documents unreadable.
5. Replace the demo catalogue, descriptions and images with content you have the right to use.
6. Enter your business name, address and country in Admin → Privacy requests, and have a lawyer check the Terms and Privacy pages for the places you trade in.

## How it works

| Who | What they can do |
| --- | --- |
| Visitor | Browse, search, cart, guest checkout, track order, apply to sell |
| Customer | Orders, wishlist, addresses, reviews (delivered items), returns, optional 2FA |
| Seller | Own products, own shipments, earnings and payouts, ID upload |
| Staff | Orders, products, categories, applications, sellers, customers, support, marketing, reviews |
| Admin | Everything above plus refunds, payouts, commission, settings, staff, audit log |

**Seller onboarding**: apply at `/sell`, staff approve (optionally requiring ID), a single-use invitation valid for 7 days is issued, the seller creates the account. There is no other way to become a seller.

**Money**: every payment goes to the platform account. Each order is split per seller with commission recorded. A seller's share is credited when staff confirm delivery. Payouts are bank transfers you send yourself and then record.

**Black Friday**: admins create a sale with start and end times in Admin → Black Friday, then add products or a whole category (a price, a percentage off, or the tag only). The sale price is what checkout charges, and seller earnings are worked out from it.

**Leads**: new visitors are asked a few questions and can unlock a single-use voucher with an emailed code. Promotional email needs a separate tick. Manage questions and rewards in Admin → Leads.

**Campaigns**: Admin → Email campaigns sends to confirmed subscribers only, with one-click unsubscribe, and shows clicks and orders. Large lists are finished by the cron call below.

**Affiliates**: customers apply in their account; staff approve. Commission is paid out of the marketplace's share after delivery and reversed on refunds. Payouts are bank transfers you send and record.

**Unpaid orders** hold stock for 30 minutes. `POST /api/cron/expire` with `Authorization: Bearer $CRON_SECRET` releases them (Docker Compose does this every 5 minutes).

## Options, warranty and currencies

- **Options** (colour, size, storage…): up to two per product, entered in the seller or admin product form. Each combination has its own stock and an optional extra price on top of the main price. Sale prices apply to the main price, then the extra is added.
- **Specifications and warranty**: specifications are `Name: value` lines. Warranty is a number of months plus optional terms; what was promised is stored on each order.
- **Currencies**: shoppers can view prices in other currencies, set in Admin → Settings as `CODE=amount for 1 store unit`. This is for viewing only. Orders are charged, recorded and paid out in the store currency (`NEXT_PUBLIC_CURRENCY`). The starting rates are rough and do not update by themselves.

## Security

- Argon2id passwords; hashed, revocable session tokens in httpOnly cookies; mandatory TOTP for staff
- Redis rate limits on sign-in, 2FA, checkout, uploads, forms and order tracking
- Nonce-based Content Security Policy, HSTS, framing blocked; Server Actions check request origin
- Prices, stock, discounts and payment status decided on the server; webhook signature checked and payment re-verified
- Tenant isolation: seller queries are scoped by the vendor taken from the session
- Uploaded images re-encoded (metadata stripped); ID documents AES-256-GCM encrypted, staff-only, access logged
- Admin and staff changes need an authenticator code entered within the last 15 minutes
- Account forms accept only their own fields; text containing HTML or script is refused
- Audit log and seller ledger cannot be edited or deleted (database triggers); in Docker the app's database login cannot change the schema
- Customers can download their own data from their profile
- Docker: non-root, read-only filesystem, database and Redis on an internal network

No system is "unhackable". Before handling real money, have an independent penetration test and put Cloudflare's WAF and bot protection in front. Set `TRUSTED_PROXY_HOPS` to match your proxies, or IP rate limits can be bypassed.

## Tests

```powershell
npm test
```

With `npm run db:local` running (stock, payment, tenant and coupon rules):

```powershell
npm run test:db
```

## Mobile app

`../emobile` uses `/api/mobile/...`, which runs the same checks and actions as the website. App sign-ins use a bearer token and are limited to customers and sellers.

Shared catalogue data (home, listings, product pages, categories, settings) is cached in Redis for 30 seconds to 5 minutes and cleared when an admin or seller makes a change. Free-text search and anything personal is not cached. Without `REDIS_URL`, local development uses an in-memory stand-in.
