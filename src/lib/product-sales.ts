export type ProductSaleRow = {
  key: string;
  productName: string;
  qty: number;
  revenueTmt: number;
  previousQty: number;
};

type SoldLine = {
  productId: string | null;
  productName: string;
  qty: number;
  lineTotalTmt: number;
};

/** Best sellers by revenue first; products sold only in the earlier period come last, with 0. */
export function buildProductSales(current: SoldLine[], previous: SoldLine[]): ProductSaleRow[] {
  const rows = new Map<string, ProductSaleRow>();
  const rowFor = (line: SoldLine) => {
    const key = line.productId ?? line.productName;
    let row = rows.get(key);
    if (!row) {
      row = { key, productName: line.productName, qty: 0, revenueTmt: 0, previousQty: 0 };
      rows.set(key, row);
    }
    return row;
  };
  for (const line of current) {
    const row = rowFor(line);
    row.qty += line.qty;
    row.revenueTmt = Math.round((row.revenueTmt + line.lineTotalTmt) * 100) / 100;
  }
  for (const line of previous) rowFor(line).previousQty += line.qty;
  return [...rows.values()].sort(
    (a, b) =>
      b.revenueTmt - a.revenueTmt || b.qty - a.qty || a.productName.localeCompare(b.productName),
  );
}
