// Input rules, kept free of framework imports so they can be tested on their own.
import { z } from "zod";
import { clean, hasMarkup } from "./sanitize";

export class UserError extends Error {}

/**
 * For forms that touch accounts or personal data: the request must contain exactly the expected
 * text fields. Anything extra (say "role=admin"), repeated or uploaded is rejected outright.
 */
export function parseStrict<S extends z.ZodRawShape>(shape: S, form: FormData): z.output<z.ZodObject<S>> {
  const input: Record<string, string> = Object.create(null);
  for (const [key, value] of form.entries()) {
    if (key.startsWith("$ACTION")) continue; // added by Next.js itself
    if (!Object.hasOwn(shape, key) || key in input || typeof value !== "string") {
      throw new UserError("The form contained unexpected data. Reload the page and try again.");
    }
    input[key] = value;
  }
  return z.object(shape).parse({ ...input }) as z.output<z.ZodObject<S>>;
}

// Reusable field validators. All free text is cleaned and refused if it carries markup.
const safe = () => z.string().transform(clean).pipe(z.string().trim().refine((v) => !hasMarkup(v), "cannot contain HTML or code"));
export const text = (min = 1, max = 200) =>
  safe().pipe(z.string().min(min, min === 1 ? "is required" : `needs at least ${min} characters`).max(max, "is too long"));
export const optional = (max = 200) =>
  safe().pipe(z.string().max(max, "is too long")).optional().transform((v) => v || undefined);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email("is not a valid email"));
export const password = z.string().min(10, "needs at least 10 characters").max(128, "is too long")
  .refine((p) => /[a-z]/i.test(p) && /[^a-z]/i.test(p), "must mix letters with numbers or symbols")
  .refine((p) => !/^(password|qwerty|letmein|welcome|marketly|123456)/i.test(p), "is too easy to guess");
export const uuid = z.uuid("is invalid");
export const checkbox = z.string().optional().transform((v) => v === "on" || v === "true");
