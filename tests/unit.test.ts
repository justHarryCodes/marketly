import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { cached } from "../src/lib/cache";
import { base32Encode, decryptBytes, encryptBytes, totpCode, verifyTotp } from "../src/lib/crypto";
import { csvCell } from "../src/lib/csv";
import { hashPassword, verifyPassword } from "../src/lib/password";
import { validWebhookSignature } from "../src/lib/payments";
import { renderEmail } from "../src/lib/email-template";
import { affiliateCommission, splitCommission, totals } from "../src/lib/pricing";
import { validSvixSignature } from "../src/lib/webhook-signature";
import { safeNext } from "../src/lib/util";

const key = Buffer.alloc(32, 7);

test("encryption round-trips and detects tampering", () => {
  const sealed = encryptBytes(Buffer.from("passport"), key);
  assert.equal(decryptBytes(sealed, key).toString(), "passport");
  sealed[sealed.length - 1] ^= 1;
  assert.throws(() => decryptBytes(sealed, key));
});

test("TOTP matches the RFC 6238 vector", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  assert.equal(totpCode(secret, 1), "287082");
  assert.equal(verifyTotp(secret, "287082", 59_000), 1);
  assert.equal(verifyTotp(secret, "287082", 600_000), null);
});

test("passwords are hashed with argon2id", async () => {
  const hash = await hashPassword("correct horse 42");
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await verifyPassword(hash, "correct horse 42"), true);
  assert.equal(await verifyPassword(hash, "wrong"), false);
});

test("totals apply free delivery and coupons without going negative", () => {
  const config = { shippingFeeCents: 999, freeShippingCents: 10000 };
  const base = { minSpendCents: 0, maxUses: null, usedCount: 0, expiresAt: null, active: true };
  const lines = [{ priceCents: 2000, quantity: 2 }];
  assert.deepEqual(totals(lines, config), { subtotal: 4000, discount: 0, shipping: 999, total: 4999 });
  assert.equal(totals(lines, config, { ...base, kind: "percent", value: 10 }).total, 4599);
  assert.equal(totals(lines, config, { ...base, kind: "amount", value: 999999 }).total, 999);
  assert.equal(totals(lines, config, { ...base, kind: "shipping", value: 0 }).total, 4000);
  assert.equal(totals(lines, config, { ...base, kind: "percent", value: 10, active: false }).discount, 0);
  assert.equal(totals([{ priceCents: 10000, quantity: 1 }], config).shipping, 0);
  assert.deepEqual(splitCommission(4000, 1000), { commission: 400, net: 3600 });
});

test("webhook signatures are verified", () => {
  const body = '{"event":"charge.success"}';
  const good = createHmac("sha512", "sk_test_x").update(body).digest("hex");
  assert.equal(validWebhookSignature(body, good, "sk_test_x"), true);
  assert.equal(validWebhookSignature(body + " ", good, "sk_test_x"), false);
  assert.equal(validWebhookSignature(body, null, "sk_test_x"), false);
});

