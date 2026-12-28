import { BrowserWindow, type PrinterInfo, type WebContentsPrintOptions } from "electron";
import fs from "fs";
import os from "os";
import path from "path";
import { logWindowsPrinterChecklist } from "./print-diagnostics";
import { logPrint } from "./print-log";

/**
 * 80mm thermal printer width
 * XP-80C / XP-Q80H printable width at 203 DPI
 */
const RECEIPT_WINDOW_WIDTH_PX = 576;
const RECEIPT_WINDOW_HEIGHT_PX = 1600;

const THERMAL_DPI = 203;

/** Max wait for receipt text after load (logo/data URLs are usually instant). */
const RECEIPT_RENDER_POLL_MS = 350;
const RECEIPT_RENDER_POLL_INTERVAL_MS = 16;

const PRINTER_LIST_CACHE_MS = 60_000*6*60; // 6 hours

let receiptPrintWindow: BrowserWindow | null = null;
let printerListCache: { at: number; printers: PrinterInfo[] } | null = null;
let printJobTail: Promise<unknown> = Promise.resolve();

function printerScore(name: string): number {
  const n = name.toLowerCase();

  if (/xp[\s._-]*q80h/.test(n)) return 100;
  if (/xp[\s._-]*q80/.test(n)) return 95;
  if (/q80h/.test(n)) return 90;

  if (/xprinter/.test(n) && /80|q80/.test(n)) return 85;
  if (/xprinter/.test(n)) return 75;

  if (/80mm/.test(n)) return 70;

  if (/xp[\s._-]*80c/.test(n)) return 40;
  if (/80c/.test(n)) return 35;

  return 0;
}

/** Prefer XP-Q80H / Xprinter 80mm; optional preferred override */
export function pickReceiptPrinter(
  printers: PrinterInfo[],
  preferred?: string,
): string | undefined {
  const pref = preferred?.trim();

  if (pref) {
    const lower = pref.toLowerCase();

    const exact = printers.find(
      (p) => p.name.toLowerCase() === lower,
    );

    if (exact) return exact.name;

    const partial = printers.find(
      (p) => p.name.toLowerCase().includes(lower),
    );

    if (partial) return partial.name;
  }

  let best: PrinterInfo | undefined;
  let bestScore = 0;

  for (const p of printers) {
    const score = printerScore(p.name);

    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }

  if (best && bestScore > 0) {
    logPrint("Printer auto-selected by score", {
      deviceName: best.name,
      score: bestScore,
    });

    return best.name;
  }

  const fallback = printers.find((p) => p.isDefault);

  if (fallback) {
    logPrint("Printer fallback to system default", {
      deviceName: fallback.name,
    });
  }

  return fallback?.name;
}

const PRINT_CALLBACK_TIMEOUT_MS = 12000;

function printOnce(
  webContents: Electron.WebContents,
  options: WebContentsPrintOptions,
  attempt: number,
  deviceName: string,
): Promise<{ success: boolean; failureReason?: string }> {
  return new Promise((resolve) => {
    let settled = false;

    const finish = (
      success: boolean,
      failureReason?: string,
    ) => {
      if (settled) return;

      settled = true;

      clearTimeout(timer);

      logPrint(
        success
          ? "Silent print attempt accepted by OS"
          : "Silent print attempt failed",
        {
          attempt,
          deviceName,
          success,
          failureReason: failureReason || "(none)",
          options: {
            silent: options.silent,
            printBackground: options.printBackground,
            marginType: options.margins?.marginType,
            dpi: options.dpi,
          },
        },
      );

      resolve({ success, failureReason });
    };

    const timer = setTimeout(() => {
      logWindowsPrinterChecklist(deviceName);

      finish(
        false,
        `Print timed out after ${PRINT_CALLBACK_TIMEOUT_MS}ms`,
      );
    }, PRINT_CALLBACK_TIMEOUT_MS);

    try {
      webContents.print(
        options,
        (success, failureReason) => {
          finish(success, failureReason);
        },
      );
    } catch (e) {
      finish(
        false,
        e instanceof Error ? e.message : String(e),
      );
    }
  });
}

