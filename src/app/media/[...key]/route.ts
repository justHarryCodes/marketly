import sharp from "sharp";
import { getObject } from "@/lib/storage";

// Serves public images when no R2 public domain is configured, and smaller copies for the mobile app.
// Only these widths are made, so nobody can ask the server to resize endlessly.
const WIDTHS = new Set([240, 480, 800]);
const KEEP = 600;
const small = new Map<string, Buffer>();

export async function GET(request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join("/");
  if (!/^(products|categories|banners|logos)\/[\w-]+\.webp$/.test(key)) return new Response("Not found", { status: 404 });
  const asked = Number(new URL(request.url).searchParams.get("w"));
  const width = WIDTHS.has(asked) ? asked : 0;

  let data: Buffer | null | undefined = width ? small.get(`${key}@${width}`) : undefined;
  if (!data) {
    data = await getObject("public", key);
    if (!data) return new Response("Not found", { status: 404 });
    if (width) {
      data = await sharp(data).resize(width, width, { fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
      if (small.size >= KEEP) small.delete(small.keys().next().value!);
      small.set(`${key}@${width}`, data);
    }
  }
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
