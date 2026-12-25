import "@/app/globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { IS_CLOUD_PANEL } from "@/lib/cloud-panel";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "uniKassa",
  description: "Coffee shop reception POS",
  // Lets the phone panel be added to the home screen and opened like an app.
  ...(IS_CLOUD_PANEL ? { manifest: "/manifest.webmanifest" } : {}),
};

/** `cover` makes the safe-area insets available to the phone's bottom bar. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-stone-50 text-stone-900 antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
