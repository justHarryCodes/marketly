// The mobile app's API. Changes go through the very same server actions as the website, so field
// filtering, sanitising, rate limits and business rules cannot drift apart.
import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { z, ZodError } from "zod";
import { db } from "@/db";
import { ads } from "@/db/schema";
import * as auth from "@/actions/auth";
import * as growth from "@/actions/growth";
import * as shop from "@/actions/shop";
import { quizData } from "@/components/savings-prompt";
import { currentUser, isStaffRole } from "@/lib/auth";
import { MAX_QTY, writeCart } from "@/lib/cart";
import { cached } from "@/lib/cache";
import { env } from "@/lib/env";
import { email, optional, UserError, uuid } from "@/lib/fields";
import type { FormState } from "@/lib/forms";
import * as read from "@/lib/mobile-read";
import { limitByIp, RateLimitError } from "@/lib/request";
import { destroySession, getSession, takeAppToken } from "@/lib/session";
import { lineKey } from "@/lib/variants";

type Body = Record<string, unknown>;
const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
class Unauthorized extends Error {}

const items = z.array(z.strictObject({ id: uuid, variant: uuid.optional(), qty: z.number().int().min(1).max(MAX_QTY) })).max(50);

/** JSON to the FormData the actions expect. Nested values are refused. */
function form(body: Body) {
  const data = new FormData();
  for (const [key, value] of Object.entries(body)) {
    if (value === false || value === null || value === undefined) continue;
    if (value === true) data.set(key, "on");
    else if (typeof value === "string" || typeof value === "number") data.set(key, String(value));
    else throw new UserError("The request contained unexpected data.");
  }
  return data;
}

const redirectTarget = (e: unknown) => {
  const digest = (e as { digest?: unknown })?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT") ? digest.split(";")[2] : null;
};

/** Runs an action and reports where it tried to send the browser, if anywhere. */
async function call(run: () => Promise<FormState | void>) {
  try {
    return { state: (await run()) ?? undefined, to: null };
  } catch (e) {
    const to = redirectTarget(e);
    if (to === null) throw e;
    return { state: undefined, to };
  }
}

function answer({ state, to }: Awaited<ReturnType<typeof call>>) {
  if (to?.startsWith("/login") || to?.startsWith("/two-factor")) throw new Unauthorized();
  return state?.error ? json({ error: state.error }, 400) : json({ message: state?.ok ?? "Done.", code: state?.link });
}

const action = (fn: (previous: FormState, data: FormData) => Promise<FormState>) => async (body: Body) =>
  answer(await call(() => fn(undefined, form(body))));

async function user() {
  const found = await currentUser();
  if (!found) throw new Unauthorized();
  return found;
}

async function signedIn() {
  const token = await takeAppToken();
  if (!token) throw new UserError("Could not sign in.");
  return json({ token });
}

async function signIn(body: Body) {
  const { code, ...credentials } = body;
  const result = await call(() => auth.login(undefined, form(credentials)));
  if (result.state?.error) return json({ error: result.state.error }, 400);
  const session = await getSession();
  if (!session || isStaffRole(session.user.role)) {
    await destroySession();
    return json({ error: "Staff accounts sign in on the website." }, 403);
  }
  if (result.to?.startsWith("/two-factor")) {
    if (!code) {
      await destroySession();
      return json({ needCode: true });
    }
    const second = await call(() => auth.verifySecondFactor(undefined, form({ code })));
    if (second.state?.error) {
      await destroySession();
      return json({ error: second.state.error, needCode: true }, 400);
    }
  }
  return signedIn();
}

async function register(body: Body) {
  const result = await call(() => auth.register(undefined, form(body)));
  return result.state?.error ? json({ error: result.state.error }, 400) : signedIn();
}

async function checkout(body: Body) {
  const { items: raw, ...fields } = body;
  const cart = items.min(1, "Your cart is empty.").parse(raw);
  // The website keeps carts in Redis; the app's cart is placed there just for this order.
  await writeCart(Object.fromEntries(cart.map((i) => [lineKey(i.id, i.variant), i.qty])));
  const result = await call(() => shop.checkout(undefined, form(fields)));
  const jar = await cookies();
  const order = jar.getAll().find((c) => c.name.startsWith("mk_order_"));
  for (const c of jar.getAll()) jar.delete(c.name);
  if (result.state?.error) return json({ error: result.state.error }, 400);
  if (!result.to || !order) throw new UserError("Could not start the payment.");
  return json({ number: order.name.slice("mk_order_".length), key: order.value, payUrl: new URL(result.to, env.appUrl).toString() });
}

const GET: Record<string, (params: URLSearchParams, rest: string[]) => Promise<unknown>> = {
  config: () => read.config(),
  home: () => read.home(),
  categories: () => read.categoryList(),
  products: (params) => read.listing(params),
  product: async (_, [slug]) => (slug && (await read.productPage(slug))) || null,
  cards: (params) => read.cardsById(z.array(uuid).max(30).parse((params.get("ids") ?? "").split(",").filter(Boolean))),
  quiz: () => cached("app:quiz", 300, quizData),
  order: async (params, [number]) => read.orderDetail(number ?? "", await currentUser(), params.get("key") ?? undefined),
  me: async () => read.me(await user()),
  "me/orders": async () => read.myOrders(await user()),
  "me/reviews": async () => read.myReviews(await user()),
  "me/wishlist": async () => read.myWishlist(await user()),
  "me/addresses": async () => read.myAddresses(await user()),
  "me/vouchers": async () => read.myVouchers(await user()),
  "me/inbox": async () => read.myInbox(await user()),
  "me/affiliate": async () => read.myAffiliate(await user()),
  "me/privacy": async () => read.myPrivacy(await user()),
};

