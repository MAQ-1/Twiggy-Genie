import { useCallback, useEffect, useEffectEvent, useState } from "react";
import type { Discovery } from "./(site)/page";
import { advance, finished, type Status } from "./order-status";
import { stream } from "./stream";

type Listed = NonNullable<Discovery>["orders"][number];
export type Order = Omit<Listed, "status"> & Status;

/**
 * The user's orders with live statuses. While one is on its way, a single stream brings every change.
 * Each connection starts with the current statuses, so nothing missed while away is lost.
 */
export function useActiveOrder(account: string | undefined, orders: Listed[] | undefined, ended: (error: unknown) => boolean) {
  const [seen, see] = useState<Record<string, Status>>({});
  const [error, fail] = useState<string>();
  // Kept apart from connection errors, which the next update clears.
  const [refused, refuse] = useState<{ id: string; text: string }>();
  const [cancelling, setCancelling] = useState<string>();

  const all = (orders ?? []).map((order): Order => ({ ...order, ...advance(seen[order.id], order) }));
  // An order just placed is followed before the page has its details.
  const statuses: Record<string, Status> = { ...seen };
  for (const { id, status, updatedAt } of all) statuses[id] = { status, updatedAt };
  const moving = Object.keys(statuses).find((id) => !finished(statuses[id].status));

  const saw = useCallback((id: string, next: Status) => {
    see((known) => {
      const status = advance(known[id], next);
      return status === known[id] ? known : { ...known, [id]: status };
    });
  }, []);

  // EventSource can't say why a connection was refused. Asking about one order does, and brings its status too.
  const check = useEffectEvent(async () => {
    if (!account || !moving) return;
    fail("Live updates are interrupted. Reconnecting…");
    try {
      await stream(account, { track: moving }, ({ tracking }) => tracking && saw(tracking.orderId, tracking));
    } catch (error) {
      ended(error);
    }
  });

  const following = !!moving;
  useEffect(() => {
    if (!account || !following) return;
    let source: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout>;
    let failures = 0;
    const close = () => {
      clearTimeout(retry);
      source?.close();
      source = undefined;
    };
    const open = () => {
      close();
      if (document.hidden) return;
      const current = (source = new EventSource("/api/orders/events?account=" + account));
      current.onmessage = ({ data }) => {
        const { orderId, status, updatedAt } = JSON.parse(data);
        failures = 0;
        fail(undefined);
        saw(orderId, { status, updatedAt });
      };
      current.onerror = () => {
        // A stream ends by itself now and then, and the browser connects again. Only repeated failures matter.
        failures++;
        if (current.readyState !== EventSource.CLOSED) {
          if (failures > 1) fail("Live updates are interrupted. Reconnecting…");
          return;
        }
        void check();
        clearTimeout(retry);
        retry = setTimeout(open, 5000);
      };
    };
    open();
    document.addEventListener("visibilitychange", open);
    return () => {
      close();
      document.removeEventListener("visibilitychange", open);
    };
  }, [account, following, saw]);

  async function cancel(id: string) {
    if (!account || cancelling) return;
    setCancelling(id);
    refuse(undefined);
    try {
      await stream(account, { track: id, cancel: true }, ({ tracking, error }) => {
        if (error) refuse({ id, text: error });
        if (tracking) saw(id, tracking);
      });
    } catch (error) {
      if (!ended(error)) refuse({ id, text: "Connection lost. Check the status below before cancelling again." });
    } finally {
      setCancelling(undefined);
    }
  }

  return {
    all,
    active: all.find((order) => !finished(order.status)),
    last: all.find((order) => order.status === "DELIVERED"),
    statuses, saw, error: following ? error : undefined, refused, cancelling, cancel,
  };
}
export type Tracker = Pick<ReturnType<typeof useActiveOrder>, "statuses" | "error" | "refused" | "cancelling" | "cancel">;
