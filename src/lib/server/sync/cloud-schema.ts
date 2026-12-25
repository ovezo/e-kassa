import type { PrismaClient } from "@prisma/client";
import type { Cloud } from "./cloud";
import { localRead } from "./local";
import type { Statement } from "./statements";
import { SYNC_TABLES } from "./tables";
import { COLUMNS_SQL, parseColumns, syncTriggers, type Columns } from "./triggers";

const OBJECTS_SQL = `SELECT json_array(type, name, tbl_name, sql) AS j FROM sqlite_master WHERE sql IS NOT NULL`;

type SchemaObject = [type: string, name: string, table: string, sql: string];

/**
 * Makes the cloud database match the restaurant's tables, so an app update
 * needs no separate migration there. Returns tables that gained columns:
 * their existing rows have to be sent again.
 */
export async function ensureCloudSchema(
  prisma: PrismaClient,
  cloud: Cloud,
  columns: Columns,
): Promise<string[]> {
  const local = (await localRead(prisma, { sql: OBJECTS_SQL })) as SchemaObject[];
  const [objectRows, columnRows] = await cloud.read([{ sql: OBJECTS_SQL }, { sql: COLUMNS_SQL }]);
  const remote = new Map((objectRows as SchemaObject[]).map((o) => [`${o[0]}:${o[1]}`, o[3]]));
  const remoteColumns = parseColumns(columnRows!);

  const tableNames = [...SYNC_TABLES.map((t) => t.name), "SyncState", "SyncChange"];
  const statements: Statement[] = [];
  const widened: string[] = [];

  for (const name of tableNames) {
    const existing = remoteColumns.get(name);
    if (!existing) {
      const table = local.find((o) => o[0] === "table" && o[1] === name);
      if (!table) throw new Error(`Table ${name} is missing in the local database`);
      statements.push({ sql: table[3] });
      continue;
    }
    const known = new Set(existing.map((c) => c.name));
    for (const c of columns.get(name) ?? []) {
      if (known.has(c.name)) continue;
      statements.push({
        sql: `ALTER TABLE "${name}" ADD COLUMN "${c.name}" ${c.type}${c.notNull ? " NOT NULL" : ""}${
          c.defaultSql === null ? "" : ` DEFAULT ${c.defaultSql}`
        }`,
      });
      if (!widened.includes(name)) widened.push(name);
    }
  }

  for (const [type, name, table, sql] of local) {
    if (type === "index" && tableNames.includes(table) && !remote.has(`index:${name}`)) {
      statements.push({ sql });
    }
  }
  for (const trigger of syncTriggers(columns)) {
    if (remote.get(`trigger:${trigger.name}`) === trigger.sql) continue;
    statements.push({ sql: `DROP TRIGGER IF EXISTS "${trigger.name}"` }, { sql: trigger.sql });
  }

  if (statements.length > 0) await cloud.write(statements);
  return widened.filter((name) => SYNC_TABLES.some((t) => t.name === name));
}