const POST: Record<string, (body: Body) => Promise<NextResponse>> = {
  "auth/login": signIn,
  "auth/register": register,
  "auth/logout": async () => { await destroySession(); return json({ message: "Signed out." }); },
  "auth/forgot": action(auth.forgotPassword),
  quote: async (body) => {
    await limitByIp("quote", 120, 60);
    const data = z.strictObject({ items, coupon: optional(40), email: email.optional() }).parse(body);
    return json(await read.quote(data.items, data.coupon, data.email));
  },
  checkout,
  track: async (body) => {
    const result = await call(() => shop.trackOrder(undefined, form(body)));
    if (!result.to) return answer(result);
    const url = new URL(result.to, env.appUrl);
    return json({ number: url.pathname.split("/").pop(), key: url.searchParams.get("key") });
  },
  subscribe: action(shop.subscribe),
  support: action(shop.contactSupport),
  "quiz/start": action(growth.startQuiz),
  "quiz/finish": action(growth.finishQuiz),
  "me/profile": action(shop.saveProfile),
  "me/password": action(auth.changePassword),
  "me/verify": action(growth.verifyEmail),
  "me/verify/resend": action(growth.resendVerification),
  "me/return": action(shop.requestReturn),
  "me/review": action(shop.addReview),
  "me/wishlist": async (body) => answer(await call(() => shop.toggleWishlist(form(body)))),
  "me/addresses": action(shop.saveAddress),
  "me/addresses/delete": async (body) => answer(await call(() => shop.deleteAddress(form(body)))),
  "me/inbox": action(shop.replyToTicket),
  "me/affiliate/apply": action(growth.applyAffiliate),
  "me/affiliate/bank": action(growth.saveAffiliateBank),
  "me/affiliate/payout": action(growth.requestPayout),
  "me/preference": action(growth.setPreference),
  "me/delete": async (body) => {
    const result = await call(() => growth.deleteMyAccount(undefined, form(body)));
    if (result.to?.startsWith("/data-deletion")) return json({ message: "Your account has been deleted." });
    return answer(result);
  },
  ad: async (body) => {
    await limitByIp("ad-click", 60, 600);
    const { id } = z.strictObject({ id: uuid }).parse(body);
    await db.update(ads).set({ clicks: sql`${ads.clicks} + 1` }).where(eq(ads.id, id));
    return json({ message: "ok" });
  },
};

// Only for running the app in a web browser during development; phones do not use CORS.
function withCors(request: NextRequest, response: NextResponse) {
  const origin = request.headers.get("origin");
  if (!env.isProd && origin && /^http:\/\/localhost:\d+$/.test(origin)) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    response.headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}

async function handle(request: NextRequest, work: () => Promise<NextResponse>) {
  try {
    return withCors(request, await work());
  } catch (e) {
    if (e instanceof Unauthorized) return withCors(request, json({ error: "Please sign in." }, 401));
    if (e instanceof RateLimitError) return withCors(request, json({ error: e.message }, 429));
    if (e instanceof UserError) return withCors(request, json({ error: e.message }, 400));
    if (e instanceof ZodError) return withCors(request, json({ error: `${String(e.issues[0].path[0] ?? "Input")}: ${e.issues[0].message}` }, 400));
    const to = redirectTarget(e);
    if (to?.startsWith("/login") || to?.startsWith("/two-factor")) return withCors(request, json({ error: "Please sign in." }, 401));
    console.error("[mobile api]", e);
    return withCors(request, json({ error: "Something went wrong. Please try again." }, 500));
  }
}

type Context = { params: Promise<{ path: string[] }> };

async function get(request: NextRequest, { params }: Context) {
  const path = (await params).path;
  return handle(request, async () => {
    const joined = path.join("/");
    const name = Object.hasOwn(GET, joined) ? joined : path[0];
    if (!Object.hasOwn(GET, name)) return json({ error: "Not found" }, 404);
    await limitByIp("app-read", 300, 60);
    const data = await GET[name](request.nextUrl.searchParams, name === joined ? [] : path.slice(1));
    return data === null ? json({ error: "Not found" }, 404) : json(data);
  });
}

async function post(request: NextRequest, { params }: Context) {
  const name = (await params).path.join("/");
  return handle(request, async () => {
    if (!Object.hasOwn(POST, name)) return json({ error: "Not found" }, 404);
    if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "Send JSON." }, 415);
    const raw = await request.text();
    if (raw.length > 20_000) return json({ error: "Request too large." }, 413);
    let body: unknown;
    try { body = JSON.parse(raw || "{}"); } catch { return json({ error: "Invalid JSON." }, 400); }
    if (typeof body !== "object" || body === null || Array.isArray(body)) return json({ error: "Invalid JSON." }, 400);
    return POST[name](body as Body);
  });
}

export const OPTIONS = (request: NextRequest) => withCors(request, new NextResponse(null, { status: 204 }));
export { get as GET, post as POST };
