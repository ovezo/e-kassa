"use client";

import { useEffect, useState } from "react";
import { ReasonDialog } from "@/components/pos/ReasonDialog";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { reasonPresets } from "@/lib/pos/reason-presets";

type ReprintReasonDialogProps = {
  onCancel: () => void;
  onConfirm: (reason: string) => void;
};

/** Asks why a customer receipt is printed again. Mount it only while asking. */
export function ReprintReasonDialog({ onCancel, onConfirm }: ReprintReasonDialogProps) {
  const t = useTranslations();
  const [presets, setPresets] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    unikassaInvoke<Record<string, string>>("settings.getAll")
      .catch(() => ({}))
      .then((settings) => {
        if (!cancelled) setPresets(reasonPresets("reprint", settings, t));
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  return (
    <ReasonDialog
      title={t("pos.reprint.title")}
      hint={t("pos.reprint.hint")}
      confirmLabel={t("pos.order.receiptPrint")}
      dismissLabel={t("common.cancel")}
      presets={presets}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