test("redirects stay on this site and CSV cannot inject formulas", () => {
  assert.equal(safeNext("/checkout"), "/checkout");
  for (const bad of ["//evil.com", "https://evil.com", "/\\evil.com", "javascript:alert(1)", undefined]) {
    assert.equal(safeNext(bad), "/account");
  }
  assert.equal(csvCell("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
});

const forms = await import("../src/lib/fields");
const { hasMarkup, clean } = await import("../src/lib/sanitize");
const { recentlyConfirmed } = await import("../src/lib/step-up");

const formData = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};

test("script and markup are refused in text fields; ordinary symbols are allowed", () => {
  const field = forms.text(1, 200);
  for (const bad of ["<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "<svg/onload=x", "javascript:alert(1)", "<!-- x -->", "</p>"]) {
    assert.equal(field.safeParse(bad).success, false, bad);
  }
  for (const good of ["Size < 10 and > 5", "Tom & Jerry's \"best\"", "I love this <3", "Line one\nLine two"]) {
    assert.equal(field.safeParse(good).success, true, good);
  }
  assert.equal(hasMarkup("plain"), false);
  assert.equal(clean("ad\u0000min‮​"), "admin");
});

test("account forms reject extra, repeated or smuggled fields", () => {
  const shape = { name: forms.text(2, 80), email: forms.email };
  const ok: [string, string][] = [["name", "Ada"], ["email", "ada@example.test"], ["$ACTION_ID_abc", ""]];
  assert.deepEqual(forms.parseStrict(shape, formData(ok)), { name: "Ada", email: "ada@example.test" });
  for (const extra of [["role", "admin"], ["status", "active"], ["__proto__", "x"], ["constructor", "x"], ["email", "other@example.test"]] as [string, string][]) {
    assert.throws(() => forms.parseStrict(shape, formData([...ok, extra])), /unexpected data/, extra[0]);
  }
});

test("a 2FA code only unlocks admin changes for a short while", () => {
  const now = Date.now();
  assert.equal(recentlyConfirmed(new Date(now - 60_000), now), true);
  assert.equal(recentlyConfirmed(new Date(now - 16 * 60_000), now), false);
  assert.equal(recentlyConfirmed(null, now), false);
});

test("email content is escaped", () => {
  const { html } = renderEmail({ store: "S", heading: '<img src=x onerror="alert(1)">', paragraphs: ["a & b"] });
  assert.ok(!html.includes("<img src=x"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(html.includes("a &amp; b"));
});

test("email webhooks need a fresh, matching signature", () => {
  const secret = Buffer.from("test-webhook-secret").toString("base64");
  const now = 1_700_000_000_000;
  const stamp = String(now / 1000);
  const good = `v1,${createHmac("sha256", Buffer.from(secret, "base64")).update(`id1.${stamp}.{}`).digest("base64")}`;
  assert.ok(validSvixSignature(`whsec_${secret}`, "id1", stamp, "{}", good, now));
  assert.ok(!validSvixSignature(`whsec_${secret}`, "id1", stamp, '{"x":1}', good, now));
  assert.ok(!validSvixSignature(`whsec_${secret}`, "id1", stamp, "{}", good, now + 3600_000));
});

test("affiliate commission never exceeds the platform's own share", () => {
  assert.equal(affiliateCommission(10_000, 0, 500, 1000), 500);
  assert.equal(affiliateCommission(10_000, 800, 500, 1000), 200);
  assert.equal(affiliateCommission(10_000, 1500, 500, 1000), 0);
});

test("an old cache entry is answered at once and rebuilt once in the background", async () => {
  let loads = 0;
  let release = () => {};
  const gate = new Promise<void>((done) => { release = done; });
  const load = async () => {
    loads += 1;
    if (loads > 1) await gate;
    return loads;
  };
  const key = "test:swr";
  assert.equal(await cached(key, 0, load), 1);
  // Both are served the old value while a single rebuild is still running.
  assert.deepEqual(await Promise.all([cached(key, 0, load), cached(key, 0, load)]), [1, 1]);
  assert.equal(loads, 2);
  release();
  await new Promise((done) => setImmediate(done));
  assert.equal(await cached(key, 60, load), 2);
});


test("product options are checked like any other input", async () => {
  const { parseVariants, warrantyText, parseLineKey, lineKey } = await import("../src/lib/variants");
  const ok = parseVariants(JSON.stringify({ names: ["Colour", "Size"], rows: [{ values: ["Black", "M"], extra: "2.50", stock: "3" }] }));
  assert.deepEqual(ok.variants, [{ label: "Black / M", values: ["Black", "M"], extraCents: 250, stock: 3 }]);
  const bad = (rows: unknown, names = ["Colour"]) => assert.throws(() => parseVariants(JSON.stringify({ names, rows })));
  bad([{ values: ["<script>x</script>"], extra: "", stock: "1" }]);
  bad([{ values: ["Red"], extra: "-1", stock: "1" }]);
  bad([{ values: ["Red"], extra: "", stock: "-1" }]);
  bad([{ values: ["Red"], extra: "", stock: "1", priceCents: 1 }]);
  bad([{ values: ["Red"], extra: "", stock: "1" }, { values: ["red"], extra: "", stock: "1" }]);
  bad([]);
  assert.deepEqual(parseVariants(JSON.stringify({ names: [], rows: [] })), { names: [], variants: [] });
  assert.equal(warrantyText(24), "2-year warranty");
  assert.equal(warrantyText(6), "6-month warranty");
  assert.equal(warrantyText(null), null);
  assert.deepEqual(parseLineKey(lineKey("p", "v")), { productId: "p", variantId: "v" });
});

test("currency rates ignore anything that is not a code and a positive number", async () => {
  const { parseRates, tidyAmount, formatIn } = await import("../src/lib/currency");
  assert.deepEqual(parseRates("NGN=1550\n gbp = 0.79,USD=2,EUR=0,XX=3,<b>=1,GHS=-4"), [{ code: "NGN", rate: 1550 }, { code: "GBP", rate: 0.79 }]);
  assert.equal(tidyAmount(25, 1550), 39000);
  assert.equal(tidyAmount(25, 1), 25);
  assert.match(formatIn(1000, { code: "GBP", rate: 0.5 }), /5\.00/);
});

test("form line breaks are stored one way", async () => {
  const { clean } = await import("../src/lib/sanitize");
  assert.equal(clean("a\r\nb\rc\nd"), "a\nb\nc\nd");
});
