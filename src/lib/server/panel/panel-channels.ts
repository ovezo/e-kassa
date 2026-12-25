/**
 * What the phone may call. Everything else is refused: orders and receipt
 * numbers belong to the restaurant, and images are files on its computer.
 */
const PANEL_CHANNELS = new Set([
  "users.list",
  "users.create",
  "users.update",
  "users.delete",
  "categories.list",
  "categories.create",
  "categories.update",
  "categories.delete",
  "categories.reorder",
  "products.list",
  "products.create",
  "products.update",
  "products.delete",
  "products.reorder",
  "tables.list",
  "tables.create",
  "tables.update",
  "tables.delete",
  "tables.reorder",
  "settings.getAll",
  "settings.set",
  "settings.setReprintReasons",
  "settings.getReceiptLogo",
  "stats.today",
  "stats.compare",
  "logs.list",
  "stock.items.list",
  "stock.items.create",
  "stock.items.update",
  "stock.movements.list",
  "stock.receive",
  "stock.receiveBatch",
  "stock.adjust",
  "stock.movement.update",
  "stock.movement.delete",
  "stock.recipe.get",
  "stock.recipe.set",
  "orders.get",
  "orders.listByDateRange",
  "orders.daySummaryByDateRange",
  "orders.listReceipts",
]);

export function isPanelChannel(channel: string, payload: object): boolean {
  return PANEL_CHANNELS.has(channel) && !("imageBase64" in payload) && !("clearImage" in payload);
}
