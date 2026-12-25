import { IS_CLOUD_PANEL } from "./cloud-panel";

/** Browser `src` for DB `imageUrl` (`/api/product-images/…`). Matches Next `trailingSlash: true`. The photos are files on the restaurant computer, so the phone panel shows none. */
export function productImageDisplayUrl(imageUrl: string | null | undefined): string | null {
  if (IS_CLOUD_PANEL || !imageUrl?.trim()) return null;
  const u = imageUrl.trim();
  if (u.startsWith("/api/product-images/") && !u.endsWith("/")) {
    return `${u}/`;
  }
  return u;
}
