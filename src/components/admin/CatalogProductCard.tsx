"use client";

import { formatTmt } from "@/lib/format-money";
import { productImageDisplayUrl } from "@/lib/product-image-url";
import { useState, type ReactNode } from "react";

function CatalogProductImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      src={src}
      alt=""
      className="h-[72px] w-[72px] shrink-0 rounded-xl border border-stone-100 bg-stone-50 object-cover"
      onError={() => setFailed(true)}
    />
  );
}

type CatalogProductCardProps = {
  name: ReactNode;
  priceTmt: number;
  imageUrl: string | null;
  meta?: ReactNode;
  /** When nested inside a sortable catalog card shell. */
  embedded?: boolean;
};

/** Admin catalog product preview — separate from POS menu tiles. */
export function CatalogProductCard({
  name,
  priceTmt,
  imageUrl,
  meta,
  embedded = false,
}: CatalogProductCardProps) {
  const imageSrc = productImageDisplayUrl(imageUrl);
  return (
    <div
      className={
        embedded
          ? "flex min-h-[96px] w-full flex-row items-stretch justify-between gap-3 p-3 text-left"
          : "flex min-h-[96px] w-full flex-row items-stretch justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-3 text-left shadow-sm"
      }
    >
      <div className="flex min-w-0 flex-1 flex-col items-start justify-between">
        <span className="font-semibold leading-snug text-stone-900">{name}</span>
        <div className="mt-2 flex w-full min-w-0 flex-col gap-0.5">
          <span className="text-sm text-stone-600">{formatTmt(priceTmt)}</span>
          {meta}
        </div>
      </div>
      {imageSrc ? <CatalogProductImage src={imageSrc} /> : null}
    </div>
  );
}
