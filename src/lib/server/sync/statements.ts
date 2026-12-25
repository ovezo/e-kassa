import { copiedColumns, type Columns } from "./triggers";
import { SYNC_TABLES, type SyncTable } from "./tables";

/** One SQL statement whose only parameter, if any, is a JSON array. */
export type Statement = { sql: string; json?: unknown };

/** Cell values in copiedColumns() order. */
export type Row = unknown[];

export const BEGIN_APPLY: Statement = { sql: `UPDATE "SyncState" SET "applying" = 1` };
export const END_APPLY: Statement = { sql: `UPDATE "SyncState" SET "applying" = 0` };

const PARAM_VALUES = `(SELECT value FROM json_each(?))`;

const cell = (index: number) => `json_extract(value, '$[${index}]')`;

/** Rows as JSON arrays, which keeps SQLite's stored values as they are (dates, booleans). */
export function selectRowsSql(table: SyncTable, columns: Columns, keysSql: string): string {
  const list = copiedColumns(table, columns)
    .map((c) => `"${c}"`)
    .join(", ");
  return `SELECT json_array(${list}) AS j FROM "${table.name}" WHERE "${table.key}" IN ${keysSql}`;
}

export function selectRowsByKeys(table: SyncTable, columns: Columns, keys: string[]): Statement {
  return { sql: selectRowsSql(table, columns, PARAM_VALUES), json: keys };
}

/** Writes the current state of the rows with these keys (inserting or updating). */
export function upsertRows(
  table: SyncTable,
  columns: Columns,
  keys: string[],
  rows: Row[],
): Statement[] {
  const names = copiedColumns(table, columns);
  const statements: Statement[] = [];
  if (table.grouped) {
    statements.push(deleteRows(table, keys));
  }
  if (rows.length === 0) return statements;
  if (table.unique) {
    // Free the names first, so that two rows can swap them.
    statements.push({
      sql: `UPDATE "${table.name}" SET "${table.unique}" = "${table.key}" WHERE "${table.key}" IN ${PARAM_VALUES}`,
      json: keys,
    });
  }

  const cells = names.map((name, i) => {
    const parent = table.parents?.find((p) => p.column === name && !p.required);
    return parent ? `(SELECT "id" FROM "${parent.table}" WHERE "id" = ${cell(i)})` : cell(i);
  });
  const parentChecks = (table.parents ?? [])
    .filter((p) => p.required)
    .map(
      (p) =>
        ` AND EXISTS (SELECT 1 FROM "${p.table}" WHERE "id" = ${cell(names.indexOf(p.column))})`,
    );
  const conflict = table.grouped
    ? ""
    : ` ON CONFLICT ("${table.key}") DO UPDATE SET ${names
        .filter((n) => n !== table.key)
        .map((n) => `"${n}" = excluded."${n}"`)
        .join(", ")}`;
  statements.push({
    sql: `INSERT INTO "${table.name}" (${names.map((n) => `"${n}"`).join(", ")}) SELECT ${cells.join(", ")} FROM json_each(?) WHERE true${parentChecks.join("")}${conflict}`,
    json: rows,
  });
  return statements;
}

export function deleteRows(table: SyncTable, keys: string[]): Statement {
  return { sql: `DELETE FROM "${table.name}" WHERE "${table.key}" IN ${PARAM_VALUES}`, json: keys };
}

/** Remote delete that spares rows still in use here; those are switched off instead. */
export function deleteUnusedRows(table: SyncTable, keys: string[]): Statement[] {
  const used = table.keepWhileUsedBy;
  if (!used) return [deleteRows(table, keys)];
  return [
    {
      sql: `DELETE FROM "${table.name}" WHERE "id" IN ${PARAM_VALUES} AND NOT EXISTS (SELECT 1 FROM "${used.table}" WHERE "${used.column}" = "${table.name}"."id")`,
      json: keys,
    },
    { sql: `UPDATE "${table.name}" SET "active" = 0 WHERE "id" IN ${PARAM_VALUES}`, json: keys },
  ];
}

export function forgetChanges(tableName: string, keys: string[], maxSeq?: number): Statement {
  const upTo = maxSeq === undefined ? "" : ` AND "seq" <= ${maxSeq}`;
  return {
    sql: `DELETE FROM "SyncChange" WHERE "tableName" = '${tableName}'${upTo} AND "rowKey" IN ${PARAM_VALUES}`,
    json: keys,
  };
}

/** Marks rows that exist as changed; `changedAt` 0 loses against any other change. */
export function recordRows(table: SyncTable, changedAt: number, keys?: string[]): Statement {
  return {
    sql: `INSERT OR IGNORE INTO "SyncChange" ("tableName", "rowKey", "changedAt") SELECT DISTINCT '${table.name}', "${table.key}", ${changedAt} FROM "${table.name}"${
      keys ? ` WHERE "${table.key}" IN ${PARAM_VALUES}` : ""
    }`,
    json: keys,
  };
}

/** Balance = sum of movements, so purchases from the phone and sales here add up. */
export const RECOMPUTE_STOCK: Statement = {
  sql: `UPDATE "StockItem" SET "quantityOnHand" = ROUND(COALESCE(s.total, 0), 4)
FROM (SELECT i."id" AS id, SUM(m."delta") AS total FROM "StockItem" i LEFT JOIN "StockMovement" m ON m."stockItemId" = i."id" GROUP BY i."id") AS s
WHERE s.id = "StockItem"."id" AND "quantityOnHand" <> ROUND(COALESCE(s.total, 0), 4)`,
};

export const SELECT_STOCK_BALANCES: Statement = {
  sql: `SELECT json_array("id", "quantityOnHand") AS j FROM "StockItem"`,
};

export function setStockBalances(balances: Row[]): Statement {
  return {
    sql: `UPDATE "StockItem" SET "quantityOnHand" = ${cell(1)} FROM json_each(?) WHERE "StockItem"."id" = ${cell(0)} AND "quantityOnHand" <> ${cell(1)}`,
    json: balances,
  };
}

export const CHILDREN_FIRST = [...SYNC_TABLES].reverse();
