import fs from "fs";
import path from "path";
import readline from "readline";
import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import { app, BrowserWindow, screen, shell, type WebContents } from "electron";
import { appendLog } from "../log-file";
import { TOUCH_KEYBOARD_SCRIPT } from "./touch-keyboard-script";

/** `visibleHeight`: page height in CSS pixels that stays above the keyboard, if known. */
export type KeyboardAnswer = { visibleHeight: number | null };

type Command = "show" | "hide";
type Request = { command: Command; resolve: (answer: string) => void };

let helper: ChildProcessWithoutNullStreams | null = null;
let helperFailed = false;
/** The command that the helper works on. */
let running: Request | null = null;
/** Only the newest waiting command matters; older ones are answered with "skipped". */
let waiting: Request | null = null;
let lastLogged = "";

function systemRoot(): string {
  return process.env.SystemRoot ?? "C:\\Windows";
}

function sendNext(): void {
  if (running || !waiting || !helper) return;
  running = waiting;
  waiting = null;
  helper.stdin.write(`${running.command}\n`);
}

function onHelperGone(child: ChildProcessWithoutNullStreams, detail: unknown): void {
  if (helper !== child) return;
  appendLog("[keyboard] helper stopped", detail);
  helper = null;
  helperFailed = true;
  const pending = [running, waiting];
  running = null;
  waiting = null;
  for (const request of pending) request?.resolve("failed helper stopped");
}

/** Starts the helper early, because its first start takes a second or two. Windows only. */
export function startTouchKeyboard(): void {
  if (process.platform !== "win32" || helper || helperFailed) return;
  try {
    // PowerShell cannot read a file inside app.asar, so the script is written out.
    const script = path.join(app.getPath("userData"), "touch-keyboard.ps1");
    fs.writeFileSync(script, TOUCH_KEYBOARD_SCRIPT, "utf8");
    const child = spawn(
      path.join(systemRoot(), "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      ["-NoLogo", "-NoProfile", "-Sta", "-ExecutionPolicy", "Bypass", "-File", script],
      { windowsHide: true },
    );
    helper = child;
    child.on("error", (error) => onHelperGone(child, error));
    child.on("exit", (code) => onHelperGone(child, { code }));
    child.stdin.on("error", () => {
      // "exit" follows and is handled there.
    });
    child.stderr.on("data", (chunk: Buffer) => appendLog("[keyboard] " + chunk.toString().trim()));
    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      if (line === "ready") return;
      const done = running;
      running = null;
      done?.resolve(line);
      sendNext();
    });
  } catch (error) {
    appendLog("[keyboard] helper did not start", error);
    helper = null;
    helperFailed = true;
  }
}

export function stopTouchKeyboard(): void {
  const child = helper;
  helper = null;
  child?.kill();
}

function request(command: Command): Promise<string> {
  return new Promise((resolve) => {
    waiting?.resolve("skipped");
    waiting = { command, resolve };
    sendNext();
  });
}

function visibleHeight(sender: WebContents, top: number, screenHeight: number): number | null {
  const win = BrowserWindow.fromWebContents(sender);
  if (!win || !(screenHeight > 0)) return null;
  // As a share of the screen, so that Windows display scaling does not matter.
  const display = screen.getPrimaryDisplay().bounds;
  const keyboardTop = display.y + (top / screenHeight) * display.height;
  return Math.round((keyboardTop - win.getContentBounds().y) / sender.getZoomFactor());
}

export async function handleKeyboardChannel(
  sender: WebContents,
  channel: string,
): Promise<KeyboardAnswer> {
  const none: KeyboardAnswer = { visibleHeight: null };
  if (process.platform !== "win32") return none;
  const command: Command = channel === "keyboard.show" ? "show" : "hide";

  startTouchKeyboard();
  if (!helper) {
    // Without the helper (PowerShell blocked, for example) the classic keyboard still opens.
    if (command === "show") {
      const error = await shell.openPath(path.join(systemRoot(), "System32", "osk.exe"));
      if (error) appendLog("[keyboard] osk.exe did not open", error);
    }
    return none;
  }

  const answer = await request(command);
  const [state, kind, top, height] = answer.split(" ");
  const summary = state === "shown" ? `shown ${kind}` : answer;
  if ((state === "shown" || state === "failed") && summary !== lastLogged) {
    lastLogged = summary;
    appendLog(`[keyboard] ${summary}`);
  }
  if (state !== "shown") return none;
  return { visibleHeight: visibleHeight(sender, Number(top), Number(height)) };
}
