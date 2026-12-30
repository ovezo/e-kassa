export type SyncTable = {
  name: string;
  /** Column that identifies a change. For `grouped` tables, all rows with the key travel together. */
  key: string;
  grouped?: boolean;
  /** Unique text column that both sides could fill with the same value independently. */
  unique?: string;
  /** Not copied; each side derives it (see stock balances in engine.ts). */
  derived?: string[];
  /** Foreign keys. A missing optional parent becomes NULL; a missing required one is restored. */
  parents?: { column: string; table: string; required: boolean }[];
  /** While one of these rows points at a row, deleting it remotely only deactivates it. */
  keepWhileUsedBy?: { table: string; column: string };
  /** Only the restaurant writes these, so they are pushed in separate chunks. */
  history?: boolean;
  /** Deleted rows go before new ones arrive, because a new row may reuse their unique number. */
  deleteFirst?: boolean;
};

/** Everything that is synced, parents before children. */
export const SYNC_TABLES: SyncTable[] = [
  {
    name: "User",
    key: "id",
    unique: "login",
    keepWhileUsedBy: { table: "Order", column: "openedByUserId" },
  },
  {
    name: "Category",
    key: "id",
    keepWhileUsedBy: { table: "Product", column: "categoryId" },
  },
  {
    name: "CafeTable",
    key: "id",
    keepWhileUsedBy: { table: "Order", column: "tableId" },
  },
  {
    name: "Waiter",
    key: "id",
    keepWhileUsedBy: { table: "Order", column: "waiterId" },
  },
  { name: "StockItem", key: "id", unique: "name", derived: ["quantityOnHand"] },
  { name: "Setting", key: "key" },
  {
    name: "Product",
    key: "id",
    parents: [{ column: "categoryId", table: "Category", required: true }],
    keepWhileUsedBy: { table: "OrderLine", column: "productId" },
  },
  {
    name: "ProductRecipeLine",
    key: "productId",
    grouped: true,
    parents: [
      { column: "productId", table: "Product", required: true },
      { column: "stockItemId", table: "StockItem", required: true },
    ],
  },
  {
    name: "Order",
    key: "id",
    history: true,
    parents: [
      { column: "openedByUserId", table: "User", required: true },
      { column: "tableId", table: "CafeTable", required: false },
      { column: "waiterId", table: "Waiter", required: false },
    ],
  },
  {
    name: "OrderLine",
    key: "id",
    history: true,
    parents: [
      { column: "orderId", table: "Order", required: true },
      { column: "productId", table: "Product", required: false },
    ],
  },
  {
    name: "StockMovement",
    key: "id",
    history: true,
    parents: [
      { column: "stockItemId", table: "StockItem", required: true },
      { column: "orderLineId", table: "OrderLine", required: false },
    ],
  },
  { name: "Receipt", key: "orderId", history: true, deleteFirst: true },
  {
    name: "AuditLog",
    key: "id",
    history: true,
    parents: [{ column: "userId", table: "User", required: false }],
  },
];

export function syncTable(name: string): SyncTable {
  const table = SYNC_TABLES.find((t) => t.name === name);
  if (!table) throw new Error(`Not a synced table: ${name}`);
  return table;
}
