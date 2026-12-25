import type { Prisma, PrismaClient } from "@prisma/client";
import type { Statement } from "./statements";
import { COLUMNS_SQL, parseColumns, syncTriggers, type Columns } from "./triggers";

type Db = PrismaClient | Prisma.TransactionClient;

export async function localRead(db: Db, s: Statement): Promise<unknown[][]> {
  const args = s.json === undefined ? [] : [JSON.stringify(s.json)];
  const rows = await db.$queryRawUnsafe<{ j: string }[]>(s.sql, ...args);
  return rows.map((r) => JSON.parse(r.j) as unknown[]);
}

export async function localWrite(db: Db, statements: Statement[]): Promise<void> {
  for (const s of statements) {
    const args = s.json === undefined ? [] : [JSON.stringify(s.json)];
    await db.$executeRawUnsafe(s.sql, ...args);
  }
}

export async function localColumns(db: Db): Promise<Columns> {
  return parseColumns(await localRead(db, { sql: COLUMNS_SQL }));
}

/** Puts back missing or outdated sync triggers in the restaurant DB. */
export async function ensureLocalTriggers(prisma: PrismaClient): Promise<void> {
  const existing = new Map(
    (await localRead(prisma, {
      sql: `SELECT json_array(name, sql) AS j FROM sqlite_master WHERE type = 'trigger'`,
    })) as [string, string][],
  );
  const wanted = syncTriggers(await localColumns(prisma));
  const outdated = wanted.filter((t) => existing.get(t.name) !== t.sql);
  if (outdated.length === 0) return;
  await prisma.$transaction(
    outdated.flatMap((t) => [
      prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${t.name}"`),
      prisma.$executeRawUnsafe(t.sql),
    ]),
  );
}
