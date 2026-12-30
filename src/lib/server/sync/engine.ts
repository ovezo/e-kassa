import { randomUUID } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import type { Cloud } from "./cloud";
import { ensureCloudSchema } from "./cloud-schema";
import { ensureLocalTriggers, localColumns, localRead, localWrite } from "./local";
import {
  BEGIN_APPLY,
  CHILDREN_FIRST,
  deleteRows,
  deleteUnusedRows,
  END_APPLY,
  forgetChanges,
  RECOMPUTE_STOCK,
  recordRows,
  selectRowsByKeys,
  selectRowsSql,
  SELECT_STOCK_BALANCES,
  setStockBalances,
  upsertRows,
  type Row,
  type Statement,
} from "./statements";
import { SyncError } from "./sync-error";
import { SYNC_TABLES, syncTable, type SyncTable } from "./tables";
import { copiedColumns, type Columns } from "./triggers";

const PUSH_CHUNK_ROWS = 400;
const MAX_ROUNDS = 3;
const LOCAL_TX = { maxWait: 15_000, timeout: 120_000 };

const CHANGES: Statement = {
  sql: `SELECT json_array("seq", "tableName", "rowKey", "changedAt") AS j FROM "SyncChange" ORDER BY "seq"`,
};

type Change = [seq: number, tableName: string, rowKey: string, changedAt: number];

/** Current rows of the changed keys; a key without a row was deleted. */
type TableChanges = { table: SyncTable; keys: string[]; rows: Row[] };

type Pulled = { maxSeq: number; changes: Change[]; tables: TableChanges[]; parents: TableChanges[] };
type Outgoing = { maxSeq: number; tables: TableChanges[]; balances: Row[] };

export type SyncResult = { pulled: number; pushed: number };

/**
 * Two-way sync between the restaurant DB and the shared cloud DB.
 *
 * Triggers on both sides note which rows changed. Sync takes the cloud's
 * changes, applies them here, then sends the current state of our changed rows.
 * If both sides changed a row, the later change wins. Stock balances are not
 * copied but summed from movements, so both sides' movements count. Every step
 * can be repeated, so an interrupted sync simply continues next time.
 */
export async function runSync(prisma: PrismaClient, cloud: Cloud): Promise<SyncResult> {
  const columns = await localColumns(prisma);
  await ensureLocalTriggers(prisma);
  const widened = await ensureCloudSchema(prisma, cloud, columns);
  await linkDatabases(prisma, cloud);
  await localWrite(
    prisma,
    widened.map((name) => recordRows(syncTable(name), 0)),
  );

  let pulledCount = 0;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const clockOffset = await readClockOffset(cloud);
    const pulled = await pullChanges(cloud, columns);
    const outgoing = await prisma.$transaction(async (tx) => {
      // Writing first takes the write lock, so nothing changes between our reads and writes.
      await localWrite(tx, [END_APPLY]);
      pulledCount += await applyPulled(tx, columns, pulled, clockOffset);
      return collectOutgoing(tx, columns);
    }, LOCAL_TX);

    if (!(await pushMasterData(cloud, columns, outgoing, pulled.maxSeq))) continue;
    await pushHistory(prisma, cloud, columns, outgoing);
    await finish(prisma, cloud, columns, outgoing);
    return {
      pulled: pulledCount,
      pushed: outgoing.tables.reduce((n, t) => n + t.keys.length, 0),
    };
  }
  throw new SyncError("busy");
}

