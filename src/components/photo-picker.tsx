"use client";
import { ArrowLeft, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MAX_PRODUCT_IMAGES } from "@/lib/images";

type Photo = { file: File; url: string };

/** Phone photos are often several MB each, so they are shrunk before upload. The server re-encodes them again. */
async function shrink(file: File) {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // transparent PNGs would otherwise turn black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
  } catch {
    return file; // the server rejects anything that is not a real image
  }
}

export function PhotoPicker({ existing }: { existing: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [note, setNote] = useState("");

  // The real file input is what gets submitted, so keep it in step with the previews.
  const apply = (next: Photo[]) => {
    const data = new DataTransfer();
    next.forEach((p) => data.items.add(p.file));
    if (input.current) input.current.files = data.files;
    setPhotos(next);
  };

  // A successful save resets the form; clear the previews with it.
  useEffect(() => {
    const form = input.current?.form;
    const clear = () => setPhotos([]);
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  async function add(list: FileList | null) {
    const picked = [...(list ?? [])];
    const room = MAX_PRODUCT_IMAGES - photos.length;
    setNote(picked.length > room ? `Only ${MAX_PRODUCT_IMAGES} photos are allowed, so some were left out.` : "");
    const added = await Promise.all(picked.slice(0, room).map(async (f) => {
      const file = await shrink(f);
      return { file, url: URL.createObjectURL(file) };
    }));
    apply([...photos, ...added]);
  }

  return (
    <div className="field sm:col-span-2">
      <label htmlFor="product-images">Add photos</label>
      <input id="product-images" ref={input} type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple className="input" onChange={(e) => add(e.target.files)} />
      <span className="hint">Up to {MAX_PRODUCT_IMAGES} photos per product{existing ? ` (${existing} saved now)` : ""}. Location data is removed automatically.</span>
      {note && <span role="status" className="text-xs text-brand">{note}</span>}
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <li key={p.url} className="grid gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`New photo ${i + 1}`} className="size-20 border border-line object-cover" />
              <span className="flex justify-between">
                <button type="button" disabled={i === 0} aria-label={`Move photo ${i + 1} earlier`} className="cursor-pointer p-1 disabled:opacity-30"
                  onClick={() => apply(photos.map((x, j) => (j === i - 1 ? p : j === i ? photos[i - 1] : x)))}><ArrowLeft className="size-4" aria-hidden /></button>
                <button type="button" aria-label={`Remove photo ${i + 1}`} className="cursor-pointer p-1 text-brand"
                  onClick={() => apply(photos.filter((_, j) => j !== i))}><X className="size-4" aria-hidden /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
