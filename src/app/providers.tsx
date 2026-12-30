"use client";

import type { ReactNode } from "react";
import { TouchKeyboard } from "@/components/TouchKeyboard";
import { LocaleProvider } from "@/lib/i18n/LocaleProvider";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <LocaleProvider>
      <TouchKeyboard />
      {children}
    </LocaleProvider>
  );
}
