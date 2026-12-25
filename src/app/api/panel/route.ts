import { NextResponse, type NextRequest } from "next/server";
import { Role, type User } from "@prisma/client";
import { z } from "zod";
import { audit } from "@/lib/server/ipc/audit";
import { dispatchIpc } from "@/lib/server/ipc/index";
import { cloudPrisma } from "@/lib/server/panel/cloud-prisma";
import { isPanelChannel } from "@/lib/server/panel/panel-channels";
import { panelConfigProblem } from "@/lib/server/panel/panel-config";
import {
  createPanelToken,
  isPanelPassword,
  PANEL_COOKIE,
  PANEL_SESSION_SECONDS,
  readPanelToken,
} from "@/lib/server/panel/panel-session";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Business days start at 06:00 restaurant time, but Vercel's clock runs in UTC.
process.env.TZ = process.env.UNIKASSA_TIMEZONE ?? "Asia/Ashgabat";

const LOGIN_FAILED = "panel.login_failed";
const MAX_FAILED_LOGINS = 10;
const FAILED_LOGIN_WINDOW_MS = 15 * 60 * 1000;

const bodySchema = z.object({
  channel: z.string(),
  payload: z.record(z.unknown()).default({}),
});
const loginSchema = z.object({ login: z.string().min(1).max(64), password: z.string().min(1).max(200) });

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

function sessionUser(user: User) {
  return { id: user.id, login: user.login, displayName: user.displayName, role: user.role };
}

function setPanelCookie(response: NextResponse, value: string, maxAge: number) {
  response.cookies.set(PANEL_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge,
  });
  return response;
}

/** The signed-in admin; checked in the DB each time, so a removed admin is out at once. */
async function currentAdmin(request: NextRequest): Promise<User | null> {
  const userId = readPanelToken(request.cookies.get(PANEL_COOKIE)?.value);
  if (!userId) return null;
  return cloudPrisma().user.findFirst({ where: { id: userId, active: true, role: Role.ADMIN } });
}

/**
 * The panel password is separate from the till password: till passwords are
 * short number codes, which would be easy to guess on the public internet.
 */
async function login(request: NextRequest, payload: unknown) {
  const parsed = loginSchema.safeParse(payload);
  if (!parsed.success) return fail(400, "invalid_input");
  const prisma = cloudPrisma();
  const ip = request.headers.get("x-real-ip") ?? "unknown";

  const failures = await prisma.auditLog.count({
    where: {
      action: LOGIN_FAILED,
      entity: ip,
      createdAt: { gte: new Date(Date.now() - FAILED_LOGIN_WINDOW_MS) },
    },
  });
  if (failures >= MAX_FAILED_LOGINS) return fail(429, "too_many_attempts");

  const user = await prisma.user.findFirst({
    where: { login: parsed.data.login.trim().toLowerCase(), active: true, role: Role.ADMIN },
  });
  if (!isPanelPassword(parsed.data.password) || !user) {
    await audit(prisma, { action: LOGIN_FAILED, entity: ip });
    return fail(401, "invalid_credentials");
  }
  await audit(prisma, { userId: user.id, action: "panel.login", entity: "User" });
  return setPanelCookie(
    NextResponse.json({ user: sessionUser(user) }),
    createPanelToken(user.id),
    PANEL_SESSION_SECONDS,
  );
}

/** Before the restaurant's first sync the cloud DB has no tables yet. */
function errorResponse(where: string, e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  if (/no such table|does not exist/i.test(message)) return fail(503, "not_synced_yet");
  console.error("[api/panel]", where, e);
  return fail(500, "Internal error");
}

/** Who is signed in, and what the restaurant has not picked up yet. */
export async function GET(request: NextRequest) {
  const problem = panelConfigProblem();
  if (problem) return fail(503, problem);
  try {
    const user = await currentAdmin(request);
    if (!user) return fail(401, "signed_out");
    const [pending, state] = await Promise.all([
      cloudPrisma().syncChange.count({ where: { tableName: { not: "AuditLog" } } }),
      cloudPrisma().syncState.findUnique({ where: { id: 1 } }),
    ]);
    return NextResponse.json({
      user: sessionUser(user),
      pendingChanges: pending,
      lastSyncedAt: state?.lastSyncedAt?.toISOString() ?? null,
    });
  } catch (e) {
    return errorResponse("status", e);
  }
}

export async function POST(request: NextRequest) {
  const problem = panelConfigProblem();
  if (problem) return fail(503, problem);
  // A page on another site can send a form, but not this content type.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return fail(415, "invalid_input");
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  const { channel, payload } = parsed.data;

  try {
    if (channel === "panel.login") return await login(request, payload);
    if (channel === "panel.logout") {
      return setPanelCookie(NextResponse.json({ ok: true }), "", 0);
    }
    const user = await currentAdmin(request);
    if (!user) return fail(401, "signed_out");
    if (!isPanelChannel(channel, payload)) return fail(403, "restaurant_only");
    // Never trust the browser about who is acting.
    const result = await dispatchIpc(cloudPrisma(), channel, { ...payload, actorUserId: user.id });
    return NextResponse.json(result);
  } catch (e) {
    return errorResponse(channel, e);
  }
}
