import { SYNC_TABLES, type SyncTable } from "./tables";

const NOW_MS = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";

/** Columns of one table, in table order. */
export type TableColumn = {
  name: string;
  type: string;
  notNull: boolean;
  defaultSql: string | null;
};
export type Columns = Map<string, TableColumn[]>;

export const COLUMNS_SQL = `SELECT json_array(m.name, c.name, c.type, c."notnull", c.dflt_value) AS j
FROM sqlite_master m JOIN pragma_table_info(m.name) c
WHERE m.type = 'table' ORDER BY m.name, c.cid`;

export function parseColumns(rows: unknown[][]): Columns {
  const map: Columns = new Map();
  for (const [table, name, type, notNull, defaultSql] of rows as [
    string,
    string,
    string,
    number,
    string | null,
  ][]) {
    const list = map.get(table) ?? [];
    list.push({ name, type, notNull: notNull === 1, defaultSql });
    map.set(table, list);
  }
  return map;
}

/** Columns that travel between the databases. */
export function copiedColumns(table: SyncTable, columns: Columns): string[] {
  return (columns.get(table.name) ?? [])
    .map((c) => c.name)
    .filter((c) => !table.derived?.includes(c));
}

// DELETE + INSERT rather than INSERT OR REPLACE: inside a trigger, SQLite may
// swap the conflict clause for the one of the statement that fired it.
function recordChange(table: SyncTable, row: "NEW" | "OLD"): string {
  const key = `${row}."${table.key}"`;
  return `DELETE FROM "SyncChange" WHERE "tableName" = '${table.name}' AND "rowKey" = ${key}; INSERT INTO "SyncChange" ("tableName", "rowKey", "changedAt") VALUES ('${table.name}', ${key}, ${NOW_MS});`;
}

/**
 * Triggers that note every changed row in SyncChange, for both databases.
 * They live in code, not in a migration: a Prisma migration that rebuilds a
 * table silently drops its triggers, so they are put back on every start.
 */
export function syncTriggers(columns: Columns): { name: string; sql: string }[] {
  return SYNC_TABLES.flatMap((table) => {
    const updateOf = copiedColumns(table, columns)
      // Prisma sets updatedAt on every write, including stock balance changes.
      .filter((c) => c !== "updatedAt")
      .map((c) => `"${c}"`)
      .join(", ");
    return (
      [
        ["insert", "INSERT", "NEW"],
        ["update", `UPDATE OF ${updateOf}`, "NEW"],
        ["delete", "DELETE", "OLD"],
      ] as const
    ).map(([suffix, event, row]) => {
      const name = `sync_${table.name}_${suffix}`;
      return {
        name,
        sql: `CREATE TRIGGER "${name}" AFTER ${event} ON "${table.name}" WHEN NOT EXISTS (SELECT 1 FROM "SyncState" WHERE "applying" = 1) BEGIN ${recordChange(table, row)} END`,
      };
    });
  });
}
