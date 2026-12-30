import { unikassaInvoke } from "@/lib/electron-api";

export type WaiterRow = {
  id: string;
  name: string;
  active: boolean;
  _count: { orders: number };
};

export async function fetchActiveWaiters(): Promise<WaiterRow[]> {
  const list = await unikassaInvoke<WaiterRow[]>("waiters.list");
  return list.filter((w) => w.active);
}
