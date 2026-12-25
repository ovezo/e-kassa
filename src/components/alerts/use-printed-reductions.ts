"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import type { PrintedReductionRow } from "@/lib/pos/printed-reduction";

const REDUCTION_CHECKED_EVENT = "unikassa-reduction-checked";

/** Unchecked orders reduced after printing; read again on navigation and when the app comes back into view. */
export function usePrintedReductions(adminId: string | null) {
  const pathname = usePathname();
  const [rows, setRows] = useState<PrintedReductionRow[]>([]);

  useEffect(() => {
    if (!adminId) return;
    let current = true;
    const load = () => {
      if (document.hidden) return;
      unikassaInvoke<{ ok: boolean; rows?: PrintedReductionRow[] }>("orders.listPrintedReductions", {
        actorUserId: adminId,
      }).then(
        (res) => {
          if (current && res.rows) setRows(res.rows);
        },
        () => undefined,
      );
    };
    load();
    document.addEventListener("visibilitychange", load);
    window.addEventListener(REDUCTION_CHECKED_EVENT, load);
    return () => {
      current = false;
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener(REDUCTION_CHECKED_EVENT, load);
    };
  }, [adminId, pathname]);

  const markChecked = useCallback(
    async (orderId: string) => {
      const res = await unikassaInvoke<{ ok: boolean }>("orders.reviewPrintedReduction", {
        orderId,
        actorUserId: adminId,
      });
      // The header badge and the dashboard each hold their own list.
      if (res.ok) window.dispatchEvent(new Event(REDUCTION_CHECKED_EVENT));
    },
    [adminId],
  );

  return { rows, markChecked };
}
