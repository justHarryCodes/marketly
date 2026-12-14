import "./load-env";
import { eq } from "drizzle-orm";
import { db } from "../src/db";
import { users } from "../src/db/schema";
import { randomToken } from "../src/lib/crypto";
import { hashPassword } from "../src/lib/password";

const email = (process.env.ADMIN_EMAIL ?? process.argv[2] ?? "").trim().toLowerCase();
if (!email.includes("@")) {
  console.error("Usage: npm run admin:create -- you@example.com   (or set ADMIN_EMAIL)");
  process.exit(1);
}
const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
if (existing) {
  console.log(`An account for ${email} already exists. Nothing changed.`);
} else {
  const password = process.env.ADMIN_PASSWORD || randomToken(15);
  if (password.length < 12) { console.error("ADMIN_PASSWORD needs at least 12 characters."); process.exit(1); }
  await db.insert(users).values({ email, name: process.env.ADMIN_NAME || "Store Admin", role: "admin", passwordHash: await hashPassword(password) });
  console.log(`Admin created: ${email}`);
  if (!process.env.ADMIN_PASSWORD) console.log(`One-time password (save it now): ${password}`);
  console.log("You will set up two-factor authentication at first sign-in.");
}
process.exit(0);
