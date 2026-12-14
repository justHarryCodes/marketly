"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Slides away while the shopper scrolls down and comes back as soon as they scroll up.
 * It moves with `top` rather than a transform, so nothing inside is re-positioned.
 * `--header-offset` lets other sticky bars sit just below it.
 */
export function StickyHeader({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const element = ref.current!;
    const sizes = new ResizeObserver(() => setHeight(element.offsetHeight));
    sizes.observe(element);
    let last = window.scrollY;
    const onScroll = () => {
      const y = Math.max(0, window.scrollY);
      if (y < element.offsetHeight) setHidden(false);
      else if (Math.abs(y - last) < 8) return; // ignore jitter
      else setHidden(y > last);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); sizes.disconnect(); };
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty("--header-offset", hidden ? "0px" : `${height}px`);
    return () => { document.documentElement.style.removeProperty("--header-offset"); };
  }, [hidden, height]);

  return (
    // Keyboard users tabbing into a hidden header bring it back.
    <div ref={ref} onFocusCapture={() => setHidden(false)} className="sticky z-40 shadow-sm transition-[top] duration-200" style={{ top: hidden ? -height : 0 }}>
      {children}
    </div>
  );
}
