"use client";

import type { WaiterRow } from "@/lib/pos/waiter";

export function WaiterPicker({
  waiters,
  selectedId,
  disabled,
  onPick,
}: {
  waiters: WaiterRow[];
  selectedId?: string | null;
  disabled?: boolean;
  onPick: (waiterId: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {waiters.map((w) => (
        <button
          key={w.id}
          type="button"
          disabled={disabled}
          aria-pressed={w.id === selectedId}
          onClick={() => onPick(w.id)}
          className={`flex min-h-[88px] min-w-0 touch-manipulation items-center justify-center rounded-2xl border p-4 text-center text-lg font-semibold shadow-sm transition active:scale-[0.99] disabled:opacity-60 ${
            w.id === selectedId
              ? "border-stone-900 bg-stone-900 text-white"
              : "border-stone-200 bg-white text-stone-900 hover:border-amber-300"
          }`}
        >
          <span className="min-w-0 break-words">{w.name}</span>
        </button>
      ))}
    </div>
  );
}