/** One cloud DB belongs to one restaurant DB; a first sync sends everything. */
async function linkDatabases(prisma: PrismaClient, cloud: Cloud): Promise<void> {
  const own = await prisma.syncState.upsert({
    where: { id: 1 },
    create: { id: 1, deviceId: randomUUID() },
    // A crash cannot leave this set (it is written in a transaction), but a true value would hide changes.
    update: { applying: false },
  });
  const selectState = `SELECT json_array("deviceId", "linkId") AS j FROM "SyncState" WHERE "id" = 1`;
  let [[remote]] = (await cloud.read([{ sql: selectState }])) as [[string, string][]];
  if (!remote) {
    await cloud.write([
      {
        sql: `INSERT OR IGNORE INTO "SyncState" ("id", "applying", "deviceId", "linkId") SELECT 1, 0, json_extract(j, '$[0]'), json_extract(j, '$[1]') FROM (SELECT ? AS j)`,
        json: [own.deviceId, randomUUID()],
      },
    ]);
    [[remote]] = (await cloud.read([{ sql: selectState }])) as [[string, string][]];
  }
  const [deviceId, linkId] = remote!;
  if (deviceId !== own.deviceId) throw new SyncError("other_device");
  if (linkId === own.linkId) return;
  await prisma.$transaction(async (tx) => {
    await localWrite(
      tx,
      SYNC_TABLES.map((t) => recordRows(t, 0)),
    );
    await tx.syncState.update({ where: { id: 1 }, data: { linkId } });
  }, LOCAL_TX);
}

/** Cloud clock minus ours, so a wrong clock here cannot decide who changed last. */
async function readClockOffset(cloud: Cloud): Promise<number> {
  const [[row]] = await cloud.read([
    {
      sql: `SELECT json_array(CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) AS j`,
    },
  ]);
  return Number(row![0]) - Date.now();
}

async function pullChanges(cloud: Cloud, columns: Columns): Promise<Pulled> {
  const [changeRows, ...rowsByTable] = await cloud.read([
    CHANGES,
    ...SYNC_TABLES.map((t) => ({
      sql: selectRowsSql(
        t,
        columns,
        `(SELECT "rowKey" FROM "SyncChange" WHERE "tableName" = '${t.name}')`,
      ),
    })),
  ]);
  const changes = changeRows as Change[];
  const tables = SYNC_TABLES.map((table, i) => ({
    table,
    keys: changes.filter((c) => c[1] === table.name).map((c) => c[2]),
    rows: rowsByTable[i]!,
  }));

  // A changed row may point at a row that was deleted here meanwhile. Fetch the
  // parents too, so that they can be restored. Two levels: recipe → product → category.
  const parents: TableChanges[] = [];
  let level = tables;
  for (let depth = 0; depth < 2; depth += 1) {
    const wanted = new Map<string, Set<string>>();
    for (const { table, rows } of level) {
      const names = copiedColumns(table, columns);
      for (const p of table.parents ?? []) {
        if (!p.required || rows.length === 0) continue;
        const ids = wanted.get(p.table) ?? new Set<string>();
        rows.forEach((r) => ids.add(String(r[names.indexOf(p.column)])));
        wanted.set(p.table, ids);
      }
    }
    if (wanted.size === 0) break;
    const requests = [...wanted].map(([name, ids]) => ({ table: syncTable(name), keys: [...ids] }));
    const found = await cloud.read(requests.map((r) => selectRowsByKeys(r.table, columns, r.keys)));
    level = requests.map((r, i) => ({ ...r, rows: found[i]! }));
    parents.push(...level);
  }

  return { maxSeq: changes.at(-1)?.[0] ?? 0, changes, tables, parents };
}