async function trySilentPrint(
  webContents: Electron.WebContents,
  deviceName: string,
): Promise<{
  success: boolean;
  failureReason?: string;
  attempt?: number;
}> {
  const attempts: WebContentsPrintOptions[] = [
    {
      silent: true,
      deviceName,

      printBackground: true,
      color: false,

      margins: {
        marginType: "none",
      },

      pageSize: {
        width: 80000,
        height: 200000,
      },

      dpi: {
        horizontal: THERMAL_DPI,
        vertical: THERMAL_DPI,
      },

      scaleFactor: 100,
    },

    {
      silent: true,
      deviceName,

      printBackground: true,
      color: false,

      margins: {
        marginType: "printableArea",
      },

      pageSize: {
        width: 80000,
        height: 200000,
      },

      dpi: {
        horizontal: THERMAL_DPI,
        vertical: THERMAL_DPI,
      },

      scaleFactor: 100,
    },

    {
      silent: true,
      deviceName,

      printBackground: true,
      color: false,

      pageSize: {
        width: 80000,
        height: 200000,
      },

      scaleFactor: 100,
    },
  ];

  let lastReason: string | undefined;

  for (let i = 0; i < attempts.length; i++) {
    logPrint("Print attempt starting", {
      attempt: i + 1,
      options: attempts[i],
    });

    const { success, failureReason } =
      await printOnce(
        webContents,
        attempts[i]!,
        i + 1,
        deviceName,
      );

    if (success) {
      return {
        success: true,
        attempt: i + 1,
      };
    }

    lastReason = failureReason;
  }

  return {
    success: false,
    failureReason: lastReason,
  };
}

