import { useEffect, useState } from "react";
import { CornerMark } from "./Seal";
import { normalizeMediaUrl } from "../api/format";

/** Shown when a record has no image, or its image fails to load. */
const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1568667256549-094345857637?auto=format&fit=crop&w=2000&q=80";

/** Wide image plate used on detail pages with dark-mode-safe #F8FAFC caption vignette. */
export function HeroPlate({
  imageUrl,
  caption,
  alt,
}: {
  imageUrl?: string | null;
  caption: string;
  alt: string;
}) {
  const normalized = normalizeMediaUrl(imageUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [normalized]);

  const src = !normalized || failed ? FALLBACK_IMAGE : normalized;

  return (
    <figure
      className="relative aspect-[16/10] overflow-hidden rounded-[22px] ring-1 ring-[var(--rule)] sm:aspect-[21/9]"
      style={{ background: "var(--paper-deep)" }}
    >
      <div className="absolute inset-0 duotone">
        <img
          src={src}
          alt={alt}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24"
        style={{
          background:
            "linear-gradient(to top, rgba(6, 10, 18, 0.76) 0%, rgba(6, 10, 18, 0.28) 52%, transparent 100%)",
        }}
      />
      <div className="absolute top-4 left-4">
        <CornerMark />
      </div>
      {caption && (
        <figcaption
          className="absolute right-4 bottom-3.5 max-w-[calc(100%-2rem)] truncate rounded-full border border-white/15 bg-black/35 px-3 py-1 font-mono text-[11px] font-medium tracking-wider backdrop-blur-xs"
          style={{ color: "#F8FAFC" }}
        >
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
