import fs from "fs";
import path from "path";
import { app, safeStorage } from "electron";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { isActiveAdmin } from "../../src/lib/server/ipc/is-active-admin";
import { connectCloud } from "../../src/lib/server/sync/cloud";
import { runSync, type SyncResult } from "../../src/lib/server/sync/engine";
import { ensureLocalTriggers } from "../../src/lib/server/sync/local";
import { SyncError, type SyncErrorCode } from "../../src/lib/server/sync/sync-error";
import { appendLog } from "../log-file";

/** Kept outside the database, because the database itself is sent to the cloud. */
type SyncConfig = { url: string; token: string; encrypted: boolean };

const configureSchema = z.object({
  url: z
    .string()
    .trim()
    .regex(/^(libsql|https):\/\/[a-z0-9.-]+\/?$/i),
  token: z.string().trim().min(20),
  actorUserId: z.string(),
});

/** Counted from the end of one sync to the start of the next. */
const AUTO_SYNC_INTERVAL_MS = 5 * 60_000;
/** Lets the till open before the first sync starts. */
const FIRST_SYNC_DELAY_MS = 15_000;

type SyncOutcome = { ok: true } & SyncResult;

let current: Promise<SyncOutcome> | null = null;
let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
/** Error code of the last sync, or null if it succeeded. */
let lastErrorCode: SyncErrorCode | null = null;
/** When a sync last brought changes from the phone, so that open pages know they are outdated. */
let lastPulledAt: string | null = null;
/** undefined = not read yet. Kept, because the token would be decrypted at every status check. */
let cachedConfig: { url: string; token: string } | null | undefined;

function configPath(): string {
  return path.join(app.getPath("userData"), "remote-sync.json");
}

function getConfig(): { url: string; token: string } | null {
  if (cachedConfig === undefined) cachedConfig = readConfig();
  return cachedConfig;
}

function readConfig(): { url: string; token: string } | null {
  if (!fs.existsSync(configPath())) return null;
  try {
    const { url, token, encrypted } = JSON.parse(
      fs.readFileSync(configPath(), "utf8"),
    ) as SyncConfig;
    return {
      url,
      token: encrypted ? safeStorage.decryptString(Buffer.from(token, "base64")) : token,
    };
  } catch (e) {
    // E.g. copied from another computer: only that one can decrypt it.
    appendLog("Remote sync settings are unreadable", e);
    return null;
  }
}

function writeConfig(url: string, token: string): void {
  const encrypted = safeStorage.isEncryptionAvailable();
  const config: SyncConfig = {
    url,
    token: encrypted ? safeStorage.encryptString(token).toString("base64") : token,
    encrypted,
  };
  fs.writeFileSync(configPath(), JSON.stringify(config), { encoding: "utf8", mode: 0o600 });
  cachedConfig = { url, token };
}

async function status(prisma: PrismaClient) {
  const config = getConfig();
  const state = await prisma.syncState.findUnique({ where: { id: 1 } });
  return {
    configured: config !== null,
    url: config?.url ?? null,
    lastSyncedAt: state?.lastSyncedAt?.toISOString() ?? null,
    lastErrorCode,
    lastPulledAt,
  };
}

async function configure(prisma: PrismaClient, payload: unknown) {
  const parsed = configureSchema.safeParse(payload);
  if (!parsed.success) throw new SyncError("invalid_input");
  const { url, token, actorUserId } = parsed.data;
  if (!(await isActiveAdmin(prisma, actorUserId))) throw new SyncError("forbidden");
  const cloud = connectCloud(url, token);
  try {
    // Try it before saving, so that a typo shows up here and not at the next sync.
    await cloud.read([{ sql: "SELECT json_array(1) AS j" }]);
  } finally {
    cloud.close();
  }
  writeConfig(url, token);
  scheduleAutoSync(prisma, 0);
  return { ok: true as const };
}

/** Starts a sync, or waits for the one that is already running. */
function run(prisma: PrismaClient): Promise<SyncOutcome> {
  current ??= syncOnce(prisma).finally(() => {
    current = null;
    scheduleAutoSync(prisma, AUTO_SYNC_INTERVAL_MS);
  });
  return current;
}

async function syncOnce(prisma: PrismaClient): Promise<SyncOutcome> {
  const config = getConfig();
  if (!config) throw new SyncError("not_configured");
  const cloud = connectCloud(config.url, config.token);
  try {
    const result = await runSync(prisma, cloud);
    if (result.pulled > 0) lastPulledAt = new Date().toISOString();
    if (lastErrorCode || result.pulled > 0 || result.pushed > 0) {
      appendLog("Remote sync finished", result);
    }
    lastErrorCode = null;
    return { ok: true, ...result };
  } catch (e) {
    const code = errorCode(e);
    // Without internet this repeats every few minutes; one log entry is enough.
    if (code !== lastErrorCode) appendLog("Remote sync failed", e);
    lastErrorCode = code;
    throw e;
  } finally {
    cloud.close();
  }
}

function errorCode(e: unknown): SyncErrorCode {
  return e instanceof SyncError ? e.code : "failed";
}

/** Replaces the planned sync, so there is never more than one waiting. */
function scheduleAutoSync(prisma: PrismaClient, delayMs: number): void {
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    if (!getConfig()) return;
    // A failure is shown next to the Sync button; the next try is already planned.
    run(prisma).catch(() => undefined);
  }, delayMs);
}

/** Syncs shortly after the start and then every few minutes, once a database is connected. */
export function startAutoSync(prisma: PrismaClient): void {
  scheduleAutoSync(prisma, FIRST_SYNC_DELAY_MS);
}

export function stopAutoSync(): void {
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = null;
}

/** Handles the sync.* channels of the restaurant app. */
export async function handleSyncChannel(
  prisma: PrismaClient,
  channel: string,
  payload: unknown,
): Promise<unknown> {
  try {
    switch (channel) {
      case "sync.status":
        return await status(prisma);
      case "sync.configure":
        return await configure(prisma, payload);
      case "sync.run":
        return await run(prisma);
      default:
        throw new Error(`Unknown sync channel: ${channel}`);
    }
  } catch (e) {
    if (channel !== "sync.run") appendLog(`${channel} failed`, e);
    return { ok: false as const, code: errorCode(e) };
  }
}

/**
 * Once sync is in use, makes sure on every start that changes are recorded:
 * a database migration may have dropped the triggers. Never blocks the till.
 */
export async function prepareRemoteSync(prisma: PrismaClient): Promise<void> {
  try {
    if (await prisma.syncState.findUnique({ where: { id: 1 } })) {
      await ensureLocalTriggers(prisma);
    }
  } catch (e) {
    appendLog("Could not prepare remote sync", e);
  }
}
