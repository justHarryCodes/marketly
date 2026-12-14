"use client";
import { useRef, useState } from "react";

/** Swipeable product photos with a counter and thumbnails. */
export function Gallery({ images, name }: { images: string[]; name: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const go = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: "smooth" });
  return (
    <div className="min-w-0 bg-white">
      <div className="relative">
        <div ref={strip} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
          onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {images.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt={`${name}, photo ${i + 1}`} loading={i ? "lazy" : "eager"} className="aspect-square w-full shrink-0 snap-start object-contain" />
          ))}
        </div>
        {images.length > 1 && <span className="absolute right-2 bottom-2 bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">{at + 1} / {images.length}</span>}
      </div>
      {images.length > 1 && (
        <div className="grid grid-cols-5 gap-0.5 p-0.5">
          {images.map((src, i) => (
            <button key={src} type="button" onClick={() => go(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === at}
              className={`cursor-pointer border-2 ${i === at ? "border-brand" : "border-line"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="aspect-square w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
