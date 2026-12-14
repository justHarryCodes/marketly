import { unstable_rethrow } from "next/navigation";
import { z, ZodError } from "zod";
import { OrderError } from "./orders";
import { RateLimitError } from "./request";
import { UserError } from "./fields";
import { UploadError } from "./storage";

export type FormState = { error?: string; ok?: string; link?: string } | undefined;

export { checkbox, email, optional, parseStrict, password, text, UserError, uuid } from "./fields";

/** Wraps a server action so expected failures reach the form and others stay generic. */
export async function run(fn: () => Promise<FormState | void>): Promise<FormState> {
  try {
    return (await fn()) ?? { ok: "Saved." };
  } catch (e) {
    unstable_rethrow(e); // let redirect() / notFound() through
    if (e instanceof ZodError) {
      const issue = e.issues[0];
      const field = String(issue.path[0] ?? "Input").replace(/([A-Z])/g, " $1").toLowerCase();
      return { error: `${field.replace(/^\w/, (c) => c.toUpperCase())}: ${issue.message}` };
    }
    if (e instanceof UserError || e instanceof OrderError || e instanceof RateLimitError || e instanceof UploadError) {
      return { error: e.message };
    }
    console.error("[action]", e);
    return { error: "Something went wrong. Please try again." };
  }
}

export const parse = <T extends z.ZodType>(schema: T, form: FormData): z.output<T> => schema.parse(Object.fromEntries(form));

export async function fileBytes(form: FormData, name: string) {
  const files = form.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);
  return Promise.all(files.map(async (f) => {
    if (f.size > 8 * 1024 * 1024) throw new UploadError("Each file must be 8 MB or smaller.");
    return Buffer.from(await f.arrayBuffer());
  }));
}
