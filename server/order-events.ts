import "server-only";
import { setTimeout as wait } from "node:timers/promises";
import { finished } from "./cart";

export type OrderEvent = { orderId: string; status: string; updatedAt: string };
type Row = { orderId: string; status: string; updatedAt: Date; next?: number };

/**
 * One user's order statuses: every current one first, then each change. `read` must return only that user's orders.
 * Ends when no order can change any more, or after `life`, when the browser connects again and starts from the current state.
 * Yields nothing now and then, so a closed connection is noticed.
 */
export async function* orderEvents(read: () => Promise<Row[]>, signal: AbortSignal, { tick = 3000, life = 50000 } = {}): AsyncGenerator<OrderEvent | undefined> {
  const sent = new Map<string, string>();
  const end = Date.now() + life;
  while (!signal.aborted) {
    const rows = await read();
    let quiet = true;
    // Oldest first, as they happened.
    for (const { orderId, status, updatedAt } of rows.toReversed()) {
      if (sent.get(orderId) === status) continue;
      sent.set(orderId, status);
      quiet = false;
      yield { orderId, status, updatedAt: updatedAt.toISOString() };
    }
    if (quiet) yield undefined;
    if (Date.now() >= end || rows.every(({ status }) => finished(status))) return;
    // Wake for the next scheduled change. The tick finds cancellations and orders made elsewhere.
    const next = Math.min(...rows.map((row) => row.next ?? Infinity)) - Date.now();
    await wait(Math.max(50, Math.min(tick, next)), undefined, { signal }).catch(() => {});
  }
}
