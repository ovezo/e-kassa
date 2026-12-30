"use client";

import { useEffect } from "react";

const TYPED_INPUT_TYPES = new Set(["text", "search", "password", "number", "email", "tel", "url"]);
const GAP_PX = 16;
const FOCUS_CHECK_MS = 300;

/** Fields next to an on-screen NumberPad carry `data-number-pad` and need no keyboard. */
function needsKeyboard(target: EventTarget | null): target is HTMLElement {
  if (target instanceof HTMLInputElement) {
    if (!TYPED_INPUT_TYPES.has(target.type)) return false;
  } else if (!(target instanceof HTMLTextAreaElement)) {
    return false;
  }
  return !target.disabled && !target.readOnly && target.dataset.numberPad === undefined;
}

function fixedAncestor(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (getComputedStyle(node).position === "fixed") return node;
  }
  return null;
}

let shiftedDialog: HTMLElement | null = null;

function resetPage(): void {
  if (shiftedDialog) shiftedDialog.style.translate = "";
  shiftedDialog = null;
  document.body.style.paddingBottom = "";
}

/** Moves the dialog or scrolls the page so that the keyboard does not cover the field. */
function keepVisible(el: HTMLElement, visibleHeight: number): void {
  resetPage();
  // A keyboard floating near the top leaves nothing useful to move to.
  if (visibleHeight < window.innerHeight * 0.25) return;
  const rect = el.getBoundingClientRect();
  const hidden = Math.min(rect.bottom + GAP_PX - visibleHeight, rect.top - GAP_PX);
  if (hidden <= 0) return;
  const dialog = fixedAncestor(el);
  if (dialog) {
    dialog.style.translate = `0 ${-hidden}px`;
    shiftedDialog = dialog;
  } else {
    document.body.style.paddingBottom = `${window.innerHeight - visibleHeight}px`;
    window.scrollBy(0, hidden);
  }
}

/**
 * Opens the Windows keyboard when a field that must be typed into is tapped, and closes it
 * when the field is left. Works only inside the till app; elsewhere it does nothing.
 */
export function TouchKeyboard() {
  useEffect(() => {
    const till = window.unikassa;
    if (!till) return;

    let timer: ReturnType<typeof setInterval> | undefined;
    let pointerDown = false;

    const close = () => {
      clearInterval(timer);
      timer = undefined;
      resetPage();
      void till.invoke("keyboard.hide").catch(() => undefined);
    };

    // Polled, because a dialog that closes removes its focused field without a blur event.
    const checkFocus = () => {
      // Moving the page while a button is being pressed would lose that press.
      if (!pointerDown && !needsKeyboard(document.activeElement)) close();
    };

    const onClick = (e: MouseEvent) => {
      const el = e.target;
      if (!needsKeyboard(el)) return;
      timer ??= setInterval(checkFocus, FOCUS_CHECK_MS);
      void till
        .invoke<{ visibleHeight: number | null }>("keyboard.show")
        .then(({ visibleHeight }) => {
          if (visibleHeight !== null && timer && document.activeElement === el) {
            keepVisible(el, visibleHeight);
          }
        })
        .catch(() => undefined);
    };
    const onDown = () => {
      pointerDown = true;
    };
    const onUp = () => {
      pointerDown = false;
    };

    document.addEventListener("click", onClick, true);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      if (timer) close();
    };
  }, []);

  return null;
}