async function measureReceiptContent(
  webContents: Electron.WebContents,
): Promise<{
  scrollHeight: number;
  innerTextLength: number;
}> {
  try {
    return await webContents.executeJavaScript(`
      ({
        scrollHeight: document.body
          ? document.body.scrollHeight
          : 0,

        innerTextLength: document.body
          ? document.body.innerText.length
          : 0
      })
    `);
  } catch {
    return {
      scrollHeight: 0,
      innerTextLength: 0,
    };
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getOrCreateReceiptPrintWindow(): BrowserWindow {
  if (receiptPrintWindow && !receiptPrintWindow.isDestroyed()) {
    return receiptPrintWindow;
  }

  receiptPrintWindow = new BrowserWindow({
    show: false,
    width: RECEIPT_WINDOW_WIDTH_PX,
    height: RECEIPT_WINDOW_HEIGHT_PX,
    backgroundColor: "#ffffff",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });

  return receiptPrintWindow;
}

async function waitForLayoutFrames(
  webContents: Electron.WebContents,
): Promise<void> {
  await webContents.executeJavaScript(`
    new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(resolve);
      });
    });
  `);
}

async function waitForReceiptBody(
  webContents: Electron.WebContents,
): Promise<{ scrollHeight: number; innerTextLength: number }> {
  const deadline = Date.now() + RECEIPT_RENDER_POLL_MS;

  while (Date.now() < deadline) {
    const content = await measureReceiptContent(webContents);
    if (content.innerTextLength >= 8 && content.scrollHeight > 0) {
      return content;
    }
    await delay(RECEIPT_RENDER_POLL_INTERVAL_MS);
  }

  return measureReceiptContent(webContents);
}

async function resolveReceiptPrinter(
  webContents: Electron.WebContents,
  preferredPrinterName?: string,
): Promise<string | undefined> {
  const pref = preferredPrinterName?.trim();
  if (pref) {
    return pref;
  }

  const now = Date.now();
  let printers: PrinterInfo[];

  if (
    printerListCache &&
    now - printerListCache.at < PRINTER_LIST_CACHE_MS
  ) {
    printers = printerListCache.printers;
  } else {
    printers = await webContents.getPrintersAsync();
    printerListCache = { at: now, printers };
  }

  return pickReceiptPrinter(printers, preferredPrinterName);
}

async function loadReceiptHtml(
  win: BrowserWindow,
  html: string,
): Promise<string | null> {
  const tmpPath = path.join(
    os.tmpdir(),
    `unikassa-receipt-${process.pid}-${Date.now()}.html`,
  );

  try {
    fs.writeFileSync(tmpPath, html, "utf8");

    await win.loadFile(tmpPath);

    return tmpPath;
  } catch (e) {
    logPrint("loadFile failed, trying data URL", {
      error:
        e instanceof Error
          ? e.message
          : String(e),
    });

    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(
      html,
    )}`;

    await win.loadURL(dataUrl);

    return null;
  }
}

export type PrintReceiptHtmlResult =
  | {
      ok: true;
      mode: "silent";
    }
  | {
      ok: false;
      error: string;
      dialogFallback: boolean;
    };

function unlinkTmpReceipt(tmpPath: string | null): void {
  if (!tmpPath) return;

  try {
    fs.unlinkSync(tmpPath);
  } catch {
    //
  }
}

async function runSilentReceiptPrint(
  html: string,
  preferredPrinterName?: string,
): Promise<PrintReceiptHtmlResult> {
  logPrint("Receipt print requested", {
    htmlLength: html.length,
    preferredPrinterName:
      preferredPrinterName?.trim() || "(auto)",
  });

  const win = getOrCreateReceiptPrintWindow();
  let tmpPath: string | null = null;

  try {
    tmpPath = await loadReceiptHtml(win, html);

    await waitForLayoutFrames(win.webContents);

    const content = await waitForReceiptBody(win.webContents);

    logPrint("Receipt rendered in print window", content);

    if (content.innerTextLength < 8) {
      logPrint("Warning: receipt body looks empty before print");
    }

    const contentHeight = Math.ceil(content.scrollHeight) + 40;

    win.setContentSize(RECEIPT_WINDOW_WIDTH_PX, contentHeight);

    await waitForLayoutFrames(win.webContents);

    const deviceName = await resolveReceiptPrinter(
      win.webContents,
      preferredPrinterName,
    );

    if (!deviceName) {
      logPrint("Receipt printer not found", {
        preferredPrinterName: preferredPrinterName?.trim() || null,
      });

      return {
        ok: false,
        error: "Receipt printer not found",
        dialogFallback: true,
      };
    }

    if (!preferredPrinterName?.trim()) {
      logPrint("Printer selected for silent print", {
        deviceName,
        cachedList:
          printerListCache != null &&
          Date.now() - printerListCache.at < PRINTER_LIST_CACHE_MS,
      });
    } else {
      logPrint("Using configured receipt printer", { deviceName });
    }

    const { success, failureReason, attempt } = await trySilentPrint(
      win.webContents,
      deviceName,
    );

    if (success) {
      logPrint("Silent print job submitted", { deviceName, attempt });
      return { ok: true, mode: "silent" };
    }

    const error = failureReason || `Could not print to ${deviceName}`;

    logWindowsPrinterChecklist(deviceName);
    logPrint("Silent print failed; use system dialog", {
      deviceName,
      failureReason: failureReason || "(none)",
    });

    return { ok: false, error, dialogFallback: true };
  } catch (e) {
    if (receiptPrintWindow && !receiptPrintWindow.isDestroyed()) {
      receiptPrintWindow.destroy();
      receiptPrintWindow = null;
    }

    logPrint("Print threw an exception", {
      error: e instanceof Error ? e.message : String(e),
      stack: e instanceof Error ? e.stack : undefined,
    });

    return {
      ok: false,
      error: e instanceof Error ? e.message : "Print failed",
      dialogFallback: true,
    };
  } finally {
    unlinkTmpReceipt(tmpPath);
  }
}

/** Silent thermal printing */
export function printReceiptHtml(
  html: string,
  preferredPrinterName?: string,
): Promise<PrintReceiptHtmlResult> {
  const job = printJobTail.then(() =>
    runSilentReceiptPrint(html, preferredPrinterName),
  );
  printJobTail = job.catch(() => {});
  return job;
}