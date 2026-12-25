import fs from "fs";
import path from "path";
import { app, safeStorage } from "electron";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { isActiveAdmin } from "../../src/lib/server/ipc/is-active-admin";
import { connectCloud } from "../../src/lib/server/sync/cloud";
import { runSync } from "../../src/lib/server/sync/engine";
import { ensureLocalTriggers } from "../../src/lib/server/sync/local";
import { SyncError } from "../../src/lib/server/sync/sync-error";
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

let running = false;

function configPath(): string {
  return path.join(app.getPath("userData"), "remote-sync.json");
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
}

async function status(prisma: PrismaClient) {
  const config = readConfig();
  const state = await prisma.syncState.findUnique({ where: { id: 1 } });
  return {
    configured: config !== null,
    url: config?.url ?? null,
    lastSyncedAt: state?.lastSyncedAt?.toISOString() ?? null,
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
  return { ok: true as const };
}

async function run(prisma: PrismaClient) {
  const config = readConfig();
  if (!config) throw new SyncError("not_configured");
  if (running) throw new SyncError("busy");
  running = true;
  const cloud = connectCloud(config.url, config.token);
  try {
    const result = await runSync(prisma, cloud);
    appendLog("Remote sync finished", result);
    return { ok: true as const, ...result };
  } finally {
    cloud.close();
    running = false;
  }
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
    appendLog(`${channel} failed`, e);
    return { ok: false as const, code: e instanceof SyncError ? e.code : "failed" };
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
