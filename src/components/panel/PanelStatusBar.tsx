"use client";

import { formatLocaleDate } from "@/lib/format-datetime";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";
import { fetchPanelStatus, PANEL_CHANGED_EVENT, type PanelStatus } from "@/lib/panel-api";

const REFRESH_DELAY_MS = 800;
/** The restaurant syncs by itself, so the time moves on while the page stays open. */
const POLL_MS = 60_000;

/** Tells how old the figures are and whether changes still wait for the restaurant's Sync. */
export function PanelStatusBar({ initial }: { initial: PanelStatus }) {
  const t = useTranslations();
  const { locale } = useLocale();
  const [status, setStatus] = useState(initial);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => void fetchPanelStatus().then(setStatus, () => undefined);
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(load, REFRESH_DELAY_MS);
    };
    const loadIfVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    const poll = setInterval(loadIfVisible, POLL_MS);
    document.addEventListener("visibilitychange", loadIfVisible);
    window.addEventListener(PANEL_CHANGED_EVENT, refresh);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", loadIfVisible);
      window.removeEventListener(PANEL_CHANGED_EVENT, refresh);
    };
  }, []);

  const time = status.lastSyncedAt
    ? formatLocaleDate(
        status.lastSyncedAt,
        locale,
        { dateStyle: "medium", timeStyle: "short" },
        "en-GB",
      )
    : null;

  return (
    <div className="sticky top-0 z-30 flex flex-wrap gap-x-4 gap-y-1 border-b border-stone-200 bg-white px-4 py-2 text-xs text-stone-600 md:static md:text-sm">
      <span>{time ? t("panel.dataFrom", { time }) : t("sync.never")}</span>
      {status.pendingChanges > 0 ? (
        <span className="font-medium text-amber-800">{t("panel.pending")}</span>
      ) : null}
    </div>
  );
}
