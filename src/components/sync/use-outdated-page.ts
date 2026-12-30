"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

const IDLE_MS = 20_000;
const CHECK_MS = 2_000;

function isBusy(): boolean {
  const field = document.activeElement;
  const isTyping =
    (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
    field.value !== "";
  return isTyping || document.querySelector('[role="dialog"], .fixed.inset-0') !== null;
}

/**
 * Notices that a sync in the background brought changes from the phone while this page was open.
 * The till reloads by itself once nobody is using it. Admin pages may hold unsaved input, so
 * they only get `true` back, to offer a refresh.
 */
export function useOutdatedPage(lastPulledAt: string | null | undefined): boolean {
  const pathname = usePathname() ?? "";
  const reloadsItself = pathname.startsWith("/pos");
  const [outdated, setOutdated] = useState(false);
  /** Changes up to this one are on the page; undefined until the first status arrives. */
  const seen = useRef<string | null | undefined>(undefined);
  const latest = useRef(lastPulledAt);
  latest.current = lastPulledAt;

  useEffect(() => {
    // Another page loads its data anew.
    if (latest.current !== undefined) seen.current = latest.current;
    setOutdated(false);
  }, [pathname]);

  useEffect(() => {
    if (lastPulledAt === undefined) return;
    if (seen.current === undefined) seen.current = lastPulledAt;
    else if (seen.current !== lastPulledAt) setOutdated(true);
  }, [lastPulledAt]);

  useEffect(() => {
    if (!outdated || !reloadsItself) return;
    let lastUsed = Date.now();
    const markUsed = () => {
      lastUsed = Date.now();
    };
    const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, markUsed, { passive: true }));
    const timer = setInterval(() => {
      if (Date.now() - lastUsed >= IDLE_MS && !isBusy()) window.location.reload();
    }, CHECK_MS);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, markUsed));
    };
  }, [outdated, reloadsItself]);

  return outdated && !reloadsItself;
}
