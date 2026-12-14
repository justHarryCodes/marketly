import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { decryptBytes, encryptBytes, randomToken } from "./crypto";

// Cloudflare R2 when configured, local disk otherwise. Public media and private ID
// documents live in separate buckets/folders and private files are encrypted by us.
const r2 = () => {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) return null;
  return new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  });
};

type Scope = "public" | "private";
const bucket = (scope: Scope) => {
  const name = scope === "public" ? process.env.R2_PUBLIC_BUCKET : process.env.R2_PRIVATE_BUCKET;
  if (!name) throw new Error(`R2 ${scope} bucket is not configured`);
  return name;
};

const root = () => path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR || ".data/storage");

function localPath(scope: Scope, key: string) {
  const base = path.join(/*turbopackIgnore: true*/ root(), scope);
  const full = path.resolve(/*turbopackIgnore: true*/ base, key);
  if (!full.startsWith(base + path.sep)) throw new Error("Invalid storage key");
  return full;
}

async function put(scope: Scope, key: string, body: Buffer, contentType: string) {
  const client = r2();
  if (client) {
    await client.send(new PutObjectCommand({
      Bucket: bucket(scope), Key: key, Body: body, ContentType: contentType,
      CacheControl: scope === "public" ? "public, max-age=31536000, immutable" : "no-store",
    }));
    return;
  }
  const file = localPath(scope, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

export async function getObject(scope: Scope, key: string): Promise<Buffer | null> {
  const client = r2();
  try {
    if (client) {
      const res = await client.send(new GetObjectCommand({ Bucket: bucket(scope), Key: key }));
      return Buffer.from(await res.Body!.transformToByteArray());
    }
    return await readFile(localPath(scope, key));
  } catch {
    return null;
  }
}

export async function removeObject(scope: Scope, key: string) {
  const client = r2();
  if (client) await client.send(new DeleteObjectCommand({ Bucket: bucket(scope), Key: key }));
  else await unlink(localPath(scope, key)).catch(() => {});
}

export class UploadError extends Error {}
const MAX_BYTES = 8 * 1024 * 1024;

/** Decodes and re-encodes every image: strips EXIF/GPS data and any embedded payload. */
export async function saveImage(input: Buffer, folder: "products" | "categories" | "banners" | "logos") {
  if (input.length > MAX_BYTES) throw new UploadError("Images must be 8 MB or smaller.");
  let out: Buffer;
  try {
    const image = sharp(input, { limitInputPixels: 40_000_000 });
    const meta = await image.metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) throw new Error("format");
    out = await image.rotate().resize(1200, 1200, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new UploadError("Upload a valid JPG, PNG or WebP image.");
  }
  const key = `${folder}/${randomToken(16)}.webp`;
  await put("public", key, out, "image/webp");
  return key;
}

export async function saveDocument(input: Buffer, vendorId: string) {
  if (input.length === 0 || input.length > MAX_BYTES) throw new UploadError("Documents must be 8 MB or smaller.");
  let mime: string;
  let body = input;
  if (input.subarray(0, 5).toString("latin1") === "%PDF-") mime = "application/pdf";
  else {
    try {
      body = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().jpeg({ quality: 90 }).toBuffer();
      mime = "image/jpeg";
    } catch {
      throw new UploadError("Upload a PDF, JPG or PNG file.");
    }
  }
  const key = `kyc/${vendorId}/${randomToken(16)}.bin`;
  await put("private", key, encryptBytes(body), "application/octet-stream");
  return { key, mime };
}

export async function readDocument(key: string) {
  const data = await getObject("private", key);
  return data ? decryptBytes(data) : null;
}