/** Applies the cloud's changes here and returns how many were taken over. */
async function applyPulled(
  tx: Prisma.TransactionClient,
  columns: Columns,
  pulled: Pulled,
  clockOffset: number,
): Promise<number> {
  const own = new Map(
    ((await localRead(tx, CHANGES)) as Change[]).map((c) => [`${c[1]}:${c[2]}`, c[3]]),
  );
  const remoteWins = new Set(
    pulled.changes
      .filter(([, name, key, changedAt]) => {
        const ownChange = own.get(`${name}:${key}`);
        return ownChange === undefined || ownChange + clockOffset <= changedAt;
      })
      .map(([, name, key]) => `${name}:${key}`),
  );
  if (remoteWins.size === 0) return 0;

  const accepted: TableChanges[] = [];
  for (const { table, keys, rows } of pulled.tables) {
    const keyIndex = copiedColumns(table, columns).indexOf(table.key);
    const wins = (key: unknown) => remoteWins.has(`${table.name}:${String(key)}`);
    const change = {
      table,
      keys: keys.filter(wins),
      rows: rows.filter((r) => wins(r[keyIndex])),
    };
    await addMissingParents(tx, columns, change, pulled.parents);
    if (change.keys.length > 0) accepted.push(change);
  }

  const renamed: { table: SyncTable; keys: string[] }[] = [];
  for (const change of accepted) {
    const keys = await makeNamesUnique(tx, columns, change);
    if (keys.length > 0) renamed.push({ table: change.table, keys });
  }

  await localWrite(tx, [
    BEGIN_APPLY,
    ...accepted.flatMap((c) => upsertRows(c.table, columns, c.keys, c.rows)),
  ]);
  const deleted = CHILDREN_FIRST.flatMap((table) => {
    const change = accepted.find((c) => c.table === table);
    const keys = change && !table.grouped ? keysWithoutRow(change, columns) : [];
    return keys.length > 0 ? [{ table, keys }] : [];
  });
  await localWrite(tx, [
    ...deleted.flatMap((d) => deleteUnusedRows(d.table, d.keys)),
    ...accepted.map((c) => forgetChanges(c.table.name, c.keys)),
    // The cloud has to hear about rows that we kept or renamed.
    ...[...deleted, ...renamed].map((c) => recordRows(c.table, Date.now(), c.keys)),
    RECOMPUTE_STOCK,
    END_APPLY,
  ]);
  return remoteWins.size;
}

function keysWithoutRow({ table, keys, rows }: TableChanges, columns: Columns): string[] {
  const keyIndex = copiedColumns(table, columns).indexOf(table.key);
  const present = new Set(rows.map((r) => String(r[keyIndex])));
  return keys.filter((k) => !present.has(k));
}

/** Adds to `change` the fetched rows that pulled children need but that are gone here. */
async function addMissingParents(
  tx: Prisma.TransactionClient,
  columns: Columns,
  change: TableChanges,
  parents: TableChanges[],
): Promise<void> {
  const keyIndex = copiedColumns(change.table, columns).indexOf(change.table.key);
  const candidates = parents
    .filter((p) => p.table === change.table)
    .flatMap((p) => p.rows)
    .filter((r) => !change.keys.includes(String(r[keyIndex])));
  if (candidates.length === 0) return;
  const existing = await localRead(tx, {
    sql: `SELECT json_array("id") AS j FROM "${change.table.name}" WHERE "id" IN (SELECT value FROM json_each(?))`,
    json: candidates.map((r) => r[keyIndex]),
  });
  const present = new Set(existing.map((r) => r[0]));
  for (const row of candidates) {
    const key = String(row[keyIndex]);
    if (present.has(key) || change.keys.includes(key)) continue;
    change.keys.push(key);
    change.rows.push(row);
  }
}

/** Both sides may have added e.g. a stock item with the same name: number the incoming one. */
async function makeNamesUnique(
  tx: Prisma.TransactionClient,
  columns: Columns,
  { table, rows }: TableChanges,
): Promise<string[]> {
  if (!table.unique || rows.length === 0) return [];
  const names = copiedColumns(table, columns);
  const keyIndex = names.indexOf(table.key);
  const nameIndex = names.indexOf(table.unique);
  const incoming = new Set(rows.map((r) => r[keyIndex]));
  const taken = new Set(
    (await localRead(tx, {
      sql: `SELECT json_array("${table.key}", "${table.unique}") AS j FROM "${table.name}"`,
    }))
      .filter(([key]) => !incoming.has(key))
      .map(([, name]) => name),
  );
  const renamed: string[] = [];
  for (const row of rows) {
    const base = String(row[nameIndex]);
    let name = base;
    for (let n = 2; taken.has(name); n += 1) name = `${base}-${n}`;
    taken.add(name);
    if (name === base) continue;
    row[nameIndex] = name;
    renamed.push(String(row[keyIndex]));
  }
  return renamed;
}

