export const slugify = (input: string) =>
  input.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "item";

/** Only allow same-site relative redirects. */
export const safeNext = (next: unknown, fallback = "/account") =>
  typeof next === "string" && /^\/(?![/\\])[\w\-./?=&%]*$/.test(next) ? next : fallback;

export const fmtDate = (d: Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d) : "—";

export const mediaUrl = (key: string | null | undefined) => {
  if (!key) return "/placeholder.svg";
  const base = process.env.R2_PUBLIC_URL;
  return base ? `${base.replace(/\/$/, "")}/${key}` : `/media/${key}`;
};

export const label = (value: string) => value.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
