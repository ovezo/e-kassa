import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** On Vercel (which sets VERCEL=1) the same code is built as the phone's admin panel. */
const isCloudPanel = process.env.VERCEL === "1";

/** Standard Next server build (API routes, `next dev` / `next start`). No static export. */
const nextConfig: NextConfig = {
  output: isCloudPanel ? undefined : "standalone",
  outputFileTracingRoot: projectRoot,
  images: { unoptimized: true },
  trailingSlash: true,
  env: { NEXT_PUBLIC_UNIKASSA_CLOUD: isCloudPanel ? "1" : "" },
  async redirects() {
    if (!isCloudPanel) return [];
    // The till and first-time setup exist only in the restaurant.
    return ["/", "/setup", "/pos", "/pos/:path*"].map((source) => ({
      source,
      destination: "/admin/dashboard/",
      permanent: false,
    }));
  },
  async headers() {
    if (!isCloudPanel) return [];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