async function collectOutgoing(tx: Prisma.TransactionClient, columns: Columns): Promise<Outgoing> {
  const changes = (await localRead(tx, CHANGES)) as Change[];
  const tables: TableChanges[] = [];
  for (const table of SYNC_TABLES) {
    const keys = changes.filter((c) => c[1] === table.name).map((c) => c[2]);
    if (keys.length === 0) continue;
    const rows = await localRead(tx, selectRowsByKeys(table, columns, keys));
    tables.push({ table, keys, rows });
  }
  return {
    maxSeq: changes.at(-1)?.[0] ?? 0,
    tables,
    balances: await localRead(tx, SELECT_STOCK_BALANCES),
  };
}

const CLOUD_CHANGED = "malformed JSON";

/**
 * Sends menu, stock items, settings and users in one step.
 * Returns false, with nothing written, if the phone changed something since the pull.
 */
async function pushMasterData(
  cloud: Cloud,
  columns: Columns,
  outgoing: Outgoing,
  pulledSeq: number,
): Promise<boolean> {
  try {
    await cloud.write([
      // SQLite has no RAISE outside triggers; json('') fails and rolls the batch back.
      {
        sql: `SELECT CASE WHEN EXISTS (SELECT 1 FROM "SyncChange" WHERE "seq" > ${pulledSeq}) THEN json('') END`,
      },
      BEGIN_APPLY,
      ...outgoing.tables
        .filter((c) => !c.table.history)
        .flatMap((c) => upsertRows(c.table, columns, c.keys, c.rows)),
      setStockBalances(outgoing.balances),
      { sql: `DELETE FROM "SyncChange" WHERE "seq" <= ${pulledSeq}` },
      END_APPLY,
    ]);
    return true;
  } catch (e) {
    if (e instanceof Error && e.message.includes(CLOUD_CHANGED)) return false;
    throw e;
  }
}

/** Orders, movements, receipts and logs, in chunks that are ticked off one by one. */
async function pushHistory(
  prisma: PrismaClient,
  cloud: Cloud,
  columns: Columns,
  outgoing: Outgoing,
): Promise<void> {
  for (const change of outgoing.tables.filter((c) => c.table.history)) {
    const { table, rows } = change;
    const gone = table.deleteFirst ? keysWithoutRow(change, columns) : [];
    if (gone.length > 0) await cloud.write([BEGIN_APPLY, deleteRows(table, gone), END_APPLY]);
    const keyIndex = copiedColumns(table, columns).indexOf(table.key);
    for (let i = 0; i < rows.length; i += PUSH_CHUNK_ROWS) {
      const chunk = rows.slice(i, i + PUSH_CHUNK_ROWS);
      const keys = chunk.map((r) => String(r[keyIndex]));
      await cloud.write([BEGIN_APPLY, ...upsertRows(table, columns, keys, chunk), END_APPLY]);
      await localWrite(prisma, [forgetChanges(table.name, keys, outgoing.maxSeq)]);
    }
  }
}

/** Deletes last, when no row in the cloud points at the deleted ones any more. */
async function finish(
  prisma: PrismaClient,
  cloud: Cloud,
  columns: Columns,
  outgoing: Outgoing,
): Promise<void> {
  const deletes = CHILDREN_FIRST.flatMap((table) => {
    const change = outgoing.tables.find((c) => c.table === table);
    const keys = change && !table.grouped ? keysWithoutRow(change, columns) : [];
    return keys.length > 0 ? [deleteRows(table, keys)] : [];
  });
  const now = new Date();
  await cloud.write([
    BEGIN_APPLY,
    ...deletes,
    { sql: `UPDATE "SyncState" SET "applying" = 0, "lastSyncedAt" = ${now.getTime()}` },
  ]);
  await prisma.$transaction([
    prisma.syncChange.deleteMany({ where: { seq: { lte: outgoing.maxSeq } } }),
    prisma.syncState.update({ where: { id: 1 }, data: { lastSyncedAt: now } }),
  ]);
}
